const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');
const { linkChildAccount } = require('../src/db/childAccounts');
const { startTaskForChild } = require('../src/db/tasks');

describe('KAN-130 task status transitions', () => {
  const jwtSecret = 'synthetic-task-transitions-secret';
  let db, app, parent, specialist, childUser, childId, otherChildId, taskId;
  const token = (id = childUser, role = 'child', overrides = {}) => jwt.sign(
    { role, ...overrides }, jwtSecret, { subject: String(id), expiresIn: '1h' }
  );
  const start = (id = taskId, jwtToken = token(), body) => request(app)
    .patch('/api/tasks/' + id + '/start').set('Authorization', 'Bearer ' + jwtToken).send(body);
  const complete = () => request(app).patch('/api/tasks/' + taskId + '/complete')
    .set('Authorization', 'Bearer ' + token());
  const stored = () => db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  beforeEach(() => {
    db = createDatabase();
    const addUser = (email, role) => Number(db.prepare(`
      INSERT INTO users(first_name,last_name,email,password_hash,role)
      VALUES ('Test','User',?,'test-only',?)
    `).run(email, role).lastInsertRowid);
    parent = addUser('parent@example.test', 'parent');
    specialist = addUser('specialist@example.test', 'specialist');
    childUser = addUser('child@example.test', 'child');
    const addChild = name => Number(db.prepare(`
      INSERT INTO children(parent_id,first_name,last_name,date_of_birth,grade)
      VALUES (?,?,'Test','2018-01-01','3')
    `).run(parent, name).lastInsertRowid);
    childId = addChild('Own');
    otherChildId = addChild('Other');
    linkChildAccount(db, childId, childUser);
    taskId = Number(db.prepare(`
      INSERT INTO tasks(child_id,assigned_by,title,description,category,due_date)
      VALUES (?,?,'Read a story','Synthetic assignment','Academic','2026-12-19')
    `).run(childId, parent).lastInsertRowid);
    app = createApp(db, { jwtSecret });
  });
  afterEach(() => db.close());

  test('starts through a code-login session and exposes progress to authorized parent/specialist/child lists', async () => {
    db.prepare("INSERT INTO child_specialist_links(child_id,specialist_id,specialist_type) VALUES (?,?,'Educator')")
      .run(childId, specialist);
    db.prepare('UPDATE tasks SET assigned_by = ? WHERE id = ?').run(specialist, taskId);
    const before = stored();
    const generated = await request(app).post('/api/children/' + childId + '/login-code')
      .set('Authorization', 'Bearer ' + token(parent, 'parent'));
    expect(generated.status).toBe(201);
    const session = await request(app).post('/api/auth/child-login').send({ code: generated.body.code });
    expect(session.status).toBe(200);
    const response = await start(taskId, session.body.token, {
      child_id: otherChildId, status: 'Completed', completed_at: '2000-01-01', assigned_by: specialist,
    });
    expect(response.status).toBe(200);
    expect(response.body.task).toEqual({ ...before, status: 'In Progress' });
    expect(stored()).toEqual(response.body.task);
    const parentList = await request(app).get('/api/tasks?childId=' + childId)
      .set('Authorization', 'Bearer ' + token(parent, 'parent'));
    expect(parentList.body.tasks[0]).toMatchObject({ status: 'In Progress', completed_at: null });
    const specialistList = await request(app).get('/api/tasks?childId=' + childId)
      .set('Authorization', 'Bearer ' + token(specialist, 'specialist'));
    expect(specialistList.status).toBe(200);
    expect(specialistList.body.tasks[0]).toMatchObject({ status: 'In Progress', completed_at: null });
    const ownList = await request(app).get('/api/tasks/mine').set('Authorization', 'Bearer ' + token());
    expect(ownList.body.tasks[0].status).toBe('In Progress');
  });

  test('repeated start is idempotent and completion sets the first timestamp once', async () => {
    const first = await start();
    expect(first.status).toBe(200);
    const second = await start();
    expect(second.status).toBe(200);
    expect(second.body.task).toEqual(first.body.task);
    const done = await complete();
    expect(done.status).toBe(200);
    expect(done.body.task.status).toBe('Completed');
    expect(done.body.task.completed_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect((await complete()).body.task.completed_at).toBe(done.body.task.completed_at);
  });

  test('rejects Completed to In Progress without changing the original timestamp or any fields', async () => {
    db.prepare("UPDATE tasks SET status = 'Completed', completed_at = '2026-01-01 10:20:30' WHERE id = ?").run(taskId);
    const before = stored();
    const response = await start();
    expect(response.status).toBe(409);
    expect(response.body.error).toBe('Completed tasks cannot be started again.');
    expect(stored()).toEqual(before);
    expect(startTaskForChild(db, taskId, childId)).toBeNull();
    expect(stored()).toEqual(before);
  });

  test('retains direct Not Started to Completed for the mandatory mark-completed action', async () => {
    expect(stored().status).toBe('Not Started');
    expect((await complete()).status).toBe(200);
    expect(stored().status).toBe('Completed');
    expect(stored().completed_at).toBeTruthy();
  });

  test.each(['start-first', 'complete-first'])('concurrent %s requests never regress a completed task', async order => {
    const responses = await Promise.all(order === 'start-first' ? [start(), complete()] : [complete(), start()]);
    const startResponse = responses[order === 'start-first' ? 0 : 1];
    const completeResponse = responses[order === 'start-first' ? 1 : 0];
    expect([200, 409]).toContain(startResponse.status);
    expect(completeResponse.status).toBe(200);
    expect(stored()).toMatchObject({ status: 'Completed', completed_at: completeResponse.body.task.completed_at });
  });

  test('foreign and nonexistent tasks are indistinguishable and stay unchanged', async () => {
    db.prepare('UPDATE tasks SET child_id = ? WHERE id = ?').run(otherChildId, taskId);
    const before = stored();
    const foreign = await start(taskId, token(childUser, 'child', { childId: otherChildId }), { child_id: otherChildId });
    const missing = await start(999999);
    expect(foreign.status).toBe(403);
    expect(missing.status).toBe(403);
    expect(foreign.body).toEqual(missing.body);
    expect(stored()).toEqual(before);
    db.prepare("UPDATE tasks SET status = 'Completed', completed_at = '2026-01-01 10:20:30' WHERE id = ?").run(taskId);
    expect((await start()).status).toBe(403); // Never reveal another child's status as a 409.
  });

  test.each(['0', '-1', 'abc', '1.5', '9007199254740992', '1 OR 1=1'])('rejects invalid task ID %s', async id => {
    const before = stored();
    expect((await start(id)).status).toBe(400);
    expect(stored()).toEqual(before);
  });

  test('rejects missing/invalid/expired authentication and non-child roles', async () => {
    const before = stored();
    expect((await request(app).patch('/api/tasks/' + taskId + '/start')).status).toBe(401);
    const expired = jwt.sign({ role: 'child' }, jwtSecret, { subject: String(childUser), expiresIn: -1 });
    for (const bad of ['invalid-token', expired]) expect((await start(taskId, bad)).status).toBe(401);
    for (const [id, role] of [[parent, 'parent'], [specialist, 'specialist']]) {
      expect((await start(taskId, token(id, role))).status).toBe(403);
    }
    expect(stored()).toEqual(before);
  });

  test('rechecks mapping, stored role and account existence instead of trusting old JWT claims', async () => {
    const session = token();
    db.prepare('DELETE FROM child_accounts WHERE user_id = ?').run(childUser);
    expect((await start(taskId, session)).status).toBe(403);
    linkChildAccount(db, childId, childUser);
    db.prepare("UPDATE users SET role = 'parent' WHERE id = ?").run(childUser);
    expect((await start(taskId, session)).status).toBe(403);
    db.prepare('DELETE FROM child_accounts WHERE user_id = ?').run(childUser);
    db.prepare('DELETE FROM users WHERE id = ?').run(childUser);
    expect((await start(taskId, session)).status).toBe(401);
    expect(stored().status).toBe('Not Started');
  });

  test('a database failure leaves no partial transition', () => {
    const before = stored();
    db.exec("CREATE TRIGGER reject_start AFTER UPDATE ON tasks BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;");
    expect(() => startTaskForChild(db, taskId, childId)).toThrow('synthetic failure');
    expect(stored()).toEqual(before);
  });
});
