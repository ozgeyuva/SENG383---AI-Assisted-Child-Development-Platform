const request = require('supertest');
const { statisticsFixture } = require('./helpers/statisticsFixture');

describe('KAN-180 shared development-area completion metrics', () => {
  let f;
  beforeEach(() => { f = statisticsFixture(); });
  afterEach(() => f.db.close());
  const get = (query = '', token) => request(f.app)
    .get('/api/statistics/weekly?childId=' + f.childId + '&weekStart=2026-12-14' + query)
    .set('Authorization', 'Bearer ' + (token ?? f.token()));

  test.each([[1, 3, 33], [2, 3, 67], [1, 8, 13]])('rounds %i/%i within each category to %i percent', async (completed, total, rate) => {
    for (let i = 0; i < total; i++) f.addTask({ category: 'Health', status: i < completed ? 'Completed' : 'Not Started' });
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.body.statistics.categories.find(item => item.category === 'Health'))
      .toEqual({ category: 'Health', totalTasks: total, completedTasks: completed, completionRate: rate });
  });
  test('each task contributes to exactly one category and the category sums equal the weekly totals', async () => {
    f.addTask({ category: 'Academic', assignedBy: f.specialist, status: 'Completed' });
    f.addTask({ category: 'Academic', status: 'In Progress' });
    f.addTask({ category: 'Health', status: 'Completed' });
    f.addTask({ category: 'Extracurricular', status: 'Not Started' });
    const { statistics } = (await get()).body;
    expect(statistics.categories).toEqual([
      { category: 'Academic', totalTasks: 2, completedTasks: 1, completionRate: 50 },
      { category: 'Extracurricular', totalTasks: 1, completedTasks: 0, completionRate: 0 },
      { category: 'Health', totalTasks: 1, completedTasks: 1, completionRate: 100 },
    ]);
    expect(statistics.categories.reduce((sum, item) => sum + item.totalTasks, 0)).toBe(statistics.totalTasks);
    expect(statistics.categories.reduce((sum, item) => sum + item.completedTasks, 0)).toBe(statistics.completedTasks);
  });
  test('rejects invalid selection and stale stored roles without exposing category metrics', async () => {
    expect((await get('&weekStart=2026-12-21')).status).toBe(400);
    f.db.prepare("UPDATE users SET role = 'child' WHERE id = ?").run(f.specialist);
    const response = await get('', f.token(f.specialist, 'specialist'));
    expect(response.status).toBe(403);
    expect(response.body.statistics).toBeUndefined();
  });
});
