const request = require('supertest');
const jwt = require('jsonwebtoken');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');
const { seedUser, seedChildren } = require('../src/db/seed');
const { setDocumentSharing } = require('../src/db/documentSharing');

describe('Parent-managed document sharing', () => {
  const jwtSecret = 'document-sharing-test-secret';
  const content = Buffer.from('%PDF-1.4\nSharing test\n%%EOF');
  let db;
  let app;
  let uploadDirectory;
  let parent;
  let specialist;
  let secondSpecialist;
  let outsider;
  let otherParent;
  let childAccount;
  let childId;
  let otherChildId;
  let documentId;
  let secondDocumentId;
  let otherDocumentId;

  function tokenFor(account) {
    return jwt.sign({ role: account.role }, jwtSecret, {
      subject: String(account.id),
      expiresIn: '1h',
      algorithm: 'HS256'
    });
  }

  function permissions(method = 'get', account = parent, selectedDocument = documentId,
    selectedChild = childId) {
    const pending = request(app)[method](
      `/api/children/${selectedChild}/documents/${selectedDocument}/permissions`
    );
    return account ? pending.set('Authorization', `Bearer ${tokenFor(account)}`) : pending;
  }

  function fileRequest(account, action = 'download', selectedDocument = documentId) {
    return request(app)
      .get(`/api/children/${childId}/documents/${selectedDocument}/${action}`)
      .set('Authorization', `Bearer ${tokenFor(account)}`);
  }

  function listRequest(account) {
    return request(app)
      .get(`/api/children/${childId}/documents`)
      .set('Authorization', `Bearer ${tokenFor(account)}`);
  }

  function addUser(email, role) {
    const result = db.prepare(`
      INSERT INTO users (first_name, last_name, email, password_hash, role)
      VALUES ('Test', 'Account', ?, 'test-only', ?)
    `).run(email, role);
    return { id: Number(result.lastInsertRowid), role };
  }

  function addDocument(selectedChild, storageKey) {
    const result = db.prepare(`
      INSERT INTO documents (
        child_id, uploaded_by, original_name, mime_type, category, storage_key
      ) VALUES (?, ?, 'report.pdf', 'application/pdf', 'Reports', ?)
    `).run(selectedChild, parent.id, storageKey);
    fs.writeFileSync(path.join(uploadDirectory, storageKey), content);
    return Number(result.lastInsertRowid);
  }

  beforeEach(() => {
    db = createDatabase();
    seedUser(db);
    seedChildren(db);
    parent = db.prepare('SELECT id, role FROM users WHERE email = ?')
      .get('parent@example.test');
    specialist = db.prepare('SELECT id, role FROM users WHERE email = ?')
      .get('specialist@example.test');
    secondSpecialist = addUser('second-sharing@example.test', 'specialist');
    outsider = addUser('outsider-sharing@example.test', 'specialist');
    otherParent = addUser('other-sharing@example.test', 'parent');
    childAccount = addUser('child-sharing@example.test', 'child');
    childId = db.prepare('SELECT id FROM children WHERE parent_id = ?')
      .get(parent.id).id;
    otherChildId = Number(db.prepare(`
      INSERT INTO children (parent_id, first_name, last_name, date_of_birth, grade)
      VALUES (?, 'Ada', 'Demo', '2018-05-10', '3')
    `).run(parent.id).lastInsertRowid);

    const insertLink = db.prepare(`
      INSERT INTO child_specialist_links (child_id, specialist_id, specialist_type)
      VALUES (?, ?, 'Teacher')
    `);
    insertLink.run(childId, specialist.id);
    insertLink.run(childId, secondSpecialist.id);
    insertLink.run(otherChildId, outsider.id);

    uploadDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'lumi-sharing-test-'));
    documentId = addDocument(childId, 'first-file');
    secondDocumentId = addDocument(childId, 'second-file');
    otherDocumentId = addDocument(otherChildId, 'other-child-file');
    app = createApp(db, { jwtSecret, uploadDirectory });
  });

  afterEach(() => {
    db?.close();
    if (uploadDirectory) fs.rmSync(uploadDirectory, { recursive: true, force: true });
    jest.restoreAllMocks();
  });

  test('reports the all-linked baseline without silently enabling restricted sharing', async () => {
    const result = await permissions();
    expect(result.status).toBe(200);
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.body).toMatchObject({
      document_id: documentId,
      sharing_mode: 'all_linked',
      specialist_ids: [specialist.id, secondSpecialist.id]
    });
    expect(result.body.specialists).toHaveLength(2);
    expect(result.body.specialists.every(item => item.can_view && !item.required)).toBe(true);
    expect(db.prepare('SELECT * FROM document_sharing_settings').all()).toEqual([]);
    expect((await fileRequest(secondSpecialist)).status).toBe(200);
  });

  test('saves the selected recipients and returns the same state on subsequent GET', async () => {
    const result = await permissions('put').send({ specialist_ids: [specialist.id] });
    expect(result.status).toBe(200);
    expect(result.body.sharing_mode).toBe('selected');
    expect(result.body.specialist_ids).toEqual([specialist.id]);
    expect(result.body.specialists.find(item => item.id === secondSpecialist.id).can_view)
      .toBe(false);
    const reread = await permissions();
    expect(reread.body).toEqual(result.body);

    const repeated = await permissions('put').send({ specialist_ids: [specialist.id] });
    expect(repeated.status).toBe(200);
    expect(db.prepare(`
      SELECT specialist_id FROM document_specialist_permissions WHERE document_id = ?
    `).all(documentId)).toEqual([{ specialist_id: specialist.id }]);
  });

  test('applies selection consistently to listing, viewing and downloading', async () => {
    const saved = await permissions('put').send({ specialist_ids: [specialist.id] });
    expect(saved.status).toBe(200);

    for (const action of ['view', 'download']) {
      expect((await fileRequest(specialist, action)).status).toBe(200);
      const denied = await fileRequest(secondSpecialist, action);
      expect(denied.status).toBe(403);
      expect(denied.headers['content-disposition']).toBeUndefined();
    }

    const selectedList = await listRequest(specialist);
    expect(selectedList.body.documents.map(item => item.id))
      .toEqual(expect.arrayContaining([documentId, secondDocumentId]));
    const excludedList = await listRequest(secondSpecialist);
    expect(excludedList.status).toBe(200);
    expect(excludedList.body.documents.map(item => item.id)).toEqual([secondDocumentId]);
  });

  test('keeps parent access when no specialist is selected', async () => {
    const saved = await permissions('put').send({ specialist_ids: [] });
    expect(saved.status).toBe(200);
    expect(saved.body.specialist_ids).toEqual([]);
    expect(saved.body.sharing_mode).toBe('selected');

    for (const action of ['view', 'download']) {
      expect((await fileRequest(parent, action)).status).toBe(200);
      expect((await fileRequest(specialist, action)).status).toBe(403);
      expect((await fileRequest(secondSpecialist, action)).status).toBe(403);
    }
    expect((await listRequest(parent)).body.documents.map(item => item.id))
      .toEqual(expect.arrayContaining([documentId, secondDocumentId]));
  });

  test('revokes a removed recipient immediately with the same token and URL', async () => {
    expect((await permissions('put').send({ specialist_ids: [specialist.id] })).status).toBe(200);
    const authorization = `Bearer ${tokenFor(specialist)}`;
    const url = `/api/children/${childId}/documents/${documentId}/download`;
    expect((await request(app).get(url).set('Authorization', authorization)).status).toBe(200);

    expect((await permissions('put').send({ specialist_ids: [secondSpecialist.id] })).status).toBe(200);
    const denied = await request(app).get(url).set('Authorization', authorization);
    expect(denied.status).toBe(403);
    expect(denied.headers['content-disposition']).toBeUndefined();
    expect((await fileRequest(secondSpecialist)).status).toBe(200);
    expect((await fileRequest(specialist, 'download', secondDocumentId)).status).toBe(200);
  });

  test('retains a currently linked uploader even if omitted from the selected IDs', async () => {
    db.prepare('UPDATE documents SET uploaded_by = ? WHERE id = ?')
      .run(specialist.id, documentId);
    const saved = await permissions('put').send({ specialist_ids: [] });
    expect(saved.status).toBe(200);
    expect(saved.body.specialist_ids).toEqual([specialist.id]);
    expect(saved.body.specialists.find(item => item.id === specialist.id))
      .toMatchObject({ required: true, can_view: true });
    expect((await fileRequest(specialist)).status).toBe(200);
    expect((await fileRequest(secondSpecialist)).status).toBe(403);

    const unlink = await request(app)
      .delete(`/api/children/${childId}/specialists/${specialist.id}`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`)
      .send({ confirmed: true });
    expect(unlink.status).toBe(204);
    expect((await fileRequest(specialist)).status).toBe(403);
    expect((await fileRequest(parent)).status).toBe(200);
  });

  test('rejects a stale permission after the specialist link is removed', async () => {
    expect((await permissions('put').send({ specialist_ids: [specialist.id] })).status).toBe(200);
    const unlink = await request(app)
      .delete(`/api/children/${childId}/specialists/${specialist.id}`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`)
      .send({ confirmed: true });
    expect(unlink.status).toBe(204);

    db.prepare(`
      INSERT INTO document_specialist_permissions (document_id, specialist_id)
      VALUES (?, ?)
    `).run(documentId, specialist.id);
    expect((await fileRequest(specialist)).status).toBe(403);
    expect((await listRequest(specialist)).status).toBe(403);
    const state = await permissions();
    expect(state.body.specialist_ids).not.toContain(specialist.id);
    expect(state.body.specialists.map(item => item.id)).not.toContain(specialist.id);
  });

  test.each(['get', 'put'].flatMap(method => [
    [method, 'anonymous', 401],
    [method, 'otherParent', 403],
    [method, 'specialist', 403],
    [method, 'child', 403]
  ]))('%s permissions rejects %s', async (method, role, expectedStatus) => {
    const accounts = { anonymous: null, otherParent, specialist, child: childAccount };
    const pending = permissions(method, accounts[role]);
    const result = await (method === 'put' ? pending.send({ specialist_ids: [] }) : pending);
    expect(result.status).toBe(expectedStatus);
    expect(db.prepare('SELECT * FROM document_sharing_settings').all()).toEqual([]);
    expect(db.prepare('SELECT * FROM document_specialist_permissions').all()).toEqual([]);
  });

  test.each([
    ['missing IDs', undefined],
    ['null IDs', null],
    ['text instead of an array', 'all'],
    ['a fractional ID', [1.5]],
    ['a text ID', ['2']],
    ['a zero ID', [0]],
    ['a negative ID', [-1]]
  ])('rejects %s without changing existing sharing', async (_label, specialistIds) => {
    expect((await permissions('put').send({ specialist_ids: [specialist.id] })).status).toBe(200);
    const before = (await permissions()).body;
    const result = await permissions('put').send({ specialist_ids: specialistIds });
    expect(result.status).toBe(400);
    expect((await permissions()).body).toEqual(before);
  });

  test('rejects duplicate IDs without enabling sharing', async () => {
    const result = await permissions('put').send({ specialist_ids: [specialist.id, specialist.id] });
    expect(result.status).toBe(400);
    expect(db.prepare('SELECT * FROM document_sharing_settings').all()).toEqual([]);
  });

  test.each(['other-child specialist', 'parent account', 'nonexistent account'])(
    'rejects a recipient who is a %s without partial writes', async kind => {
      const id = kind === 'other-child specialist' ? outsider.id
        : kind === 'parent account' ? parent.id : 999999;
      const result = await permissions('put').send({ specialist_ids: [specialist.id, id] });
      expect(result.status).toBe(400);
      expect(db.prepare('SELECT * FROM document_sharing_settings').all()).toEqual([]);
      expect(db.prepare('SELECT * FROM document_specialist_permissions').all()).toEqual([]);
    }
  );

  test.each(['get', 'put'])('%s rejects a document under a different owned child', async method => {
    const pending = permissions(method, parent, otherDocumentId, childId);
    const result = await (method === 'put' ? pending.send({ specialist_ids: [] }) : pending);
    expect(result.status).toBe(403);
    expect(db.prepare('SELECT * FROM document_sharing_settings').all()).toEqual([]);
  });

  test.each(['get', 'put'])('%s rejects an invalid document ID', async method => {
    const pending = permissions(method, parent, 'invalid');
    const result = await (method === 'put' ? pending.send({ specialist_ids: [] }) : pending);
    expect(result.status).toBe(400);
  });

  test('rolls back mode and permission changes when an insert fails', () => {
    // The first insert succeeds and the second fails: neither may remain committed.
    db.exec(`
      CREATE TRIGGER reject_test_permission
      BEFORE INSERT ON document_specialist_permissions
      WHEN NEW.specialist_id = ${secondSpecialist.id}
      BEGIN
        SELECT RAISE(ABORT, 'synthetic permission failure');
      END;
    `);

    expect(() => setDocumentSharing(db, childId, documentId, parent.id,
      [specialist.id, secondSpecialist.id])).toThrow(/synthetic permission failure/);
    expect(db.prepare('SELECT * FROM document_sharing_settings').all()).toEqual([]);
    expect(db.prepare('SELECT * FROM document_specialist_permissions').all()).toEqual([]);
  });
});
