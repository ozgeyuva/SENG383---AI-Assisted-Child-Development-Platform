const request = require('supertest');
const { statisticsFixture } = require('./helpers/statisticsFixture');

describe('KAN-188 selected week plus four preceding weeks', () => {
  let f;
  beforeEach(() => { f = statisticsFixture(); });
  afterEach(() => f.db.close());
  const get = (start = '2026-12-14', token) => request(f.app).get('/api/statistics/weekly?childId=' + f.childId + '&weekStart=' + start)
    .set('Authorization', 'Bearer ' + (token ?? f.token()));
  test('returns five chronological, independent weekly rates, including zero and empty weeks', async () => {
    f.addTask({ dueDate: '2026-11-16', status: 'Completed' });
    f.addTask({ dueDate: '2026-11-22' });
    f.addTask({ dueDate: '2026-11-23', status: 'In Progress' });
    for (let i = 0; i < 8; i++) f.addTask({ dueDate: '2026-12-07', status: i === 0 ? 'Completed' : 'Not Started' });
    f.addTask({ dueDate: '2026-12-14', status: 'Completed' });
    const { statistics } = (await get()).body;
    expect(statistics.trend).toEqual([
      { weekStart: '2026-11-16', weekEnd: '2026-11-22', totalTasks: 2, completedTasks: 1, completionRate: 50 },
      { weekStart: '2026-11-23', weekEnd: '2026-11-29', totalTasks: 1, completedTasks: 0, completionRate: 0 },
      { weekStart: '2026-11-30', weekEnd: '2026-12-06', totalTasks: 0, completedTasks: 0, completionRate: null },
      { weekStart: '2026-12-07', weekEnd: '2026-12-13', totalTasks: 8, completedTasks: 1, completionRate: 13 },
      { weekStart: '2026-12-14', weekEnd: '2026-12-20', totalTasks: 1, completedTasks: 1, completionRate: 100 },
    ]);
    expect(statistics.trend[4].completionRate).toBe(statistics.completionRate);
  });
  test('honors both outer boundaries, all assigners and child isolation using due dates', async () => {
    f.addTask({ dueDate: '2026-11-15', status: 'Completed' });
    f.addTask({ dueDate: '2026-12-21', status: 'Completed' });
    f.addTask({ childId: f.otherChildId, status: 'Completed' });
    f.addTask({ dueDate: '2026-11-16', assignedBy: f.specialist, status: 'Completed', completedAt: '2027-01-01 12:00:00' });
    f.addTask({ dueDate: '2026-12-20', assignedBy: f.otherSpecialist, status: 'In Progress' });
    const parent = await get();
    expect(parent.body.statistics.trend.map(week => week.totalTasks)).toEqual([1, 0, 0, 0, 1]);
    expect((await get('2026-12-14', f.token(f.specialist, 'specialist'))).body).toEqual(parent.body);
  });
  test('keeps historical weeks aligned across the year boundary', async () => {
    const { statistics } = (await get('2026-01-05')).body;
    expect(statistics.trend.map(week => week.weekStart)).toEqual(['2025-12-08', '2025-12-15', '2025-12-22', '2025-12-29', '2026-01-05']);
    expect(statistics.trend.every(week => week.totalTasks === 0 && week.completionRate === null)).toBe(true);
  });
  test('preserves the earliest supported selected week without inventing history before year 0001', async () => {
    const response = await get('0001-01-01');
    expect(response.status).toBe(200);
    expect(response.body.statistics.trend.slice(0, 4)).toEqual(Array(4).fill({ weekStart: null, weekEnd: null, totalTasks: null, completedTasks: null, completionRate: null }));
    expect(response.body.statistics.trend[4]).toMatchObject({ weekStart: '0001-01-01', weekEnd: '0001-01-07', totalTasks: 0 });
  });
  test('rejects invalid weeks and revoked specialist access without returning history', async () => {
    expect((await get('2026-12-15')).status).toBe(400);
    f.db.prepare('DELETE FROM child_specialist_links WHERE specialist_id = ?').run(f.specialist);
    const response = await get('2026-12-14', f.token(f.specialist, 'specialist'));
    expect(response.status).toBe(403);
    expect(response.body.statistics).toBeUndefined();
  });
});
