const request = require('supertest');
const { statisticsFixture } = require('./helpers/statisticsFixture');

describe('KAN-192 calendar-month statistics', () => {
  let f;
  beforeEach(() => { f = statisticsFixture(); });
  afterEach(() => f.db.close());
  const get = (month = '2024-02', token) => request(f.app).get('/api/statistics/monthly?childId=' + f.childId + '&month=' + month)
    .set('Authorization', 'Bearer ' + (token ?? f.token()));
  test('includes leap-month endpoints and all assigners; excludes adjacent dates/other children', async () => {
    f.addTask({ dueDate: '2024-02-01', status: 'Completed', completedAt: '2026-12-01 12:00:00' });
    f.addTask({ dueDate: '2024-02-29', assignedBy: f.specialist, category: 'Health', status: 'In Progress' });
    f.addTask({ dueDate: '2024-02-15', assignedBy: f.otherSpecialist });
    f.addTask({ dueDate: '2024-01-31', status: 'Completed' });
    f.addTask({ dueDate: '2024-03-01', status: 'Completed' });
    f.addTask({ dueDate: '2024-02-01', childId: f.otherChildId, status: 'Completed' });
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const { statistics } = response.body;
    expect(statistics).toMatchObject({ monthStart: '2024-02-01', monthEnd: '2024-02-29', totalTasks: 3, completedTasks: 1, completionRate: 33 });
    expect(statistics.weekStart).toBeUndefined();
    expect(statistics.daily).toHaveLength(29);
    expect(statistics.daily[0].completionRate).toBe(100);
    expect(statistics.daily[28].completionRate).toBe(0);
    expect(statistics.daily[1].completionRate).toBeNull();
    expect(statistics.daily.reduce((sum, day) => sum + day.totalTasks, 0)).toBe(3);
    expect(statistics.categories.find(item => item.category === 'Extracurricular').completionRate).toBeNull();
    expect(statistics.statuses.map(item => item.count)).toEqual([1, 1, 1]);
    expect((await get('2024-02', f.token(f.specialist, 'specialist'))).body).toEqual(response.body);
  });
  test.each([['2023-02', 28], ['2024-02', 29], ['2026-04', 30], ['2026-12', 31], ['0001-01', 31], ['9999-12', 31]])('returns every actual calendar day for %s', async (month, days) => {
    const response = await get(month);
    expect(response.status).toBe(200);
    expect(response.body.statistics.daily).toHaveLength(days);
    expect(response.body.statistics.completionRate).toBeNull();
  });
  test('uses calendar-month history and previous-month differences, not four-week totals', async () => {
    f.addTask({ dueDate: '2024-01-01', status: 'Completed' });
    f.addTask({ dueDate: '2024-01-31', status: 'Completed' });
    f.addTask({ dueDate: '2024-02-29', status: 'Completed' });
    const { statistics } = (await get()).body;
    expect(statistics.trend.map(item => item.monthStart)).toEqual(['2023-10-01', '2023-11-01', '2023-12-01', '2024-01-01', '2024-02-01']);
    expect(statistics.trend.map(item => item.totalTasks)).toEqual([0, 0, 0, 2, 1]);
    expect(statistics.comparison).toMatchObject({ monthStart: '2024-01-01', monthEnd: '2024-01-31' });
    expect(statistics.comparison.statuses.find(item => item.status === 'Completed').change).toBe(-1);
  });
  test.each(['', '2024-00', '2024-13', '2024-2', '0000-01', '2024-02-01', '2024-02&month=2024-03'])('rejects malformed month: %s', async month => {
    const response = await get(month);
    expect(response.status).toBe(400);
    expect(response.body.field).toBe('month');
  });
  test('requires a valid stored adult role and current child access', async () => {
    expect((await request(f.app).get('/api/statistics/monthly?childId=' + f.childId + '&month=2024-02')).status).toBe(401);
    expect((await get('2024-02', 'invalid')).status).toBe(401);
    for (const token of [f.token(f.childUser, 'child'), f.token(f.otherParent), f.token(f.otherSpecialist, 'specialist')]) {
      const response = await get('2024-02', token);
      expect(response.status).toBe(403);
      expect(response.body.statistics).toBeUndefined();
    }
    f.db.prepare('DELETE FROM child_specialist_links WHERE specialist_id = ?').run(f.specialist);
    expect((await get('2024-02', f.token(f.specialist, 'specialist'))).status).toBe(403);
    expect((await request(f.app).get('/api/statistics/monthly?childId=0&month=2024-02').set('Authorization', 'Bearer ' + f.token())).status).toBe(400);
  });
});
