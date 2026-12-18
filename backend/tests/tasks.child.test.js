const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');
const { linkChildAccount } = require('../src/db/childAccounts');

describe('KAN-123 child task access and completion', () => {
  const jwtSecret = 'synthetic-child-task-secret';
  let db, app, parent, specialist, childUser, otherUser, childId, otherChildId;
  const tokenFor = (id, role = 'child', extra = {}, secret = jwtSecret) =>
    jwt.sign({ role, ...extra }, secret, { subject: String(id), expiresIn: '1h' });
  const list = (token = tokenFor(childUser), query = '') => request(app)
    .get('/api/tasks/mine' + query).set('Authorization', 'Bearer ' + token);
  const complete = (id, token = tokenFor(childUser), body) => request(app)
    .patch('/api/tasks/' + id + '/complete').set('Authorization', 'Bearer ' + token).send(body);
  const insertTask = (child = childId, assigner = parent, due = '2026-12-18') =>
    Number(db.prepare(`
      INSERT INTO tasks(child_id, assigned_by, title, description, category, due_date)
      VALUES (?, ?, 'Read', 'Synthetic task', 'Academic', ?)
    `).run(child, assigner, due).lastInsertRowid);
  beforeEach(() => {
    db = createDatabase();
    const user = (email, role) => Number(db.prepare(`
      INSERT INTO users(first_name,last_name,email,password_hash,role)
      VALUES ('Test','User',?,'test-only',?)
    `).run(email, role).lastInsertRowid);
    parent = user('parent@example.test', 'parent');
    specialist = user('specialist@example.test', 'specialist');
    childUser = user('child@example.test', 'child');
    otherUser = user('other@example.test', 'child');
    const child = name => Number(db.prepare(`
      INSERT INTO children(parent_id,first_name,last_name,date_of_birth,grade)
      VALUES (?,?,'Test','2018-01-01','3')
    `).run(parent, name).lastInsertRowid);
    childId = child('Ada');
    otherChildId = child('Deniz');
    linkChildAccount(db, childId, childUser);
    linkChildAccount(db, otherChildId, otherUser);
    app = createApp(db, { jwtSecret });
  });
  afterEach(() => db.close());

  test('lists only own tasks from every assigner in due-date order, ignoring a spoofed child ID', async () => {
    const late = insertTask(childId, parent, '2026-12-20');
    const early = insertTask(childId, specialist, '2026-12-17');
    insertTask(otherChildId);
    const response = await list(tokenFor(childUser, 'child', { childId: otherChildId }), '?childId=' + otherChildId);
    expect(response.status).toBe(200);
    expect(response.body.tasks.map(task => task.id)).toEqual([early, late]);
    expect(response.body.tasks.every(task => task.child_id === childId)).toBe(true);
    expect(response.body.tasks[0]).toMatchObject({ status: 'Not Started', completed_at: null });
  });

  test('returns an empty own list and rejects an account whose mapping was removed', async () => {
    expect((await list()).body.tasks).toEqual([]);
    const token = tokenFor(childUser);
    db.prepare('DELETE FROM child_accounts WHERE user_id = ?').run(childUser);
    expect((await list(token)).status).toBe(403);
    expect((await complete(insertTask(), token)).status).toBe(403);
  });

  test.each(['Not Started', 'In Progress'])('completes an own %s task and exposes its timestamp to authorized assigners', async status => {
    const taskId = insertTask(childId, specialist);
    db.prepare('UPDATE tasks SET status = ? WHERE id = ?').run(status, taskId);
    db.prepare("INSERT INTO child_specialist_links(child_id,specialist_id,specialist_type) VALUES (?,?,'Educator')")
      .run(childId, specialist);
    const response = await complete(taskId, tokenFor(childUser), {
      child_id: otherChildId, assigned_by: parent, status: 'Not Started', completed_at: '2000-01-01'
    });
    expect(response.status).toBe(200);
    expect(response.body.task).toMatchObject({ id: taskId, child_id: childId, assigned_by: specialist, status: 'Completed' });
    expect(response.body.task.completed_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId)).toEqual(response.body.task);
    for (const [id, role] of [[parent, 'parent'], [specialist, 'specialist']]) {
      const visible = await request(app).get('/api/tasks?childId=' + childId)
        .set('Authorization', 'Bearer ' + tokenFor(id, role));
      expect(visible.status).toBe(200);
      expect(visible.body.tasks[0]).toMatchObject({
        status: 'Completed', completed_at: response.body.task.completed_at,
      });
    }
  });

  test('repeated and concurrent completion preserve the first timestamp', async () => {
    const taskId = insertTask();
    const responses = await Promise.all([complete(taskId), complete(taskId)]);
    expect(responses.map(response => response.status)).toEqual([200, 200]);
    expect(responses[0].body.task.completed_at).toBe(responses[1].body.task.completed_at);
    db.prepare("UPDATE tasks SET completed_at = '2026-01-01 10:00:00' WHERE id = ?").run(taskId);
    expect((await complete(taskId)).body.task.completed_at).toBe('2026-01-01 10:00:00');
  });

  test('foreign and nonexistent tasks return the same error without changing any tasks', async () => {
    insertTask();
    const foreign = insertTask(otherChildId);
    const before = db.prepare('SELECT * FROM tasks ORDER BY id').all();
    const denied = await complete(foreign, tokenFor(childUser, 'child', { childId: otherChildId }), { child_id: otherChildId });
    const absent = await complete(999999);
    expect(denied.status).toBe(403);
    expect(absent.status).toBe(403);
    expect(denied.body).toEqual(absent.body);
    expect(db.prepare('SELECT * FROM tasks ORDER BY id').all()).toEqual(before);
  });

  test.each(['0', '-1', 'abc', '1.5', '9007199254740992', '1 OR 1=1'])('rejects invalid task ID %s', async value => {
    const id = insertTask();
    expect((await complete(value)).status).toBe(400);
    expect(db.prepare('SELECT status FROM tasks WHERE id = ?').get(id).status).toBe('Not Started');
  });

  test('rejects missing, expired, invalid tokens and deleted accounts', async () => {
    const id = insertTask();
    expect((await request(app).get('/api/tasks/mine')).status).toBe(401);
    expect((await request(app).patch('/api/tasks/' + id + '/complete')).status).toBe(401);
    for (const token of ['bad', tokenFor(childUser, 'child', {}, 'wrong-secret'),
      jwt.sign({ role: 'child' }, jwtSecret, { subject: String(childUser), expiresIn: -1 })]) {
      expect((await list(token)).status).toBe(401);
      expect((await complete(id, token)).status).toBe(401);
    }
    const token = tokenFor(childUser);
    db.prepare('DELETE FROM child_accounts WHERE user_id = ?').run(childUser);
    db.prepare('DELETE FROM users WHERE id = ?').run(childUser);
    expect((await list(token)).status).toBe(401);
    expect((await complete(id, token)).status).toBe(401);
  });

  test('rejects parent/specialist roles and rechecks the stored role on every request', async () => {
    const id = insertTask();
    for (const [userId, role] of [[parent, 'parent'], [specialist, 'specialist']]) {
      expect((await list(tokenFor(userId, role))).status).toBe(403);
      expect((await complete(id, tokenFor(userId, role))).status).toBe(403);
    }
    const token = tokenFor(childUser);
    db.prepare("UPDATE users SET role = 'parent' WHERE id = ?").run(childUser);
    expect((await list(token)).status).toBe(403);
    expect((await complete(id, token)).status).toBe(403);
    expect(db.prepare('SELECT status FROM tasks WHERE id = ?').get(id).status).toBe('Not Started');
  });
});
