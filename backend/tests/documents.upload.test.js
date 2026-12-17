const request = require('supertest');
const jwt = require('jsonwebtoken');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');
const { seedUser, seedChildren } = require('../src/db/seed');
describe('Document uploads', () => {
  const jwtSecret = 'document-upload-test-secret';
  const content = Buffer.from('%PDF-1.4\nTest document\n%%EOF');

  let db;
  let app;
  let uploadDirectory;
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

  function uploadAs(user, category = 'Reports') {
    let uploadRequest = request(app)
      .post(`/api/children/${childId}/documents`);

    if (user) {
      uploadRequest = uploadRequest.set(
        'Authorization',
        `Bearer ${tokenFor(user)}`
      );
    }

    return uploadRequest
      .field('category', category)
      .attach('file', content, {
        filename: 'report.pdf',
        contentType: 'application/pdf'
      });
  }

  function expectNoUpload() {
    expect(db.prepare('SELECT COUNT(*) AS total FROM documents').get().total)
      .toBe(0);
    expect(fs.readdirSync(uploadDirectory)).toEqual([]);
  }

  beforeEach(() => {
    db = createDatabase();
    seedUser(db);
    seedChildren(db);

    parent = db.prepare(`
      SELECT id, role FROM users WHERE email = ?
    `).get('parent@example.test');

    specialist = db.prepare(`
      SELECT id, role FROM users WHERE email = ?
    `).get('specialist@example.test');

    childId = db.prepare(`
      SELECT id FROM children WHERE parent_id = ?
    `).get(parent.id).id;

    uploadDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lumi-upload-test-')
    );

    app = createApp(db, { jwtSecret, uploadDirectory });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    db?.close();

    if (uploadDirectory) {
      fs.rmSync(uploadDirectory, { recursive: true, force: true });
    }
  });

  test('saves the parent upload to disk and stores its metadata', async () => {
    const response = await uploadAs(parent);

    expect(response.status).toBe(201);
    expect(response.body.document).toMatchObject({
      child_id: childId,
      uploaded_by: parent.id,
      original_name: 'report.pdf',
      mime_type: 'application/pdf',
      category: 'Reports'
    });
    expect(response.body.document).not.toHaveProperty('storage_key');

    const document = db.prepare(`
      SELECT * FROM documents WHERE id = ?
    `).get(response.body.document.id);

    expect(fs.readdirSync(uploadDirectory)).toEqual([document.storage_key]);
    expect(fs.readFileSync(path.join(uploadDirectory, document.storage_key)))
      .toEqual(content);
  });

  test('allows a currently linked specialist to upload', async () => {
    db.prepare(`
      INSERT INTO child_specialist_links (
        child_id, specialist_id, specialist_type
      )
      VALUES (?, ?, 'Teacher')
    `).run(childId, specialist.id);

    const response = await uploadAs(specialist);

    expect(response.status).toBe(201);

    const document = db.prepare(`
      SELECT * FROM documents WHERE id = ?
    `).get(response.body.document.id);

    expect(document.uploaded_by).toBe(specialist.id);
    expect(fs.readFileSync(path.join(uploadDirectory, document.storage_key)))
      .toEqual(content);
  });

  test('rejects an anonymous upload without saving anything', async () => {
    const response = await uploadAs(null);

    expect(response.status).toBe(401);
    expectNoUpload();
  });

  test('rejects an unlinked specialist without saving anything', async () => {
    const response = await uploadAs(specialist);

    expect(response.status).toBe(403);
    expectNoUpload();
  });

  test.each([
    ['parent', 'other-parent@example.test'],
    ['child', 'child@example.test']
  ])('rejects another %s account without saving anything', async (role, email) => {
    const result = db.prepare(`
      INSERT INTO users (
        first_name, last_name, email, password_hash, role
      )
      VALUES ('Other', 'User', ?, 'test-only', ?)
    `).run(email, role);

    const response = await uploadAs({
      id: Number(result.lastInsertRowid),
      role
    });

    expect(response.status).toBe(403);
    expectNoUpload();
  });

  test('rejects an invalid category without saving anything', async () => {
    const response = await uploadAs(parent, 'Unknown');

    expect(response.status).toBe(400);
    expectNoUpload();
  });

  test('rejects a missing file without saving metadata', async () => {
    const response = await request(app)
      .post(`/api/children/${childId}/documents`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`)
      .field('category', 'Reports');

    expect(response.status).toBe(400);
    expectNoUpload();
  });

  test('cleans up the file if inserting metadata fails', async () => {
    db.exec(`
      CREATE TEMP TRIGGER prevent_document_insert
      BEFORE INSERT ON documents
      BEGIN
        SELECT RAISE(ABORT, 'Simulated metadata failure');
      END;
    `);

    jest.spyOn(console, 'error').mockImplementation(() => {});

    const response = await uploadAs(parent);

    expect(response.status).toBe(500);
    expectNoUpload();
  });
    test.each([
    [
      'plain text disguised as PDF',
      'report.pdf',
      'application/pdf',
      Buffer.from('This is plain text')
    ],
    [
      'PDF content with a PNG extension',
      'report.png',
      'application/pdf',
      content
    ],
    [
      'PDF content with a PNG MIME type',
      'report.pdf',
      'image/png',
      content
    ],
    [
      'an unsupported extension',
      'report.exe',
      'application/pdf',
      content
    ],
    [
      'an unsupported MIME type',
      'report.pdf',
      'text/plain',
      content
    ],
    [
      'an incomplete PNG signature',
      'image.png',
      'image/png',
      Buffer.from([0x89, 0x50, 0x4e])
    ]
  ])('rejects %s without saving anything', async (
    _name, filename, contentType, fileContent
  ) => {
    const response = await request(app)
      .post(`/api/children/${childId}/documents`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`)
      .field('category', 'Reports')
      .attach('file', fileContent, { filename, contentType });

    expect(response.status).toBe(400);
    expectNoUpload();
  });

  test.each([
    ['one byte below 10 MB', 10 * 1024 * 1024 - 1, 201],
    ['exactly 10 MB', 10 * 1024 * 1024, 201],
    ['one byte above 10 MB', 10 * 1024 * 1024 + 1, 413]
  ])('handles a file %s', async (_name, size, expectedStatus) => {
    const fileContent = Buffer.alloc(size, 0x20);
    content.copy(fileContent);

    const response = await request(app)
      .post(`/api/children/${childId}/documents`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`)
      .field('category', 'Reports')
      .attach('file', fileContent, {
        filename: 'large-report.pdf',
        contentType: 'application/pdf'
      });

    expect(response.status).toBe(expectedStatus);

    if (expectedStatus === 413) {
      expectNoUpload();
      return;
    }

    const document = db.prepare(`
      SELECT * FROM documents WHERE id = ?
    `).get(response.body.document.id);

    expect(fs.statSync(
      path.join(uploadDirectory, document.storage_key)
    ).size).toBe(size);
  });
    test('accepts a PNG upload with matching extension, MIME type and signature', async () => {
    const pngContent = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
      'base64'
    );

    const response = await request(app)
      .post(`/api/children/${childId}/documents`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`)
      .field('category', 'Health')
      .attach('file', pngContent, {
        filename: 'image.png',
        contentType: 'image/png'
      });

    expect(response.status).toBe(201);
    expect(response.body.document).toMatchObject({
      original_name: 'image.png',
      mime_type: 'image/png',
      category: 'Health'
    });

    const document = db.prepare(`
      SELECT * FROM documents WHERE id = ?
    `).get(response.body.document.id);

    expect(fs.readFileSync(path.join(uploadDirectory, document.storage_key)))
      .toEqual(pngContent);
  });

  test.each(['jpg', 'jpeg'])(
    'accepts a JPEG upload with a .%s extension',
    async extension => {
      const jpegContent = Buffer.from([
        0xff, 0xd8, 0xff, 0xe0,
        0x00, 0x10, 0x4a, 0x46, 0x49, 0x46,
        0x00, 0x01, 0x01, 0x00,
        0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
        0xff, 0xd9
      ]);

      const response = await request(app)
        .post(`/api/children/${childId}/documents`)
        .set('Authorization', `Bearer ${tokenFor(parent)}`)
        .field('category', 'Assessments')
        .attach('file', jpegContent, {
          filename: `image.${extension}`,
          contentType: 'image/jpeg'
        });

      expect(response.status).toBe(201);
      expect(response.body.document).toMatchObject({
        original_name: `image.${extension}`,
        mime_type: 'image/jpeg',
        category: 'Assessments'
      });

      const document = db.prepare(`
        SELECT * FROM documents WHERE id = ?
      `).get(response.body.document.id);

      expect(fs.readFileSync(path.join(uploadDirectory, document.storage_key)))
        .toEqual(jpegContent);
    }
  );
});