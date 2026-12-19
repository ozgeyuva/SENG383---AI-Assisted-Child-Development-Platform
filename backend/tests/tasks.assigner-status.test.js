const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');
const { linkChildAccount } = require('../src/db/childAccounts');

describe('KAN-125 current task status for authorized assigners', () => {
  const jwtSecret = 'synthetic-assigner-status-secret';
  let db, app, parent, otherParent, specialist, otherSpecialist, childUser, childId;
  const tokenFor = (id, role) => jwt.sign({ role }, jwtSecret, {
    subject: String(id), expiresIn: '1h', algorithm: 'HS256',
  });
  const read = (token, id = childId, etag) => {
    const call = request(app).get('/api/tasks?childId=' + id)
      .set('Authorization', 'Bearer ' + token);
    return etag ? call.set('If-None-Match', etag) : call;
  };
  const assign = async (token, title) => {
    const response = await request(app).post('/api/tasks')
      .set('Authorization', 'Bearer ' + token).send({
        child_id: childId, title, description: 'Synthetic task details.',
        category: 'Academic', due_date: '2026-12-19',
      });
    expect(response.status).toBe(201);
    return response.body.task;
  };
  beforeEach(() => {
    db = createDatabase();
    const user = (email, role) => Number(db.prepare(`
      INSERT INTO users(first_name,last_name,email,password_hash,role)
      VALUES ('Test','User',?,'test-only',?)
    `).run(email, role).lastInsertRowid);
    parent = user('parent@example.test', 'parent');
    otherParent = user('other-parent@example.test', 'parent');
    specialist = user('specialist@example.test', 'specialist');
    otherSpecialist = user('other-specialist@example.test', 'specialist');
    childUser = user('child@example.test', 'child');
    childId = Number(db.prepare(`
      INSERT INTO children(parent_id,first_name,last_name,date_of_birth,grade)
      VALUES (?,'Deniz','Test','2018-01-01','3')
    `).run(parent).lastInsertRowid);
    linkChildAccount(db, childId, childUser);
    const link = db.prepare("INSERT INTO child_specialist_links(child_id,specialist_id,specialist_type) VALUES (?,?,'Educator')");
    link.run(childId, specialist);
    link.run(childId, otherSpecialist);
    app = createApp(db, { jwtSecret });
  });
  afterEach(() => db.close());

  test.each(['parent', 'specialist'])('returns the new completion status/time after a %s assignment without requiring a new login', async assignerRole => {
    const parentToken = tokenFor(parent, 'parent');
    const specialistToken = tokenFor(specialist, 'specialist');
    const otherToken = tokenFor(otherSpecialist, 'specialist');
    const assignerToken = assignerRole === 'parent' ? parentToken : specialistToken;
    const assigned = await assign(assignerToken, 'Task to complete');
    const other = await assign(otherToken, 'Another specialist task');
    const before = await read(assignerToken);
    expect(before.status).toBe(200);
    expect(before.headers['cache-control']).toBe('no-store');
    expect(before.body.tasks.find(task => task.id === assigned.id))
      .toMatchObject({ status: 'Not Started', completed_at: null });

    const complete = await request(app).patch('/api/tasks/' + assigned.id + '/complete')
      .set('Authorization', 'Bearer ' + tokenFor(childUser, 'child'));
    expect(complete.status).toBe(200);
    const timestamp = complete.body.task.completed_at;
    expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    // Reuse the same assigner session and the old list validator after the child writes.
    const refreshed = await read(assignerToken, childId, before.headers.etag);
    expect(refreshed.status).toBe(200);
    expect(refreshed.headers['cache-control']).toBe('no-store');
    expect(refreshed.body.tasks.find(task => task.id === assigned.id))
      .toMatchObject({ status: 'Completed', completed_at: timestamp });
    const parentView = await read(parentToken);
    expect(parentView.body.tasks.map(task => task.id)).toEqual([assigned.id, other.id]);
    expect(parentView.body.tasks[0].completed_at).toBe(timestamp);
    const otherView = await read(otherToken);
    expect(otherView.body.tasks.map(task => task.id)).toEqual([other.id]);
    expect(otherView.body.tasks[0]).toMatchObject({ status: 'Not Started', completed_at: null });
    const specialistView = await read(specialistToken);
    expect(specialistView.body.tasks.map(task => task.id))
      .toEqual(assignerRole === 'specialist' ? [assigned.id] : []);
  });

  test('rechecks access on the same session after unlink and does not disclose completion metadata', async () => {
    const parentToken = tokenFor(parent, 'parent');
    const specialistToken = tokenFor(specialist, 'specialist');
    const assigned = await assign(specialistToken, 'Linked specialist assignment');
    const before = await read(specialistToken);
    expect(before.status).toBe(200);
    expect((await request(app).patch('/api/tasks/' + assigned.id + '/complete')
      .set('Authorization', 'Bearer ' + tokenFor(childUser, 'child'))).status).toBe(200);
    const removed = await request(app).delete('/api/children/' + childId + '/specialists/' + specialist)
      .set('Authorization', 'Bearer ' + parentToken).send({ confirmed: true });
    expect(removed.status).toBe(204);
    const revoked = await read(specialistToken, childId, before.headers.etag);
    expect(revoked.status).toBe(403);
    expect(revoked.headers['cache-control']).toBe('no-store');
    expect(revoked.body).toEqual({ error: 'Child profile is not accessible' });
    const foreignParent = await read(tokenFor(otherParent, 'parent'));
    expect(foreignParent.status).toBe(403);
    expect(foreignParent.body.tasks).toBeUndefined();
    const owner = await read(parentToken);
    expect(owner.status).toBe(200);
    expect(owner.body.tasks[0]).toMatchObject({ id: assigned.id, status: 'Completed' });
    expect(owner.body.tasks[0].completed_at).toBeTruthy();
  });

  test('rechecks the stored role and rejects a deleted account even with a previously valid session', async () => {
    const token = tokenFor(specialist, 'specialist');
    await assign(token, 'Private task');
    expect((await read(token)).status).toBe(200);
    db.prepare("UPDATE users SET role = 'child' WHERE id = ?").run(specialist);
    expect((await read(token)).status).toBe(403);
    const deletedToken = tokenFor(otherParent, 'parent');
    db.prepare('DELETE FROM users WHERE id = ?').run(otherParent);
    expect((await read(deletedToken)).status).toBe(401);
  });
});
