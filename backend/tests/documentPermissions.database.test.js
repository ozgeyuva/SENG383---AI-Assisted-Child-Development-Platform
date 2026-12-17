const { createDatabase } = require('../src/db/database');
const { seedUser, seedChildren } = require('../src/db/seed');

describe('Document specialist permissions database', () => {
  let db;
  let documentId;
  let specialistId;

  function addPermission(selectedDocumentId = documentId, userId = specialistId) {
    return db.prepare(`
      INSERT INTO document_specialist_permissions (document_id, specialist_id)
      VALUES (?, ?)
    `).run(selectedDocumentId, userId);
  }

  beforeEach(() => {
    db = createDatabase();
    seedUser(db);
    seedChildren(db);

    const parent = db.prepare(`
      SELECT id FROM users WHERE email = ?
    `).get('parent@example.test');

    specialistId = db.prepare(`
      SELECT id FROM users WHERE email = ?
    `).get('specialist@example.test').id;

    const child = db.prepare(`
      SELECT id FROM children WHERE parent_id = ?
    `).get(parent.id);

    const result = db.prepare(`
      INSERT INTO documents (
        child_id, uploaded_by, original_name,
        mime_type, category, storage_key
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      child.id,
      parent.id,
      'report.pdf',
      'application/pdf',
      'Reports',
      'permission-test-report.pdf'
    );

    documentId = Number(result.lastInsertRowid);
  });

  afterEach(() => {
    db?.close();
  });

  test('stores a specialist permission for a document', () => {
    addPermission();

    expect(db.prepare(`
      SELECT * FROM document_specialist_permissions
    `).all()).toEqual([
      { document_id: documentId, specialist_id: specialistId }
    ]);
  });

  test('rejects a duplicate document-specialist permission', () => {
    addPermission();

    expect(() => addPermission()).toThrow(/UNIQUE constraint failed/);

    expect(db.prepare(`
      SELECT COUNT(*) AS total FROM document_specialist_permissions
    `).get().total).toBe(1);
  });

  test.each([
    ['document', -1, null],
    ['specialist account', null, -1]
  ])('rejects a nonexistent %s', (_name, selectedDocumentId, userId) => {
    expect(() => addPermission(
      selectedDocumentId ?? documentId,
      userId ?? specialistId
    )).toThrow(/FOREIGN KEY constraint failed/);

    expect(db.prepare(`
      SELECT COUNT(*) AS total FROM document_specialist_permissions
    `).get().total).toBe(0);
  });

  test('removes permissions when the document is deleted', () => {
    addPermission();

    db.prepare('DELETE FROM documents WHERE id = ?').run(documentId);

    expect(db.prepare(`
      SELECT * FROM document_specialist_permissions
    `).all()).toEqual([]);

    expect(db.prepare(`
      SELECT id FROM users WHERE id = ?
    `).get(specialistId)).toBeDefined();
  });

  test('removes permissions when the specialist account is deleted', () => {
    addPermission();

    db.prepare('DELETE FROM users WHERE id = ?').run(specialistId);

    expect(db.prepare(`
      SELECT * FROM document_specialist_permissions
    `).all()).toEqual([]);

    expect(db.prepare(`
      SELECT id FROM documents WHERE id = ?
    `).get(documentId)).toBeDefined();
  });
});