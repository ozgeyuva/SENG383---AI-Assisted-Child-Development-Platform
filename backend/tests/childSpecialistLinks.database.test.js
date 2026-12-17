const { createDatabase } = require('../src/db/database');
const { removeChildSpecialistLink } = require('../src/db/childSpecialistLinks');
const {
    seedUser,
    seedChildren,
    seedChildSpecialistLinks
} = require('../src/db/seed');

test('seeds one demo link and rejects a duplicate child-specialist pair', () => {
    const db = createDatabase();

    try {
        seedUser(db);
        seedChildren(db);
        seedChildSpecialistLinks(db);
        seedChildSpecialistLinks(db);

        const links = db.prepare('SELECT * FROM child_specialist_links').all();
        const child = db.prepare("SELECT id FROM children WHERE first_name = 'Deniz'").get();
        const specialist = db.prepare('SELECT id FROM users WHERE email = ?')
            .get('specialist@example.test');

        expect(links).toEqual([{
            child_id: child.id,
            specialist_id: specialist.id,
            specialist_type: 'Teacher'
        }]);

        expect(() => {
            db.prepare(`
                INSERT INTO child_specialist_links (
                    child_id, specialist_id, specialist_type
                )
                VALUES (?, ?, ?)
            `).run(child.id, specialist.id, 'Teacher');
        }).toThrow(/UNIQUE constraint failed/);
    } finally {
        db.close();
    }
});
test('removes only the selected child-specialist link', () => {
  const db = createDatabase();

  try {
    seedUser(db);
    seedChildren(db);

    const child = db.prepare('SELECT id FROM children').get();
    const specialist = db.prepare('SELECT id FROM users WHERE email = ?')
      .get('specialist@example.test');
    const otherSpecialist = db.prepare(`
      INSERT INTO users (first_name, last_name, email, password_hash, role)
      VALUES ('Other', 'Specialist', 'other-specialist@example.test', 'test-only', 'specialist')
    `).run();

    const insertLink = db.prepare(`
      INSERT INTO child_specialist_links (child_id, specialist_id, specialist_type)
      VALUES (?, ?, 'Teacher')
    `);
    insertLink.run(child.id, specialist.id);
    insertLink.run(child.id, otherSpecialist.lastInsertRowid);

    expect(removeChildSpecialistLink(db, child.id, specialist.id)).toBe(true);
    expect(removeChildSpecialistLink(db, child.id, specialist.id)).toBe(false);
    expect(db.prepare(`
      SELECT specialist_id FROM child_specialist_links WHERE child_id = ?
    `).all(child.id)).toEqual([
      { specialist_id: Number(otherSpecialist.lastInsertRowid) }
    ]);
  } finally {
    db.close();
  }
});
describe('Document permission cleanup on unlink', () => {
  let db;
  let childId;
  let specialistId;
  let documentId;
  let otherDocumentId;
  let otherSpecialistId;

  beforeEach(() => {
    db = createDatabase();
    seedUser(db);
    seedChildren(db);

    const parent = db.prepare(`
      SELECT id FROM users WHERE email = ?
    `).get('parent@example.test');

    childId = db.prepare(`
      SELECT id FROM children WHERE parent_id = ?
    `).get(parent.id).id;

    specialistId = db.prepare(`
      SELECT id FROM users WHERE email = ?
    `).get('specialist@example.test').id;

    otherSpecialistId = Number(db.prepare(`
      INSERT INTO users (
        first_name, last_name, email, password_hash, role
      )
      VALUES (
        'Other', 'Specialist', 'other@example.test', 'test-only', 'specialist'
      )
    `).run().lastInsertRowid);

    const otherChildId = Number(db.prepare(`
      INSERT INTO children (
        parent_id, first_name, last_name, date_of_birth, grade
      )
      VALUES (?, 'Ada', 'Demo', '2018-05-10', '3')
    `).run(parent.id).lastInsertRowid);

    const insertLink = db.prepare(`
      INSERT INTO child_specialist_links (
        child_id, specialist_id, specialist_type
      )
      VALUES (?, ?, 'Teacher')
    `);

    insertLink.run(childId, specialistId);
    insertLink.run(childId, otherSpecialistId);
    insertLink.run(otherChildId, specialistId);

    const insertDocument = db.prepare(`
      INSERT INTO documents (
        child_id, uploaded_by, original_name,
        mime_type, category, storage_key
      )
      VALUES (?, ?, 'report.pdf', 'application/pdf', 'Reports', ?)
    `);

    documentId = Number(
      insertDocument.run(childId, parent.id, 'first-report.pdf').lastInsertRowid
    );

    otherDocumentId = Number(
      insertDocument.run(otherChildId, parent.id, 'other-report.pdf').lastInsertRowid
    );

    const insertPermission = db.prepare(`
      INSERT INTO document_specialist_permissions (
        document_id, specialist_id
      )
      VALUES (?, ?)
    `);

    insertPermission.run(documentId, specialistId);
    insertPermission.run(documentId, otherSpecialistId);
    insertPermission.run(otherDocumentId, specialistId);
  });

  afterEach(() => {
    db?.close();
  });

  test('cleans only the selected child-specialist permissions and keeps them removed after relinking', () => {
    expect(removeChildSpecialistLink(db, childId, specialistId)).toBe(true);

    const remainingPermissions = db.prepare(`
      SELECT document_id, specialist_id
      FROM document_specialist_permissions
      ORDER BY document_id, specialist_id
    `).all();

    expect(remainingPermissions).toEqual([
      { document_id: documentId, specialist_id: otherSpecialistId },
      { document_id: otherDocumentId, specialist_id: specialistId }
    ]);

    db.prepare(`
      INSERT INTO child_specialist_links (
        child_id, specialist_id, specialist_type
      )
      VALUES (?, ?, 'Teacher')
    `).run(childId, specialistId);

    expect(db.prepare(`
      SELECT * FROM document_specialist_permissions
      WHERE document_id = ? AND specialist_id = ?
    `).get(documentId, specialistId)).toBeUndefined();
  });

  test('restores permissions if removing the child-specialist link fails', () => {
    db.exec(`
      CREATE TEMP TRIGGER prevent_unlink
      BEFORE DELETE ON child_specialist_links
      BEGIN
        SELECT RAISE(ABORT, 'Simulated unlink failure');
      END;
    `);

    expect(() => removeChildSpecialistLink(db, childId, specialistId))
      .toThrow(/Simulated unlink failure/);

    expect(db.prepare(`
      SELECT * FROM child_specialist_links
      WHERE child_id = ? AND specialist_id = ?
    `).get(childId, specialistId)).toBeDefined();

    expect(db.prepare(`
      SELECT * FROM document_specialist_permissions
      WHERE document_id = ? AND specialist_id = ?
    `).get(documentId, specialistId)).toBeDefined();
  });
});