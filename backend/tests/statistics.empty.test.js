const request = require('supertest');
const { statisticsFixture } = require('./helpers/statisticsFixture');

describe('KAN-182 explicit empty week/category metrics', () => {
  let f;
  beforeEach(() => { f = statisticsFixture(); });
  afterEach(() => f.db.close());
  const get = token => request(f.app).get('/api/statistics/weekly?childId=' + f.childId + '&weekStart=2026-12-14')
    .set('Authorization', 'Bearer ' + (token ?? f.token()));
  const category = (statistics, name) => statistics.categories.find(item => item.category === name);

  test('returns zero counts and explicit null rates for every category of an empty week', async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.body.statistics).toMatchObject({ totalTasks: 0, completedTasks: 0, completionRate: null });
    const names = f.db.prepare('SELECT name FROM task_categories ORDER BY name').all().map(row => row.name);
    expect(response.body.statistics.categories).toEqual(names.map(category => ({ category, totalTasks: 0, completedTasks: 0, completionRate: null })));
  });
  test('distinguishes zero percent, an empty category and a partially completed category', async () => {
    f.addTask({ category: 'Academic', status: 'Completed' });
    f.addTask({ category: 'Academic' });
    f.addTask({ category: 'Health', status: 'In Progress' });
    const { statistics } = (await get()).body;
    expect(statistics).toMatchObject({ totalTasks: 3, completedTasks: 1, completionRate: 33 });
    expect(category(statistics, 'Academic')).toEqual({ category: 'Academic', totalTasks: 2, completedTasks: 1, completionRate: 50 });
    expect(category(statistics, 'Health')).toEqual({ category: 'Health', totalTasks: 1, completedTasks: 0, completionRate: 0 });
    expect(category(statistics, 'Extracurricular')).toEqual({ category: 'Extracurricular', totalTasks: 0, completedTasks: 0, completionRate: null });
  });
  test('uses the shared category list without hardcoding labels', async () => {
    f.db.prepare('INSERT INTO task_categories(name) VALUES (?)').run('Social-Emotional');
    const { statistics } = (await get()).body;
    expect(category(statistics, 'Social-Emotional')).toEqual({ category: 'Social-Emotional', totalTasks: 0, completedTasks: 0, completionRate: null });
    f.addTask({ category: 'Social-Emotional', status: 'Completed' });
    expect(category((await get()).body.statistics, 'Social-Emotional').completionRate).toBe(100);
  });
  test('excludes adjacent weeks and foreign children but includes all assigners of an accessible child', async () => {
    f.addTask({ category: 'Health', dueDate: '2026-12-13', status: 'Completed' });
    f.addTask({ category: 'Health', dueDate: '2026-12-21', status: 'Completed' });
    f.addTask({ category: 'Health', childId: f.otherChildId, status: 'Completed' });
    f.addTask({ category: 'Academic', dueDate: '2026-12-14', assignedBy: f.specialist, status: 'Completed' });
    f.addTask({ category: 'Academic', dueDate: '2026-12-20', assignedBy: f.otherSpecialist });
    const parent = await get();
    const specialist = await get(f.token(f.specialist, 'specialist'));
    expect(specialist.body).toEqual(parent.body);
    expect(category(parent.body.statistics, 'Health').completionRate).toBeNull();
    expect(category(parent.body.statistics, 'Academic').completionRate).toBe(50);
  });
  test('denial is not represented as an empty authorized dataset', async () => {
    const unlinked = await get(f.token(f.otherSpecialist, 'specialist'));
    expect(unlinked.status).toBe(403);
    expect(unlinked.body.statistics).toBeUndefined();
    f.db.prepare('DELETE FROM child_specialist_links WHERE specialist_id = ?').run(f.specialist);
    expect((await get(f.token(f.specialist, 'specialist'))).status).toBe(403);
    expect((await get(f.token(f.childUser, 'child'))).status).toBe(403);
  });
});
