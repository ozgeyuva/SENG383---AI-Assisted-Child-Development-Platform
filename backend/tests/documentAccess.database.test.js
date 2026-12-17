const { createDatabase } = require('../src/db/database');
const { seedUser, seedChildren } = require('../src/db/seed');
const { getAccessibleDocument } = require('../src/db/documentAccess');

describe('Document access queries', () => {
  let db;
  let parentId;
  let specialistId;
  let childId;
  let documentId;

  function createUser(email, role) {
    const result = db.prepare(`
      INSERT INTO users (
        first_name, last_name, email, password_hash, role
      )
      VALUES ('Test', 'User', ?, 'test-only', ?)
    `).run(email, role);

    return Number(result.lastInsertRowid);
  }

  function linkSpecialist(userId = specialistId) {
    db.prepare(`
      INSERT INTO child_specialist_links (
        child_id, specialist_id, specialist_type
      )
      VALUES (?, ?, 'Teacher')
    `).run(childId, userId);
  }

  function shareDocument(userId = specialistId) {
    db.prepare(`
      INSERT INTO document_specialist_permissions (
        document_id, specialist_id
      )
      VALUES (?, ?)
    `).run(documentId, userId);
  }

  beforeEach(() => {
    db = createDatabase();
    seedUser(db);
    seedChildren(db);

    parentId = db.prepare(`
      SELECT id FROM users WHERE email = ?
    `).get('parent@example.test').id;

    specialistId = db.prepare(`
      SELECT id FROM users WHERE email = ?
    `).get('specialist@example.test').id;

    childId = db.prepare(`
      SELECT id FROM children WHERE parent_id = ?
    `).get(parentId).id;

    const result = db.prepare(`
      INSERT INTO documents (
        child_id, uploaded_by, original_name,
        mime_type, category, storage_key
      )
      VALUES (?, ?, 'report.pdf', 'application/pdf', 'Reports', 'access-test.pdf')
    `).run(childId, parentId);

    documentId = Number(result.lastInsertRowid);
  });

  afterEach(() => {
    db?.close();
  });

  test('allows the child’s parent to access a specialist-uploaded document', () => {
    db.prepare(`
      UPDATE documents SET uploaded_by = ? WHERE id = ?
    `).run(specialistId, documentId);

    expect(getAccessibleDocument(db, documentId, parentId))
      .toMatchObject({ id: documentId, uploaded_by: specialistId });
  });

  test('rejects another parent', () => {
    const otherParentId = createUser('other-parent@example.test', 'parent');

    expect(getAccessibleDocument(db, documentId, otherParentId))
      .toBeUndefined();
  });

  test('allows a linked specialist to access their own upload without optional permission', () => {
    linkSpecialist();

    db.prepare(`
      UPDATE documents SET uploaded_by = ? WHERE id = ?
    `).run(specialistId, documentId);

    expect(getAccessibleDocument(db, documentId, specialistId))
      .toMatchObject({ id: documentId });
  });

  test('rejects a linked specialist without document permission', () => {
    linkSpecialist();

    expect(getAccessibleDocument(db, documentId, specialistId))
      .toBeUndefined();
  });

  test('allows a linked specialist with document permission', () => {
    linkSpecialist();
    shareDocument();

    expect(getAccessibleDocument(db, documentId, specialistId))
      .toMatchObject({ id: documentId });
  });

  test('rejects access after optional permission is removed', () => {
    linkSpecialist();
    shareDocument();

    expect(getAccessibleDocument(db, documentId, specialistId)).toBeDefined();

    db.prepare(`
      DELETE FROM document_specialist_permissions
      WHERE document_id = ? AND specialist_id = ?
    `).run(documentId, specialistId);

    expect(getAccessibleDocument(db, documentId, specialistId))
      .toBeUndefined();
  });

  test('rejects access after unlinking even if document permission remains', () => {
    linkSpecialist();
    shareDocument();

    expect(getAccessibleDocument(db, documentId, specialistId)).toBeDefined();

    db.prepare(`
      DELETE FROM child_specialist_links
      WHERE child_id = ? AND specialist_id = ?
    `).run(childId, specialistId);

    expect(getAccessibleDocument(db, documentId, specialistId))
      .toBeUndefined();
  });

  test('rejects the uploader after their specialist link is removed', () => {
    linkSpecialist();

    db.prepare(`
      UPDATE documents SET uploaded_by = ? WHERE id = ?
    `).run(specialistId, documentId);

    expect(getAccessibleDocument(db, documentId, specialistId)).toBeDefined();

    db.prepare(`
      DELETE FROM child_specialist_links
      WHERE child_id = ? AND specialist_id = ?
    `).run(childId, specialistId);

    expect(getAccessibleDocument(db, documentId, specialistId))
      .toBeUndefined();
  });

  test('rejects a child account even if an optional permission exists', () => {
    const childUserId = createUser('child@example.test', 'child');
    shareDocument(childUserId);

    expect(getAccessibleDocument(db, documentId, childUserId))
      .toBeUndefined();
  });

  test('rejects a specialist linked only to a different child', () => {
    const otherChild = db.prepare(`
      INSERT INTO children (
        parent_id, first_name, last_name, date_of_birth, grade
      )
      VALUES (?, 'Other', 'Child', '2018-05-10', '3')
    `).run(parentId);

    db.prepare(`
      INSERT INTO child_specialist_links (
        child_id, specialist_id, specialist_type
      )
      VALUES (?, ?, 'Teacher')
    `).run(otherChild.lastInsertRowid, specialistId);

    shareDocument();

    expect(getAccessibleDocument(db, documentId, specialistId))
      .toBeUndefined();
  });

  test('returns no document for a nonexistent account or document', () => {
    expect(getAccessibleDocument(db, documentId, -1)).toBeUndefined();
    expect(getAccessibleDocument(db, -1, parentId)).toBeUndefined();
  });
});