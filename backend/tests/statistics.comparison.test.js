const request = require('supertest');
const { statisticsFixture } = require('./helpers/statisticsFixture');

describe('KAN-190 current minus previous due-week status counts', () => {
  let f;
  beforeEach(() => { f = statisticsFixture(); });
  afterEach(() => f.db.close());
  const get = (start = '2026-12-14', token) => request(f.app).get('/api/statistics/weekly?childId=' + f.childId + '&weekStart=' + start)
    .set('Authorization', 'Bearer ' + (token ?? f.token()));
  test('returns exact signed differences, with zero retained as a valid count change', async () => {
    for (let i = 0; i < 3; i++) f.addTask({ dueDate: '2026-12-07', status: 'In Progress' });
    for (let i = 0; i < 2; i++) f.addTask({ dueDate: '2026-12-13', status: 'Completed' });
    for (let i = 0; i < 5; i++) f.addTask({ status: 'Completed' });
    f.addTask({ status: 'In Progress' });
    const parent = await get();
    expect(parent.body.statistics.comparison).toEqual({ weekStart: '2026-12-07', weekEnd: '2026-12-13', statuses: [
      { status: 'Not Started', currentCount: 0, previousCount: 0, change: 0 },
      { status: 'In Progress', currentCount: 1, previousCount: 3, change: -2 },
      { status: 'Completed', currentCount: 5, previousCount: 2, change: 3 },
    ] });
    expect((await get('2026-12-14', f.token(f.specialist, 'specialist'))).body).toEqual(parent.body);
  });
  test('empty weeks have known zero counts, and an empty current week can have negative changes', async () => {
    expect((await get()).body.statistics.comparison.statuses.map(item => item.change)).toEqual([0, 0, 0]);
    f.addTask({ dueDate: '2026-12-07', status: 'Completed' });
    expect((await get()).body.statistics.comparison.statuses.find(item => item.status === 'Completed').change).toBe(-1);
    f.addTask({ status: 'In Progress' });
    expect((await get()).body.statistics.comparison.statuses.find(item => item.status === 'In Progress').change).toBe(1);
  });
  test('uses due weeks across year boundaries, excluding other children and weeks outside the pair', async () => {
    f.addTask({ dueDate: '2025-12-29', status: 'Completed', assignedBy: f.specialist });
    f.addTask({ dueDate: '2026-01-04', status: 'Completed', assignedBy: f.otherSpecialist });
    f.addTask({ dueDate: '2026-01-05', status: 'Completed', completedAt: '2026-12-01 12:00:00' });
    f.addTask({ dueDate: '2025-12-28', status: 'Completed' });
    f.addTask({ dueDate: '2026-01-12', status: 'Completed' });
    f.addTask({ dueDate: '2026-01-05', childId: f.otherChildId, status: 'Completed' });
    const { statistics } = (await get('2026-01-05')).body;
    expect(statistics.comparison).toMatchObject({ weekStart: '2025-12-29', weekEnd: '2026-01-04' });
    expect(statistics.comparison.statuses.find(item => item.status === 'Completed')).toEqual({ status: 'Completed', currentCount: 1, previousCount: 2, change: -1 });
    expect(statistics.comparison.statuses.reduce((sum, item) => sum + item.previousCount, 0)).toBe(statistics.trend[3].totalTasks);
  });
  test('unavailable previous calendar history is null, not a fabricated zero baseline', async () => {
    f.addTask({ dueDate: '0001-01-01', status: 'Completed' });
    const { comparison } = (await get('0001-01-01')).body.statistics;
    expect(comparison.weekStart).toBeNull();
    expect(comparison.statuses.every(item => item.previousCount === null && item.change === null)).toBe(true);
    expect(comparison.statuses.find(item => item.status === 'Completed').currentCount).toBe(1);
  });
  test('denies foreign parents, child roles and revoked specialists without returning comparisons', async () => {
    expect((await get('2026-12-15')).status).toBe(400);
    for (const token of [f.token(f.otherParent), f.token(f.childUser, 'child')]) {
      const response = await get('2026-12-14', token);
      expect(response.status).toBe(403);
      expect(response.body.statistics).toBeUndefined();
    }
    f.db.prepare('DELETE FROM child_specialist_links WHERE specialist_id = ?').run(f.specialist);
    expect((await get('2026-12-14', f.token(f.specialist, 'specialist'))).status).toBe(403);
  });
});
