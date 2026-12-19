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
      uploader_role: 'parent',
      sharing_mode: 'all_linked',
      shared_with: [],
      is_private: true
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
    test('searches document names using a partial case-insensitive match', async () => {
    const matchingId = addDocument(childId, parent.id, 'matching-report');
    const otherId = addDocument(childId, parent.id, 'other-file');

    db.prepare(`
      UPDATE documents SET original_name = ? WHERE id = ?
    `).run('Weekly REPORT.pdf', matchingId);

    db.prepare(`
      UPDATE documents SET original_name = ? WHERE id = ?
    `).run('Assessment.pdf', otherId);

    const response = await listAs(parent).query({ search: ' report ' });

    expect(response.status).toBe(200);
    expect(response.body.documents.map(document => document.id))
      .toEqual([matchingId]);
  });

  test('returns an empty list when no document name matches', async () => {
    addDocument(childId, parent.id, 'no-match-report');

    const response = await listAs(parent).query({ search: 'missing' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ documents: [] });
  });

  test('returns all child documents for an empty search', async () => {
    const documentId = addDocument(childId, parent.id, 'empty-search-report');

    const response = await listAs(parent).query({ search: '   ' });

    expect(response.status).toBe(200);
    expect(response.body.documents.map(document => document.id))
      .toEqual([documentId]);
  });

  test.each([
    ['%', 'Progress 100%.pdf'],
    ['_', 'Health_record.pdf'],
    ['!', 'Important!.pdf']
  ])('treats %s as a literal filename character', async (search, filename) => {
    const matchingId = addDocument(childId, parent.id, 'special-character');
    addDocument(childId, parent.id, 'ordinary-report');

    db.prepare(`
      UPDATE documents SET original_name = ? WHERE id = ?
    `).run(filename, matchingId);

    const response = await listAs(parent).query({ search });

    expect(response.status).toBe(200);
    expect(response.body.documents.map(document => document.id))
      .toEqual([matchingId]);
  });

  test('does not return matching documents belonging to another child', async () => {
    const otherChildId = Number(db.prepare(`
      INSERT INTO children (
        parent_id, first_name, last_name, date_of_birth, grade
      )
      VALUES (?, 'Ada', 'Demo', '2018-05-10', '3')
    `).run(parent.id).lastInsertRowid);

    addDocument(otherChildId, parent.id, 'other-child-search');

    const response = await listAs(parent).query({ search: 'report' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ documents: [] });
  });

  test('allows a linked specialist to search accessible documents', async () => {
    linkSpecialist();

    const documentId = addDocument(childId, parent.id, 'specialist-search');

    const response = await listAs(specialist).query({ search: 'report' });

    expect(response.status).toBe(200);
    expect(response.body.documents.map(document => document.id))
      .toEqual([documentId]);
  });

  test('rejects an unlinked specialist even when a document name matches', async () => {
    addDocument(childId, parent.id, 'unlinked-search');

    const response = await listAs(specialist).query({ search: 'report' });

    expect(response.status).toBe(403);
    expect(response.body).not.toHaveProperty('documents');
  });

  test('rejects multiple search values', async () => {
    const response = await listAs(parent)
      .query('search=report&search=health');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Search must be text' });
  });
    test.each(['Reports', 'Assessments', 'Health', 'Forms'])(
    'returns only documents in category %s',
    async category => {
      const matchingId = addDocument(childId, parent.id, 'category-match');
      const otherId = addDocument(childId, parent.id, 'category-other');

      db.prepare(`
        UPDATE documents SET category = ? WHERE id = ?
      `).run(category, matchingId);

      const otherCategory = category === 'Reports' ? 'Health' : 'Reports';

      db.prepare(`
        UPDATE documents SET category = ? WHERE id = ?
      `).run(otherCategory, otherId);

      const response = await listAs(parent).query({ category });

      expect(response.status).toBe(200);
      expect(response.body.documents.map(document => document.id))
        .toEqual([matchingId]);
    }
  );

  test('combines the name search and category filter', async () => {
    const matchingId = addDocument(childId, parent.id, 'combined-match');
    const wrongNameId = addDocument(childId, parent.id, 'combined-wrong-name');
    addDocument(childId, parent.id, 'combined-wrong-category');

    db.prepare(`
      UPDATE documents SET category = 'Health' WHERE id IN (?, ?)
    `).run(matchingId, wrongNameId);

    db.prepare(`
      UPDATE documents SET original_name = 'assessment.pdf' WHERE id = ?
    `).run(wrongNameId);

    const response = await listAs(parent).query({
      search: 'report',
      category: 'Health'
    });

    expect(response.status).toBe(200);
    expect(response.body.documents.map(document => document.id))
      .toEqual([matchingId]);
  });

  test('returns an empty list when the category has no matching documents', async () => {
    addDocument(childId, parent.id, 'empty-category');

    const response = await listAs(parent).query({ category: 'Forms' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ documents: [] });
  });

  test.each(['Unknown', '', '   '])(
    'rejects invalid category value %j',
    async category => {
      const response = await listAs(parent).query({ category });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: 'Invalid document category'
      });
    }
  );

  test('rejects multiple category values', async () => {
    const response = await listAs(parent)
      .query('category=Reports&category=Health');

    expect(response.status).toBe(400);
  });

  test('allows a linked specialist to filter documents', async () => {
    linkSpecialist();
    const documentId = addDocument(childId, parent.id, 'specialist-filter');

    const response = await listAs(specialist).query({ category: 'Reports' });

    expect(response.status).toBe(200);
    expect(response.body.documents.map(document => document.id))
      .toEqual([documentId]);
  });

  test('does not include documents from another child when filtering', async () => {
    const otherChildId = Number(db.prepare(`
      INSERT INTO children (
        parent_id, first_name, last_name, date_of_birth, grade
      )
      VALUES (?, 'Ada', 'Demo', '2018-05-10', '3')
    `).run(parent.id).lastInsertRowid);

    addDocument(otherChildId, parent.id, 'other-child-category');

    const response = await listAs(parent).query({ category: 'Reports' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ documents: [] });
  });

  function addSharingSpecialist(email, selectedChild = childId) {
    const result = db.prepare(`
      INSERT INTO users (first_name, last_name, email, password_hash, role)
      VALUES ('Linked', 'Specialist', ?, 'test-only', 'specialist')
    `).run(email);
    const id = Number(result.lastInsertRowid);
    db.prepare(`
      INSERT INTO child_specialist_links (child_id, specialist_id, specialist_type)
      VALUES (?, ?, 'Teacher')
    `).run(selectedChild, id);
    return id;
  }

  async function updateSharing(selectedDocument, ids) {
    const result = await request(app)
      .put(`/api/children/${childId}/documents/${selectedDocument}/permissions`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`)
      .send({ specialist_ids: ids });
    expect(result.status).toBe(200);
    return result;
  }

  test('returns currently linked recipients for the default all-linked sharing mode', async () => {
    linkSpecialist();
    const secondId = addSharingSpecialist('metadata-second@example.test');
    addDocument(childId, parent.id, 'metadata-default');
    const response = await listAs(parent);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.documents[0]).toMatchObject({
      sharing_mode: 'all_linked',
      is_private: false,
      shared_with: [
        { id: specialist.id, first_name: 'Demo', last_name: 'Specialist', specialist_type: 'Teacher' },
        { id: secondId, first_name: 'Linked', last_name: 'Specialist', specialist_type: 'Teacher' }
      ]
    });
    expect(response.body.documents[0]).not.toHaveProperty('storage_key');
    for (const recipient of response.body.documents[0].shared_with) {
      expect(Object.keys(recipient).sort()).toEqual([
        'first_name', 'id', 'last_name', 'specialist_type'
      ]);
    }
  });

  test('returns each document own selected recipients without mixing rows', async () => {
    linkSpecialist();
    const secondId = addSharingSpecialist('metadata-isolation@example.test');
    const firstId = addDocument(childId, parent.id, 'metadata-first');
    const secondDocument = addDocument(childId, parent.id, 'metadata-second');
    await updateSharing(firstId, [specialist.id]);
    await updateSharing(secondDocument, [secondId]);
    const response = await listAs(parent);
    expect(response.status).toBe(200);
    const first = response.body.documents.find(item => item.id === firstId);
    const second = response.body.documents.find(item => item.id === secondDocument);
    expect(first.sharing_mode).toBe('selected');
    expect(first.shared_with.map(item => item.id)).toEqual([specialist.id]);
    expect(second.shared_with.map(item => item.id)).toEqual([secondId]);
    expect(first.is_private).toBe(false);
    expect(second.is_private).toBe(false);
  });

  test('marks an explicitly restricted parent-uploaded document as Private', async () => {
    linkSpecialist();
    const documentId = addDocument(childId, parent.id, 'metadata-private');
    await updateSharing(documentId, []);
    const response = await listAs(parent);
    expect(response.status).toBe(200);
    expect(response.body.documents[0]).toMatchObject({
      id: documentId,
      sharing_mode: 'selected',
      shared_with: [],
      is_private: true
    });
    expect((await listAs(specialist)).body.documents).toEqual([]);
  });

  test('includes the linked uploader and does not incorrectly label the document Private', async () => {
    linkSpecialist();
    const documentId = addDocument(childId, specialist.id, 'metadata-uploader');
    await updateSharing(documentId, []);
    const response = await listAs(parent);
    expect(response.status).toBe(200);
    expect(response.body.documents[0].shared_with.map(item => item.id))
      .toEqual([specialist.id]);
    expect(response.body.documents[0].is_private).toBe(false);
  });

  test('removes an unlinked specialist from metadata even if a stale grant exists', async () => {
    linkSpecialist();
    const documentId = addDocument(childId, parent.id, 'metadata-revocation');
    await updateSharing(documentId, [specialist.id]);
    const before = await listAs(parent);
    expect(before.body.documents[0].shared_with.map(item => item.id))
      .toEqual([specialist.id]);

    const unlink = await request(app)
      .delete(`/api/children/${childId}/specialists/${specialist.id}`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`)
      .send({ confirmed: true });
    expect(unlink.status).toBe(204);
    db.prepare(`
      INSERT INTO document_specialist_permissions (document_id, specialist_id)
      VALUES (?, ?)
    `).run(documentId, specialist.id);

    const after = await listAs(parent);
    expect(after.status).toBe(200);
    expect(after.body.documents[0].shared_with).toEqual([]);
    expect(after.body.documents[0].is_private).toBe(true);
    expect((await listAs(specialist)).status).toBe(403);
  });

  test('does not report a recipient whose current account role is no longer specialist', async () => {
    linkSpecialist();
    const documentId = addDocument(childId, parent.id, 'metadata-role-change');
    await updateSharing(documentId, [specialist.id]);
    db.prepare("UPDATE users SET role = 'child' WHERE id = ?").run(specialist.id);
    const response = await listAs(parent);
    expect(response.status).toBe(200);
    expect(response.body.documents[0].shared_with).toEqual([]);
    expect(response.body.documents[0].is_private).toBe(true);
  });

  test('does not expose recipients linked only to a different child', async () => {
    linkSpecialist();
    const documentId = addDocument(childId, parent.id, 'metadata-child-scope');
    const otherChild = Number(db.prepare(`
      INSERT INTO children (parent_id, first_name, last_name, date_of_birth, grade)
      VALUES (?, 'Ada', 'Demo', '2018-05-10', '3')
    `).run(parent.id).lastInsertRowid);
    const outsiderId = addSharingSpecialist('metadata-outsider@example.test', otherChild);
    await updateSharing(documentId, [specialist.id]);
    db.prepare(`
      INSERT INTO document_specialist_permissions (document_id, specialist_id)
      VALUES (?, ?)
    `).run(documentId, outsiderId);

    const response = await listAs(parent);
    expect(response.status).toBe(200);
    const ids = response.body.documents[0].shared_with.map(item => item.id);
    expect(ids).toEqual([specialist.id]);
    expect(ids).not.toContain(outsiderId);
  });

  test('returns sharing metadata only for documents the requesting specialist can access', async () => {
    linkSpecialist();
    const hiddenId = addDocument(childId, parent.id, 'metadata-hidden');
    const visibleId = addDocument(childId, parent.id, 'metadata-visible');
    db.prepare('UPDATE documents SET original_name = ? WHERE id = ?')
      .run('Private health report.pdf', hiddenId);
    await updateSharing(hiddenId, []);

    const response = await listAs(specialist);
    expect(response.status).toBe(200);
    expect(response.body.documents.map(item => item.id)).toEqual([visibleId]);
    expect(response.body.documents[0].shared_with.map(item => item.id))
      .toEqual([specialist.id]);
    expect(JSON.stringify(response.body)).not.toContain('Private health report.pdf');
    expect(response.body.documents[0]).not.toHaveProperty('storage_key');
  });

  test('preserves sharing metadata when name and category filters are combined', async () => {
    linkSpecialist();
    const matchingId = addDocument(childId, parent.id, 'metadata-filter-match');
    addDocument(childId, parent.id, 'metadata-filter-other');
    db.prepare(`
      UPDATE documents SET original_name = 'Medical report.pdf', category = 'Health'
      WHERE id = ?
    `).run(matchingId);
    await updateSharing(matchingId, [specialist.id]);

    const response = await listAs(parent).query({ search: 'Medical', category: 'Health' });
    expect(response.status).toBe(200);
    expect(response.body.documents).toHaveLength(1);
    expect(response.body.documents[0]).toMatchObject({
      id: matchingId,
      sharing_mode: 'selected',
      is_private: false
    });
    expect(response.body.documents[0].shared_with.map(item => item.id))
      .toEqual([specialist.id]);
  });

  test('returns updated recipients on the next request using the same token', async () => {
    linkSpecialist();
    const secondId = addSharingSpecialist('metadata-refresh@example.test');
    const documentId = addDocument(childId, parent.id, 'metadata-refresh');
    const authorization = `Bearer ${tokenFor(parent)}`;
    const url = `/api/children/${childId}/documents`;

    await updateSharing(documentId, [specialist.id]);
    const before = await request(app).get(url).set('Authorization', authorization);
    expect(before.status).toBe(200);
    expect(before.body.documents[0].shared_with.map(item => item.id))
      .toEqual([specialist.id]);

    await updateSharing(documentId, [secondId]);
    const after = await request(app).get(url).set('Authorization', authorization);
    expect(after.status).toBe(200);
    expect(after.headers['cache-control']).toBe('no-store');
    expect(after.body.documents[0].shared_with.map(item => item.id)).toEqual([secondId]);
  });
});
