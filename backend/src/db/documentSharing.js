class DocumentSharingError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'DocumentSharingError';
    this.status = status;
  }
}

function ownedDocument(db, childId, documentId, parentId) {
  const document = db.prepare(`
    SELECT documents.id, documents.uploaded_by
    FROM documents
    JOIN children ON children.id = documents.child_id
    JOIN users AS account ON account.id = @parentId
    WHERE documents.id = @documentId
      AND documents.child_id = @childId
      AND children.parent_id = account.id
      AND account.role = 'parent'
  `).get({ childId, documentId, parentId });

  if (!document) {
    throw new DocumentSharingError(403, 'Document is not accessible');
  }

  return document;
}

function readSharing(db, childId, document) {
  const configured = !!db.prepare(`
    SELECT document_id FROM document_sharing_settings WHERE document_id = ?
  `).get(document.id);

  const selectedIds = new Set(db.prepare(`
    SELECT specialist_id FROM document_specialist_permissions
    WHERE document_id = ?
  `).all(document.id).map(row => row.specialist_id));

  const specialists = db.prepare(`
    SELECT account.id, account.first_name, account.last_name,
           links.specialist_type
    FROM child_specialist_links AS links
    JOIN users AS account ON account.id = links.specialist_id
    WHERE links.child_id = ? AND account.role = 'specialist'
    ORDER BY account.id ASC
  `).all(childId).map(specialist => {
    const required = specialist.id === document.uploaded_by;
    return {
      ...specialist,
      required,
      can_view: !configured || required || selectedIds.has(specialist.id)
    };
  });

  return {
    document_id: document.id,
    sharing_mode: configured ? 'selected' : 'all_linked',
    specialist_ids: specialists.filter(item => item.can_view).map(item => item.id),
    specialists
  };
}

function getDocumentSharing(db, childId, documentId, parentId) {
  const document = ownedDocument(db, childId, documentId, parentId);
  return readSharing(db, childId, document);
}

function setDocumentSharing(db, childId, documentId, parentId, specialistIds) {
  return db.transaction(() => {
    const document = ownedDocument(db, childId, documentId, parentId);

    if (!Array.isArray(specialistIds) || specialistIds.some(id =>
      !Number.isSafeInteger(id) || id < 1
    )) {
      throw new DocumentSharingError(400, 'Specialist IDs must be an array of positive integers');
    }

    if (new Set(specialistIds).size !== specialistIds.length) {
      throw new DocumentSharingError(400, 'Specialist IDs must not contain duplicates');
    }

    const current = readSharing(db, childId, document);
    const linkedIds = new Set(current.specialists.map(item => item.id));

    if (specialistIds.some(id => !linkedIds.has(id))) {
      throw new DocumentSharingError(400, 'Every recipient must be a currently linked specialist');
    }

    const effectiveIds = new Set(specialistIds);
    for (const specialist of current.specialists) {
      if (specialist.required) effectiveIds.add(specialist.id);
    }

    db.prepare(`
      INSERT INTO document_sharing_settings (document_id) VALUES (?)
      ON CONFLICT(document_id) DO NOTHING
    `).run(documentId);

    db.prepare(`
      DELETE FROM document_specialist_permissions WHERE document_id = ?
    `).run(documentId);

    const insert = db.prepare(`
      INSERT INTO document_specialist_permissions (document_id, specialist_id)
      VALUES (?, ?)
    `);

    for (const id of [...effectiveIds].sort((a, b) => a - b)) {
      insert.run(documentId, id);
    }

    return readSharing(db, childId, document);
  })();
}

// Call only with document rows already filtered by current user access.
// Read child-scoped settings once, rather than running a query for each row.
function withDocumentSharingMetadata(db, childId, documents) {
  if (documents.length === 0) return [];
  if (documents.some(document => document.child_id !== childId)) {
    throw new Error('Document metadata child scope mismatch');
  }

  const linked = db.prepare(`
    SELECT account.id, account.first_name, account.last_name,
           links.specialist_type
    FROM child_specialist_links AS links
    JOIN users AS account ON account.id = links.specialist_id
    WHERE links.child_id = ? AND account.role = 'specialist'
    ORDER BY account.id ASC
  `).all(childId);

  const configured = new Set(db.prepare(`
    SELECT settings.document_id
    FROM document_sharing_settings AS settings
    JOIN documents ON documents.id = settings.document_id
    WHERE documents.child_id = ?
  `).all(childId).map(row => row.document_id));

  const grants = new Map();
  for (const row of db.prepare(`
    SELECT permissions.document_id, permissions.specialist_id
    FROM document_specialist_permissions AS permissions
    JOIN documents ON documents.id = permissions.document_id
    WHERE documents.child_id = ?
  `).all(childId)) {
    if (!grants.has(row.document_id)) grants.set(row.document_id, new Set());
    grants.get(row.document_id).add(row.specialist_id);
  }

  return documents.map(document => {
    const selected = configured.has(document.id);
    const recipients = linked.filter(specialist =>
      !selected || specialist.id === document.uploaded_by ||
      grants.get(document.id)?.has(specialist.id)
    );

    return {
      ...document,
      sharing_mode: selected ? 'selected' : 'all_linked',
      shared_with: recipients.map(specialist => ({ ...specialist })),
      is_private: recipients.length === 0
    };
  });
}

module.exports = {
  getDocumentSharing,
  setDocumentSharing,
  withDocumentSharingMetadata,
  DocumentSharingError
};
