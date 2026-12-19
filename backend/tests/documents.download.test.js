const request = require('supertest');
const jwt = require('jsonwebtoken');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');
const { seedUser, seedChildren } = require('../src/db/seed');

describe('Document view and download API', () => {
  const jwtSecret = 'document-download-test-secret';
  const content = Buffer.from('%PDF-1.4\nTest document\n%%EOF');
  const storageKey = 'download-test-file';

  let db;
  let app;
  let uploadDirectory;
  let parent;
  let specialist;
  let childId;
  let documentId;

  function tokenFor(user) {
    return jwt.sign({ role: user.role }, jwtSecret, {
      subject: String(user.id),
      expiresIn: '1h',
      algorithm: 'HS256'
    });
  }

  function documentUrl(action) {
    return `/api/children/${childId}/documents/${documentId}/${action}`;
  }

  function linkSpecialist() {
    db.prepare(`
      INSERT INTO child_specialist_links (
        child_id, specialist_id, specialist_type
      )
      VALUES (?, ?, 'Teacher')
    `).run(childId, specialist.id);
  }

  // Collect the raw response bytes for exact file-content comparisons.
  function parseFile(response, callback) {
    const chunks = [];

    response.on('data', chunk => chunks.push(Buffer.from(chunk)));
    response.on('end', () => callback(null, Buffer.concat(chunks)));
    response.on('error', callback);
  }

  beforeEach(() => {
    db = createDatabase();
    seedUser(db);
    seedChildren(db);

    const findUser = db.prepare(`
      SELECT id, role FROM users WHERE email = ?
    `);

    parent = findUser.get('parent@example.test');
    specialist = findUser.get('specialist@example.test');

    childId = db.prepare(`
      SELECT id FROM children WHERE parent_id = ?
    `).get(parent.id).id;

    documentId = Number(db.prepare(`
      INSERT INTO documents (
        child_id, uploaded_by, original_name,
        mime_type, category, storage_key
      )
      VALUES (?, ?, 'report.pdf', 'application/pdf', 'Reports', ?)
    `).run(childId, parent.id, storageKey).lastInsertRowid);

    uploadDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lumi-download-test-')
    );

    fs.writeFileSync(path.join(uploadDirectory, storageKey), content);

    app = createApp(db, { jwtSecret, uploadDirectory });
  });

  afterEach(() => {
    db?.close();

    if (uploadDirectory) {
      fs.rmSync(uploadDirectory, { recursive: true, force: true });
    }
  });

  test.each([
    ['view', 'inline'],
    ['download', 'attachment']
  ])('allows the parent to %s the exact file', async (action, disposition) => {
    const response = await request(app)
      .get(documentUrl(action))
      .set('Authorization', `Bearer ${tokenFor(parent)}`)
      .buffer(true)
      .parse(parseFile);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(content);
    expect(response.headers['content-type']).toMatch(/^application\/pdf/);
    expect(response.headers['content-disposition']).toMatch(
      new RegExp(`^${disposition}; filename=(?:"report\\.pdf"|report\\.pdf)$`)
    );
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  test.each(['view', 'download'])(
    'allows a linked specialist to %s without optional sharing permission',
    async action => {
      linkSpecialist();

      const response = await request(app)
        .get(documentUrl(action))
        .set('Authorization', `Bearer ${tokenFor(specialist)}`)
        .buffer(true)
        .parse(parseFile);

      expect(response.status).toBe(200);
      expect(response.body).toEqual(content);
    }
  );

  test.each(['view', 'download'])(
    'rejects the same %s URL and token after unlinking',
    async action => {
      linkSpecialist();

      const token = tokenFor(specialist);
      const url = documentUrl(action);

      const before = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${token}`);

      expect(before.status).toBe(200);

      db.prepare(`
        DELETE FROM child_specialist_links
        WHERE child_id = ? AND specialist_id = ?
      `).run(childId, specialist.id);

      const after = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${token}`);

      expect(after.status).toBe(403);
      expect(after.headers['content-disposition']).toBeUndefined();
    }
  );

  test.each([
    ['parent', 403],
    ['child', 403],
    ['anonymous', 401]
  ])('rejects an unauthorized %s request', async (role, expectedStatus) => {
    let downloadRequest = request(app).get(documentUrl('download'));

    if (role !== 'anonymous') {
      const result = db.prepare(`
        INSERT INTO users (
          first_name, last_name, email, password_hash, role
        )
        VALUES ('Other', 'User', ?, 'test-only', ?)
      `).run(`other-${role}@example.test`, role);

      downloadRequest = downloadRequest.set(
        'Authorization',
        `Bearer ${tokenFor({
          id: Number(result.lastInsertRowid),
          role
        })}`
      );
    }

    const response = await downloadRequest;

    expect(response.status).toBe(expectedStatus);
    expect(response.headers['content-disposition']).toBeUndefined();
  });

  test('rejects a document ID placed under a different owned child', async () => {
    const otherChildId = Number(db.prepare(`
      INSERT INTO children (
        parent_id, first_name, last_name, date_of_birth, grade
      )
      VALUES (?, 'Ada', 'Demo', '2018-05-10', '3')
    `).run(parent.id).lastInsertRowid);

    const response = await request(app)
      .get(`/api/children/${otherChildId}/documents/${documentId}/download`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`);

    expect(response.status).toBe(403);
  });

  test('returns 404 when an authorized document file is missing', async () => {
    fs.unlinkSync(path.join(uploadDirectory, storageKey));

    const response = await request(app)
      .get(documentUrl('download'))
      .set('Authorization', `Bearer ${tokenFor(parent)}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Document file not found' });
  });

  test('rejects an invalid document ID', async () => {
    const response = await request(app)
      .get(`/api/children/${childId}/documents/abc/download`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`);

    expect(response.status).toBe(400);
  });
    test.each(['upload', 'list', 'view', 'download'])(
    'rejects child %s requests without changing documents or files',
    async action => {
      const childAccountId = Number(db.prepare(`
        INSERT INTO users (
          first_name, last_name, email, password_hash, role
        )
        VALUES (
          'Test', 'Child', 'child-access@example.test', 'test-only', 'child'
        )
      `).run().lastInsertRowid);

      const authorization = `Bearer ${tokenFor({
        id: childAccountId,
        role: 'child'
      })}`;

      const documentsBefore = db.prepare(`
        SELECT * FROM documents ORDER BY id
      `).all();

      const filesBefore = fs.readdirSync(uploadDirectory).sort();

      let response;

      if (action === 'upload') {
        response = await request(app)
          .post(`/api/children/${childId}/documents`)
          .set('Authorization', authorization)
          .field('category', 'Reports')
          .attach('file', content, {
            filename: 'child-report.pdf',
            contentType: 'application/pdf'
          });
      } else {
        const url = action === 'list'
          ? `/api/children/${childId}/documents`
          : documentUrl(action);

        response = await request(app)
          .get(url)
          .set('Authorization', authorization);
      }

      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: 'Access denied' });
      expect(response.headers['content-disposition']).toBeUndefined();

      expect(db.prepare(`
        SELECT * FROM documents ORDER BY id
      `).all()).toEqual(documentsBefore);

      expect(fs.readdirSync(uploadDirectory).sort()).toEqual(filesBefore);

      expect(fs.readFileSync(path.join(uploadDirectory, storageKey)))
        .toEqual(content);
    }
  );

  test.each([
    ['view', 'parent'],
    ['download', 'parent'],
    ['view', 'specialist'],
    ['download', 'specialist']
  ])(
    'revokes %s through the parent unlink API when the uploader is the %s',
    async (action, uploaderRole) => {
      linkSpecialist();

      if (uploaderRole === 'specialist') {
        db.prepare(`
          UPDATE documents SET uploaded_by = ? WHERE id = ?
        `).run(specialist.id, documentId);
      }

      // An optional grant must not retain access after the child link is removed.
      db.prepare(`
        INSERT INTO document_specialist_permissions (
          document_id, specialist_id
        ) VALUES (?, ?)
      `).run(documentId, specialist.id);

      const specialistToken = tokenFor(specialist);
      const parentToken = tokenFor(parent);
      const url = documentUrl(action);
      const metadataBefore = db.prepare(`
        SELECT * FROM documents WHERE id = ?
      `).get(documentId);

      const before = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${specialistToken}`)
        .buffer(true)
        .parse(parseFile);

      expect(before.status).toBe(200);
      expect(before.body).toEqual(content);

      const unlink = await request(app)
        .delete(`/api/children/${childId}/specialists/${specialist.id}`)
        .set('Authorization', `Bearer ${parentToken}`)
        .send({ confirmed: true });

      expect(unlink.status).toBe(204);

      const after = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${specialistToken}`);

      expect(after.status).toBe(403);
      expect(after.headers['content-disposition']).toBeUndefined();

      const listAfter = await request(app)
        .get(`/api/children/${childId}/documents`)
        .set('Authorization', `Bearer ${specialistToken}`);

      expect(listAfter.status).toBe(403);

      expect(db.prepare(`
        SELECT * FROM child_specialist_links
        WHERE child_id = ? AND specialist_id = ?
      `).get(childId, specialist.id)).toBeUndefined();

      expect(db.prepare(`
        SELECT * FROM document_specialist_permissions
        WHERE document_id = ? AND specialist_id = ?
      `).get(documentId, specialist.id)).toBeUndefined();

      expect(db.prepare(`
        SELECT * FROM documents WHERE id = ?
      `).get(documentId)).toEqual(metadataBefore);

      expect(fs.readFileSync(path.join(uploadDirectory, storageKey)))
        .toEqual(content);

      const parentAfter = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${parentToken}`)
        .buffer(true)
        .parse(parseFile);

      expect(parentAfter.status).toBe(200);
      expect(parentAfter.body).toEqual(content);
    }
  );

  test('rejects new specialist uploads after parent unlinking without writing data or files', async () => {
    linkSpecialist();
    const specialistToken = tokenFor(specialist);

    const documentsBefore = db.prepare(`
      SELECT * FROM documents ORDER BY id
    `).all();
    const filesBefore = fs.readdirSync(uploadDirectory).sort();

    const unlink = await request(app)
      .delete(`/api/children/${childId}/specialists/${specialist.id}`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`)
      .send({ confirmed: true });

    expect(unlink.status).toBe(204);

    const uploadAfter = await request(app)
      .post(`/api/children/${childId}/documents`)
      .set('Authorization', `Bearer ${specialistToken}`)
      .field('category', 'Reports')
      .attach('file', content, {
        filename: 'after-unlink.pdf',
        contentType: 'application/pdf'
      });

    expect(uploadAfter.status).toBe(403);
    expect(db.prepare(`
      SELECT * FROM documents ORDER BY id
    `).all()).toEqual(documentsBefore);
    expect(fs.readdirSync(uploadDirectory).sort()).toEqual(filesBefore);
    expect(fs.readFileSync(path.join(uploadDirectory, storageKey)))
      .toEqual(content);
  });

});
