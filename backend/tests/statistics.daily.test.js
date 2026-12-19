const request = require('supertest');
const { statisticsFixture } = require('./helpers/statisticsFixture');

describe('KAN-186 daily completion for tasks due in the selected week', () => {
  let f;
  beforeEach(() => { f = statisticsFixture(); });
  afterEach(() => f.db.close());
  const get = (start = '2026-12-14', token) => request(f.app)
    .get('/api/statistics/weekly?childId=' + f.childId + '&weekStart=' + start)
    .set('Authorization', 'Bearer ' + (token ?? f.token()));

  test('returns exactly seven ordered days including empty dates, zero percent and full completion', async () => {
    f.addTask({ dueDate: '2026-12-14', status: 'Completed' });
    f.addTask({ dueDate: '2026-12-14' });
    f.addTask({ dueDate: '2026-12-16', status: 'In Progress' });
    f.addTask({ dueDate: '2026-12-20', status: 'Completed' });
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.body.statistics.daily).toEqual([
      { date: '2026-12-14', totalTasks: 2, completedTasks: 1, completionRate: 50 },
      { date: '2026-12-15', totalTasks: 0, completedTasks: 0, completionRate: null },
      { date: '2026-12-16', totalTasks: 1, completedTasks: 0, completionRate: 0 },
      { date: '2026-12-17', totalTasks: 0, completedTasks: 0, completionRate: null },
      { date: '2026-12-18', totalTasks: 0, completedTasks: 0, completionRate: null },
      { date: '2026-12-19', totalTasks: 0, completedTasks: 0, completionRate: null },
      { date: '2026-12-20', totalTasks: 1, completedTasks: 1, completionRate: 100 },
    ]);
  });
  test('empty weeks return seven zero-count/null-rate days instead of missing dates', async () => {
    const { statistics } = (await get()).body;
    expect(statistics.daily).toHaveLength(7);
    expect(statistics.daily.every(day => day.totalTasks === 0 && day.completedTasks === 0 && day.completionRate === null)).toBe(true);
  });
  test('uses due date regardless of timestamp, with all assigners and no foreign-child/adjacent-week data', async () => {
    f.addTask({ dueDate: '2026-12-14', status: 'Completed', completedAt: '2027-01-01 10:00:00', assignedBy: f.specialist });
    f.addTask({ dueDate: '2026-12-20', assignedBy: f.otherSpecialist });
    f.addTask({ dueDate: '2026-12-13', status: 'Completed', completedAt: '2026-12-16 10:00:00' });
    f.addTask({ dueDate: '2026-12-21', status: 'Completed' });
    f.addTask({ childId: f.otherChildId, status: 'Completed' });
    const parent = await get();
    const { statistics } = parent.body;
    expect(statistics.daily[0].completionRate).toBe(100);
    expect(statistics.daily[6].completionRate).toBe(0);
    expect(statistics.daily.reduce((sum, day) => sum + day.totalTasks, 0)).toBe(statistics.totalTasks);
    expect(statistics.daily.reduce((sum, day) => sum + day.completedTasks, 0)).toBe(statistics.completedTasks);
    expect((await get('2026-12-14', f.token(f.specialist, 'specialist'))).body).toEqual(parent.body);
  });
  test('rounds the daily rate independently of the weekly rate', async () => {
    for (let i = 0; i < 8; i++) f.addTask({ status: i === 0 ? 'Completed' : 'Not Started' });
    f.addTask({ dueDate: '2026-12-20', status: 'Completed' });
    const { statistics } = (await get()).body;
    expect(statistics.daily[0].completionRate).toBe(13);
    expect(statistics.daily[6].completionRate).toBe(100);
    expect(statistics.completionRate).toBe(22);
  });
  test.each([
    ['2025-12-29', '2026-01-04'], ['2024-02-26', '2024-03-03'], ['2026-03-23', '2026-03-29'],
  ])('keeps seven date-only days across year/leap/DST boundaries: %s', async (start, end) => {
    const { statistics } = (await get(start)).body;
    expect(statistics.daily).toHaveLength(7);
    expect(new Set(statistics.daily.map(day => day.date)).size).toBe(7);
    expect(statistics.daily[0].date).toBe(start);
    expect(statistics.daily[6].date).toBe(end);
  });
  test('revoked/invalid selections return no daily statistics', async () => {
    expect((await get('2026-12-15')).status).toBe(400);
    f.db.prepare('DELETE FROM child_specialist_links WHERE specialist_id = ?').run(f.specialist);
    const denied = await get('2026-12-14', f.token(f.specialist, 'specialist'));
    expect(denied.status).toBe(403);
    expect(denied.body.statistics).toBeUndefined();
    expect((await get('2026-12-14', f.token(f.childUser, 'child'))).status).toBe(403);
  });
});
