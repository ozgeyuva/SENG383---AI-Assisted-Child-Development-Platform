const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');
const { seedUser, seedChildren } = require('../src/db/seed');

describe('Document list API', () => {
  const jwtSecret = 'document-list-test-secret';

  let db;
  let app;
  let parent;
  let specialist;
  let childId;

  function tokenFor(user) {
    return jwt.sign({ role: user.role }, jwtSecret, {
      subject: String(user.id),
      expiresIn: '1h',
      algorithm: 'HS256'
    });
  }

  function listAs(user, selectedChildId = childId) {
    let result = request(app)
      .get(`/api/children/${selectedChildId}/documents`);

    if (user) {
      result = result.set('Authorization', `Bearer ${tokenFor(user)}`);
    }

    return result;
  }

  function addDocument(selectedChildId, uploaderId, storageKey) {
    return Number(db.prepare(`
      INSERT INTO documents (
        child_id, uploaded_by, original_name,
        mime_type, category, storage_key
      )
      VALUES (?, ?, 'report.pdf', 'application/pdf', 'Reports', ?)
    `).run(selectedChildId, uploaderId, storageKey).lastInsertRowid);
  }

  function linkSpecialist() {
    db.prepare(`
      INSERT INTO child_specialist_links (
        child_id, specialist_id, specialist_type
      )
      VALUES (?, ?, 'Teacher')
    `).run(childId, specialist.id);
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

    app = createApp(db, { jwtSecret });
  });

  afterEach(() => {
    db?.close();
  });

  test('returns document metadata and uploader details to the parent', async () => {
    const documentId = addDocument(childId, parent.id, 'parent-report');

    const response = await listAs(parent);

    expect(response.status).toBe(200);
    expect(response.body.documents).toHaveLength(1);
    expect(response.body.documents[0]).toEqual({
      id: documentId,
      child_id: childId,
      uploaded_by: parent.id,
      original_name: 'report.pdf',
      mime_type: 'application/pdf',
      category: 'Reports',
      uploaded_at: expect.any(String),
      uploader_name: 'Demo Parent',
      uploader_role: 'parent'
    });
  });

  test('returns only documents belonging to the selected child', async () => {
    const selectedDocumentId = addDocument(childId, parent.id, 'selected-report');

    const otherChildId = Number(db.prepare(`
      INSERT INTO children (
        parent_id, first_name, last_name, date_of_birth, grade
      )
      VALUES (?, 'Ada', 'Demo', '2018-05-10', '3')
    `).run(parent.id).lastInsertRowid);

    addDocument(otherChildId, parent.id, 'other-report');

    const response = await listAs(parent);

    expect(response.status).toBe(200);
    expect(response.body.documents.map(document => document.id))
      .toEqual([selectedDocumentId]);
  });

  test('allows a linked specialist to list documents without optional sharing grants', async () => {
    linkSpecialist();
    const documentId = addDocument(childId, parent.id, 'linked-report');

    const response = await listAs(specialist);

    expect(response.status).toBe(200);
    expect(response.body.documents.map(document => document.id))
      .toEqual([documentId]);
  });

  test('returns an empty list when the child has no documents', async () => {
    const response = await listAs(parent);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ documents: [] });
  });

  test('rejects another parent', async () => {
    const result = db.prepare(`
      INSERT INTO users (
        first_name, last_name, email, password_hash, role
      )
      VALUES ('Other', 'Parent', 'other@example.test', 'test-only', 'parent')
    `).run();

    const response = await listAs({
      id: Number(result.lastInsertRowid),
      role: 'parent'
    });

    expect(response.status).toBe(403);
    expect(response.body).not.toHaveProperty('documents');
  });

  test('rejects an unlinked specialist', async () => {
    const response = await listAs(specialist);

    expect(response.status).toBe(403);
  });

  test('rejects the same token after the specialist link is removed', async () => {
    linkSpecialist();
    addDocument(childId, parent.id, 'revocation-report');

    const token = tokenFor(specialist);
    const url = `/api/children/${childId}/documents`;

    const before = await request(app)
      .get(url)
      .set('Authorization', `Bearer ${token}`);

    expect(before.status).toBe(200);
    expect(before.body.documents).toHaveLength(1);

    db.prepare(`
      DELETE FROM child_specialist_links
      WHERE child_id = ? AND specialist_id = ?
    `).run(childId, specialist.id);

    const after = await request(app)
      .get(url)
      .set('Authorization', `Bearer ${token}`);

    expect(after.status).toBe(403);
    expect(after.body).not.toHaveProperty('documents');
  });

  test('rejects a child account', async () => {
    const result = db.prepare(`
      INSERT INTO users (
        first_name, last_name, email, password_hash, role
      )
      VALUES ('Test', 'Child', 'child@example.test', 'test-only', 'child')
    `).run();

    const response = await listAs({
      id: Number(result.lastInsertRowid),
      role: 'child'
    });

    expect(response.status).toBe(403);
  });

  test('rejects a request without a token', async () => {
    const response = await listAs(null);

    expect(response.status).toBe(401);
  });

  test.each(['abc', '0', '-1', '1.5', '9007199254740992'])(
    'rejects invalid child ID %s',
    async invalidId => {
      const response = await listAs(parent, invalidId);

      expect(response.status).toBe(400);
    }
  );
});