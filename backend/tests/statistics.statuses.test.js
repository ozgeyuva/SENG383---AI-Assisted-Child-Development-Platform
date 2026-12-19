const request = require('supertest');
const { statisticsFixture } = require('./helpers/statisticsFixture');

describe('KAN-184 weekly task status distributions', () => {
  let f;
  beforeEach(() => { f = statisticsFixture(); });
  afterEach(() => f.db.close());
  const get = token => request(f.app).get('/api/statistics/weekly?childId=' + f.childId + '&weekStart=2026-12-14')
    .set('Authorization', 'Bearer ' + (token ?? f.token()));
  test('includes all three statuses with zero counts/null percentages for an empty week', async () => {
    expect((await get()).body.statistics.statuses).toEqual([
      { status: 'Not Started', count: 0, percentage: null },
      { status: 'In Progress', count: 0, percentage: null },
      { status: 'Completed', count: 0, percentage: null },
    ]);
  });
  test('rounds percentages independently and returns exact counts even when percentages sum to 99', async () => {
    for (const status of ['Not Started', 'In Progress', 'Completed']) f.addTask({ status });
    const { statistics } = (await get()).body;
    expect(statistics.statuses).toEqual([
      { status: 'Not Started', count: 1, percentage: 33 },
      { status: 'In Progress', count: 1, percentage: 33 },
      { status: 'Completed', count: 1, percentage: 33 },
    ]);
    expect(statistics.statuses.reduce((sum, item) => sum + item.count, 0)).toBe(statistics.totalTasks);
  });
  test('returns numeric zero percentages for missing statuses in a non-empty week', async () => {
    f.addTask({ status: 'Completed' });
    expect((await get()).body.statistics.statuses).toEqual([
      { status: 'Not Started', count: 0, percentage: 0 },
      { status: 'In Progress', count: 0, percentage: 0 },
      { status: 'Completed', count: 1, percentage: 100 },
    ]);
  });
  test('includes all assigners and inclusive week boundaries, excluding other children and adjacent weeks', async () => {
    f.addTask({ dueDate: '2026-12-14', status: 'Completed', completedAt: '2027-01-01 12:00:00' });
    f.addTask({ dueDate: '2026-12-20', status: 'In Progress', assignedBy: f.specialist });
    f.addTask({ status: 'Not Started', assignedBy: f.otherSpecialist });
    f.addTask({ childId: f.otherChildId, status: 'Completed' });
    f.addTask({ dueDate: '2026-12-13', status: 'Completed' });
    f.addTask({ dueDate: '2026-12-21', status: 'Completed' });
    const parent = await get();
    expect(parent.body.statistics.totalTasks).toBe(3);
    expect(parent.body.statistics.statuses.map(item => item.count)).toEqual([1, 1, 1]);
    expect((await get(f.token(f.specialist, 'specialist'))).body).toEqual(parent.body);
  });
  test('reflects persisted child transitions without changing totals or completion timestamps', async () => {
    f.db.prepare('INSERT INTO child_accounts(child_id,user_id) VALUES (?,?)').run(f.childId, f.childUser);
    const id = f.addTask();
    const auth = 'Bearer ' + f.token(f.childUser, 'child');
    expect((await get()).body.statistics.statuses.map(item => item.count)).toEqual([1, 0, 0]);
    expect((await request(f.app).patch('/api/tasks/' + id + '/start').set('Authorization', auth)).status).toBe(200);
    expect((await get()).body.statistics.statuses.map(item => item.count)).toEqual([0, 1, 0]);
    const completed = await request(f.app).patch('/api/tasks/' + id + '/complete').set('Authorization', auth);
    expect(completed.status).toBe(200);
    const { statistics } = (await get()).body;
    expect(statistics.statuses.map(item => item.count)).toEqual([0, 0, 1]);
    expect(statistics.totalTasks).toBe(1);
    expect(statistics.completedTasks).toBe(1);
    expect(f.db.prepare('SELECT completed_at FROM tasks WHERE id = ?').get(id).completed_at).toBe(completed.body.task.completed_at);
  });
  test('revoked specialists and child roles receive no status distribution', async () => {
    const token = f.token(f.specialist, 'specialist');
    f.db.prepare('DELETE FROM child_specialist_links WHERE specialist_id = ?').run(f.specialist);
    const denied = await get(token);
    expect(denied.status).toBe(403);
    expect(denied.body.statistics).toBeUndefined();
    expect((await get(f.token(f.childUser, 'child'))).status).toBe(403);
  });
});
