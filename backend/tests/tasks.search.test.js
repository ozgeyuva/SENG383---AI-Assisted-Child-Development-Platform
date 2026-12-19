const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');

describe('KAN-132 specialist assignment search', () => {
  let db, app, specialist, parent, other, child, own;
  const jwtSecret = 'synthetic-search-secret';
  const token = (id, role = 'specialist') => jwt.sign({ role }, jwtSecret, { subject: String(id), expiresIn: '1h' });
  const search = (query = '', id = specialist, role) => request(app).get('/api/tasks/assigned' + query)
    .set('Authorization', 'Bearer ' + token(id, role));
  beforeEach(() => {
    db = createDatabase();
    const user = role => Number(db.prepare("INSERT INTO users(first_name,last_name,email,password_hash,role) VALUES ('Test','User',?,'test-only',?)")
      .run(role + Math.random() + '@example.test', role).lastInsertRowid);
    parent = user('parent'); specialist = user('specialist'); other = user('specialist');
    child = Number(db.prepare("INSERT INTO children(parent_id,first_name,last_name,date_of_birth,grade) VALUES (?,'Émma','Smith','2018-01-01','3')").run(parent).lastInsertRowid);
    db.prepare("INSERT INTO child_specialist_links(child_id,specialist_id,specialist_type) VALUES (?,?,'Educator')").run(child, specialist);
    const add = (assigner, title) => Number(db.prepare("INSERT INTO tasks(child_id,assigned_by,title,description,category,due_date) VALUES (?,?,?,'Private description','Academic','2026-12-19')")
      .run(child, assigner, title).lastInsertRowid);
    own = add(specialist, 'Read a Book 100%'); add(parent, 'Parent secret'); add(other, 'Other specialist secret');
    app = createApp(db, { jwtSecret });
  });
  afterEach(() => db.close());
  test.each(['read', '  READ   A BOOK ', 'ÉMMA', 'Émma   Smith', '100%', ''])('matches title or child name literally: %s', async value => {
    const response = await search('?search=' + encodeURIComponent(value));
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.tasks.map(task => task.id)).toEqual([own]);
  });
  test.each(['Parent secret', 'Other specialist secret', 'Private description', "' OR 1=1 --", '_', 'Book 100% Émma'])('does not broaden results: %s', async value => {
    expect((await search('?search=' + encodeURIComponent(value))).body.tasks).toEqual([]);
  });
  test('ignores client assigner IDs and excludes revoked child links', async () => {
    expect((await search('?assigned_by=' + parent)).body.tasks.map(task => task.id)).toEqual([own]);
    db.prepare('DELETE FROM child_specialist_links WHERE specialist_id = ?').run(specialist);
    expect((await search()).body.tasks).toEqual([]);
  });
  test.each(['?search=a&search=b', '?search%5Bname%5D=a', '?search=' + 'a'.repeat(201)])('rejects malformed search %s', async query => {
    expect((await search(query)).status).toBe(400);
  });
  test('requires an existing specialist account, regardless of token role', async () => {
    expect((await request(app).get('/api/tasks/assigned')).status).toBe(401);
    expect((await search('', parent, 'specialist')).status).toBe(403);
    db.prepare("UPDATE users SET role = 'parent' WHERE id = ?").run(specialist);
    expect((await search()).status).toBe(403);
    expect((await search('', 99999)).status).toBe(401);
  });
});
