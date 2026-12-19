const express = require('express');
const multer = require('multer');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createRequireAuth } = require('../middleware/auth');
const { createRequireRole } = require('../middleware/access');
const { getAccessibleDocument, DOCUMENT_ACCESS_CONDITION } = require('../db/documentAccess');
const {
  getDocumentSharing,
  setDocumentSharing,
  withDocumentSharingMetadata,
  DocumentSharingError
} = require('../db/documentSharing');
const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;

function hasMatchingFileType(file) {
  const extension = path.extname(file.originalname).toLowerCase();
  const content = file.buffer;

  switch (file.mimetype) {
    case 'application/pdf':
      return extension === '.pdf' &&
        /^%PDF-[12]\.\d/.test(content.subarray(0, 8).toString('ascii'));

    case 'image/png':
      return extension === '.png' &&
        content.length >= 8 &&
        content.subarray(0, 8).equals(
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        );

    case 'image/jpeg':
      return ['.jpg', '.jpeg'].includes(extension) &&
        content.length >= 3 &&
        content[0] === 0xff &&
        content[1] === 0xd8 &&
        content[2] === 0xff;

    default:
      return false;
  }
}
function createDocumentsRouter(db, options = {}) {
  const router = express.Router();

  const uploadDirectory = options.uploadDirectory || path.join(
    __dirname, '..', '..', 'data', 'uploads'
  );

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_DOCUMENT_SIZE + 1,
      files: 1,
      fields: 1,
      parts: 2
    }
  }).single('file');

  const findAccessibleChild = db.prepare(`
    SELECT children.id
    FROM children
    JOIN users AS account ON account.id = ?
    WHERE children.id = ?
      AND (
        (
          account.role = 'parent'
          AND children.parent_id = account.id
        )
        OR
        (
          account.role = 'specialist'
          AND EXISTS (
            SELECT 1 FROM child_specialist_links AS links
            WHERE links.child_id = children.id
              AND links.specialist_id = account.id
          )
        )
      )
  `);

  router.use(
    '/:childId/documents',
    createRequireAuth(options),
    createRequireRole(db, ['parent', 'specialist'])
  );

  function requireChildAccess(req, res, next) {
    const { childId } = req.params;

    if (
      !/^[1-9]\d*$/.test(childId) ||
      !Number.isSafeInteger(Number(childId))
    ) {
      return res.status(400).json({ error: 'Invalid child ID' });
    }

    try {
      const child = findAccessibleChild.get(
        req.auth.userId,
        Number(childId)
      );

      if (!child) {
        return res.status(403).json({
          error: 'Child profile is not accessible'
        });
      }

      return next();
    } catch (error) {
      return next(error);
    }
  }

  function receiveFile(req, res, next) {
    upload(req, res, error => {
      if (error instanceof multer.MulterError) {
        const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;

        return res.status(status).json({
          error: error.code === 'LIMIT_FILE_SIZE'
            ? 'File must be at most 10 MB'
            : 'Invalid upload request'
        });
      }

      if (error) return next(error);
      return next();
    });
  }

  router.post(
    '/:childId/documents',
    requireChildAccess,
    receiveFile,
    requireChildAccess,
    (req, res, next) => {
      const categories = ['Reports', 'Assessments', 'Health', 'Forms'];
      const category = req.body?.category;

      if (typeof category !== 'string' || !categories.includes(category.trim())) {
        return res.status(400).json({ error: 'Invalid document category' });
      }

      if (!req.file || req.file.size === 0) {
        return res.status(400).json({ error: 'A nonempty file is required' });
      }

      if (req.file.size > MAX_DOCUMENT_SIZE) {
        return res.status(413).json({
          error: 'File must be at most 10 MB'
        });
      }

      if (!hasMatchingFileType(req.file)) {
        return res.status(400).json({
          error: 'File content, extension and MIME type must match PDF, JPG or PNG'
        });
      }

      const originalName = path.win32.basename(req.file.originalname).trim();

      if (!originalName) {
        return res.status(400).json({ error: 'File name is required' });
      }

      const storageKey = randomUUID();
      const filePath = path.join(uploadDirectory, storageKey);
      let fileWritten = false;

      try {
        fs.mkdirSync(uploadDirectory, { recursive: true });
        fs.writeFileSync(filePath, req.file.buffer, { flag: 'wx' });
        fileWritten = true;

        const result = db.prepare(`
          INSERT INTO documents (
            child_id, uploaded_by, original_name,
            mime_type, category, storage_key
          )
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          Number(req.params.childId),
          req.auth.userId,
          originalName,
          req.file.mimetype,
          category.trim(),
          storageKey
        );

        const document = db.prepare(`
          SELECT id, child_id, uploaded_by, original_name,
                 mime_type, category, uploaded_at
          FROM documents WHERE id = ?
        `).get(result.lastInsertRowid);

        return res.status(201).json({ document });
      } catch (error) {
        if (fileWritten) {
          try {
            fs.unlinkSync(filePath);
          } catch (cleanupError) {
            return next(new AggregateError(
              [error, cleanupError],
              'Document upload and file cleanup failed'
            ));
          }
        }

        return next(error);
      }
    }
  );
  router.get(
    '/:childId/documents',
    requireChildAccess,
    (req, res, next) => {
    const { search, category } = req.query;

      if (search !== undefined && typeof search !== 'string') {
        return res.status(400).json({
          error: 'Search must be text'
        });
      }
      const allowedCategories = ['Reports', 'Assessments', 'Health', 'Forms'];

      if (
        category !== undefined &&
        (
          typeof category !== 'string' ||
          !allowedCategories.includes(category.trim())
        )
      ) {
        return res.status(400).json({
          error: 'Invalid document category'
        });
      }

      const selectedCategory = category === undefined ? null : category.trim();
      const searchText = (search || '').trim();

      // Treat %, _ and ! as literal characters in the search text.
      const searchPattern = `%${searchText.replace(/[!%_]/g, '!$&')}%`;

      try {
        const documents = db.prepare(`
          SELECT
            documents.id,
            documents.child_id,
            documents.uploaded_by,
            documents.original_name,
            documents.mime_type,
            documents.category,
            documents.uploaded_at,
            trim(uploader.first_name || ' ' || uploader.last_name)
              AS uploader_name,
            uploader.role AS uploader_role
          FROM documents
          JOIN users AS uploader ON uploader.id = documents.uploaded_by
          JOIN children ON children.id = documents.child_id
          JOIN users AS account ON account.id = @userId
          WHERE documents.child_id = @childId
            AND documents.original_name LIKE @searchPattern ESCAPE '!'
            AND (@selectedCategory IS NULL OR documents.category = @selectedCategory)
            AND ${DOCUMENT_ACCESS_CONDITION}
          ORDER BY documents.uploaded_at DESC, documents.id DESC
        `).all({
          childId: Number(req.params.childId),
          userId: req.auth.userId,
          searchPattern,
          selectedCategory
        });

        const sharedDocuments = withDocumentSharingMetadata(
          db,
          Number(req.params.childId),
          documents
        );

        res.set('Cache-Control', 'no-store');
        return res.status(200).json({ documents: sharedDocuments });
      } catch (error) {
        return next(error);
      }
    }
  );
  function serveDocument(download) {
    return (req, res, next) => {
      const { documentId, childId } = req.params;

      if (
        !/^[1-9]\d*$/.test(documentId) ||
        !Number.isSafeInteger(Number(documentId))
      ) {
        return res.status(400).json({ error: 'Invalid document ID' });
      }

      try {
        const document = getAccessibleDocument(
          db,
          Number(documentId),
          req.auth.userId
        );

        if (!document || document.child_id !== Number(childId)) {
          return res.status(403).json({
            error: 'Document is not accessible'
          });
        }

        const storageKey = document.storage_key;

        if (
          storageKey === '.' ||
          storageKey === '..' ||
          path.basename(storageKey) !== storageKey ||
          path.win32.basename(storageKey) !== storageKey
        ) {
          return res.status(404).json({ error: 'Document file not found' });
        }

        const filePath = path.join(uploadDirectory, storageKey);
        const content = fs.readFileSync(filePath);
        const filename = path.win32.basename(document.original_name);

        res.attachment(filename);

        if (!download) {
          res.set(
            'Content-Disposition',
            res.get('Content-Disposition').replace(/^attachment/, 'inline')
          );
        }

        res.type(document.mime_type);
        res.set('Cache-Control', 'no-store');
        res.set('X-Content-Type-Options', 'nosniff');

        return res.status(200).send(content);
      } catch (error) {
        if (error.code === 'ENOENT') {
          return res.status(404).json({ error: 'Document file not found' });
        }

        return next(error);
      }
    };
  }

  router.get(
    '/:childId/documents/:documentId/view',
    requireChildAccess,
    serveDocument(false)
  );

  router.get(
    '/:childId/documents/:documentId/download',
    requireChildAccess,
    serveDocument(true)
  );
  function sharingHandler(update) {
    return (req, res, next) => {
      const { documentId, childId } = req.params;

      if (!/^[1-9]\d*$/.test(documentId) ||
          !Number.isSafeInteger(Number(documentId))) {
        return res.status(400).json({ error: 'Invalid document ID' });
      }

      try {
        const args = [db, Number(childId), Number(documentId), req.auth.userId];
        const sharing = update
          ? setDocumentSharing(...args, req.body?.specialist_ids)
          : getDocumentSharing(...args);

        res.set('Cache-Control', 'no-store');
        return res.status(200).json(sharing);
      } catch (error) {
        if (error instanceof DocumentSharingError) {
          return res.status(error.status).json({ error: error.message });
        }
        return next(error);
      }
    };
  }

  router.get(
    '/:childId/documents/:documentId/permissions',
    requireChildAccess,
    createRequireRole(db, ['parent']),
    sharingHandler(false)
  );

  router.put(
    '/:childId/documents/:documentId/permissions',
    requireChildAccess,
    createRequireRole(db, ['parent']),
    sharingHandler(true)
  );

  return router;
}

module.exports = { createDocumentsRouter };
