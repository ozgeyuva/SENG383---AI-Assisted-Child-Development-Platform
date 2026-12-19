const request = require('supertest');
const { statisticsFixture } = require('./helpers/statisticsFixture');

describe('KAN-176 weekly completion rate API', () => {
  let f;
  beforeEach(() => { f = statisticsFixture(); });
  afterEach(() => { jest.restoreAllMocks(); f.db.close(); });
  const get = (token, weekStart = '2026-12-14') => request(f.app)
    .get('/api/statistics/weekly?childId=' + f.childId + '&weekStart=' + weekStart)
    .set('Authorization', 'Bearer ' + (token ?? f.token()));

  test.each([[1, 3, 33], [2, 3, 67], [1, 8, 13], [0, 2, 0], [3, 3, 100]])(
    'rounds %i completed out of %i due tasks to %i percent', async (completed, total, rate) => {
      for (let i = 0; i < total; i++) f.addTask({ status: i < completed ? 'Completed' : 'In Progress' });
      const response = await get();
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ statistics: {
        childId: f.childId, weekStart: '2026-12-14', weekEnd: '2026-12-20',
        totalTasks: total, completedTasks: completed, completionRate: rate,
      } });
    }
  );
  test('returns a null rate for empty weeks, distinct from zero percent', async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.body.statistics).toMatchObject({ totalTasks: 0, completedTasks: 0, completionRate: null });
    f.addTask();
    expect((await get()).body.statistics.completionRate).toBe(0);
  });
  test('counts only due-week tasks but includes all assigners for an accessible child', async () => {
    f.addTask({ dueDate: '2026-12-14', assignedBy: f.parent, status: 'Completed', completedAt: '2027-01-01 12:00:00' });
    f.addTask({ dueDate: '2026-12-20', assignedBy: f.specialist, status: 'Completed' });
    f.addTask({ assignedBy: f.otherSpecialist, category: 'Health', status: 'Not Started' });
    f.addTask({ dueDate: '2026-12-13', status: 'Completed', completedAt: '2026-12-15 12:00:00' });
    f.addTask({ dueDate: '2026-12-21', status: 'Completed' });
    f.addTask({ childId: f.otherChildId, status: 'Completed' });
    const parent = await get();
    const specialist = await get(f.token(f.specialist, 'specialist'));
    expect(parent.body.statistics).toMatchObject({ totalTasks: 3, completedTasks: 2, completionRate: 67 });
    expect(specialist.body).toEqual(parent.body);
    expect(parent.headers['cache-control']).toBe('no-store');
  });
  test('reads persisted Start/Complete actions immediately and preserves the completion timestamp', async () => {
    f.db.prepare('INSERT INTO child_accounts(child_id,user_id) VALUES (?,?)').run(f.childId, f.childUser);
    const id = f.addTask();
    const auth = 'Bearer ' + f.token(f.childUser, 'child');
    const initial = await get();
    expect(initial.body.statistics).toMatchObject({ totalTasks: 1, completedTasks: 0, completionRate: 0 });
    expect((await request(f.app).patch('/api/tasks/' + id + '/start').set('Authorization', auth)).status).toBe(200);
    expect((await get()).body.statistics).toMatchObject({ totalTasks: 1, completedTasks: 0, completionRate: 0 });
    const complete = await request(f.app).patch('/api/tasks/' + id + '/complete').set('Authorization', auth);
    expect(complete.status).toBe(200);
    expect((await get()).body.statistics).toMatchObject({ totalTasks: 1, completedTasks: 1, completionRate: 100 });
    const repeated = await request(f.app).patch('/api/tasks/' + id + '/complete').set('Authorization', auth);
    expect(repeated.body.task.completed_at).toBe(complete.body.task.completed_at);
    expect((await get()).body.statistics.completionRate).toBe(100);
  });
  test('denies access before performing aggregation and never returns counts on denial', async () => {
    f.addTask({ status: 'Completed' });
    const prepare = jest.spyOn(f.db, 'prepare');
    const response = await get(f.token(f.otherParent));
    expect(response.status).toBe(403);
    expect(response.body.statistics).toBeUndefined();
    expect(prepare.mock.calls.some(([sql]) => /COUNT\(/.test(sql))).toBe(false);
  });
  test('handles an aggregate read failure through the existing error handler without partial data', async () => {
    const prepare = f.db.prepare.bind(f.db);
    jest.spyOn(f.db, 'prepare').mockImplementation(sql => {
      if (/COUNT\(/.test(sql)) throw new Error('Synthetic database failure');
      return prepare(sql);
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const response = await get();
    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'Internal server error' });
  });
});
