const { createDatabase } = require('../src/db/database');
const { seedUser, seedChildren } = require('../src/db/seed');

describe('Document metadata database', () => {
  let db;
  let childId;
  let uploaderId;

  function insertDocument(changes = {}) {
    const document = {
      child_id: childId,
      uploaded_by: uploaderId,
      original_name: 'report.pdf',
      mime_type: 'application/pdf',
      category: 'Reports',
      storage_key: 'test-report.pdf',
      ...changes
    };

    return db.prepare(`
      INSERT INTO documents (
        child_id, uploaded_by, original_name,
        mime_type, category, storage_key
      )
      VALUES (
        @child_id, @uploaded_by, @original_name,
        @mime_type, @category, @storage_key
      )
    `).run(document);
  }

  beforeEach(() => {
    db = createDatabase();
    seedUser(db);
    seedChildren(db);

    uploaderId = db.prepare(`
      SELECT id FROM users WHERE email = ?
    `).get('parent@example.test').id;

    childId = db.prepare(`
      SELECT id FROM children WHERE parent_id = ?
    `).get(uploaderId).id;
  });

  afterEach(() => {
    db?.close();
  });

  test('stores document metadata with the child, uploader and upload time', () => {
    const result = insertDocument();

    const document = db.prepare(`
      SELECT * FROM documents WHERE id = ?
    `).get(result.lastInsertRowid);

    expect(document).toMatchObject({
      child_id: childId,
      uploaded_by: uploaderId,
      original_name: 'report.pdf',
      mime_type: 'application/pdf',
      category: 'Reports',
      storage_key: 'test-report.pdf'
    });
    expect(document.uploaded_at).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/
    );
  });

  test.each([
    ['a nonexistent child', { child_id: -1 }],
    ['a nonexistent uploader', { uploaded_by: -1 }]
  ])('rejects %s without saving metadata', (_name, changes) => {
    expect(() => insertDocument(changes))
      .toThrow(/FOREIGN KEY constraint failed/);

    expect(db.prepare('SELECT COUNT(*) AS total FROM documents').get().total)
      .toBe(0);
  });

  test('rejects a duplicate storage key', () => {
    insertDocument();

    expect(() => insertDocument({ original_name: 'another-report.pdf' }))
      .toThrow(/UNIQUE constraint failed/);

    expect(db.prepare('SELECT COUNT(*) AS total FROM documents').get().total)
      .toBe(1);
  });

  test.each([
    ['a blank original name', { original_name: '   ' }],
    ['a blank storage key', { storage_key: '   ' }],
    ['an unsupported file type', { mime_type: 'text/plain' }],
    ['an invalid category', { category: 'Unknown' }]
  ])('rejects %s', (_name, changes) => {
    expect(() => insertDocument(changes))
      .toThrow(/CHECK constraint failed/);

    expect(db.prepare('SELECT COUNT(*) AS total FROM documents').get().total)
      .toBe(0);
  });

  test('can reopen an existing database without losing document metadata', () => {
    insertDocument();

    const snapshot = db.serialize();
    const reopened = createDatabase(snapshot);

    try {
      expect(reopened.prepare('SELECT COUNT(*) AS total FROM documents').get().total)
        .toBe(1);
    } finally {
      reopened.close();
    }
  });
});