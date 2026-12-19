const { statisticsFixture } = require('./helpers/statisticsFixture');
const { getWeeklyTaskCounts } = require('../src/db/statistics');

describe('KAN-177 due-week aggregation over existing tasks', () => {
  let f;
  beforeEach(() => { f = statisticsFixture(); });
  afterEach(() => f.db.close());
  const counts = (start = '2026-12-14', end = '2026-12-20') =>
    getWeeklyTaskCounts(f.db, f.childId, start, end);

  test('includes Monday and Sunday, excludes adjacent weeks and other children', () => {
    f.addTask({ dueDate: '2026-12-13', status: 'Completed' });
    f.addTask({ dueDate: '2026-12-14', status: 'Completed' });
    f.addTask({ dueDate: '2026-12-20', status: 'In Progress' });
    f.addTask({ dueDate: '2026-12-21', status: 'Completed' });
    f.addTask({ childId: f.otherChildId, status: 'Completed' });
    expect(counts()).toEqual({ totalTasks: 2, completedTasks: 1 });
  });
  test('counts all categories and assigners, using due date and saved status rather than timestamps', () => {
    f.addTask({ assignedBy: f.specialist, status: 'Completed', completedAt: '2027-01-01 12:00:00', createdAt: '2026-01-01 09:00:00' });
    f.addTask({ assignedBy: f.otherSpecialist, status: 'Completed', category: 'Health' });
    f.addTask({ status: 'In Progress', category: 'Extracurricular' });
    f.addTask({ status: 'Not Started' });
    // Completion during this week does not move a task due last week into this week.
    f.addTask({ dueDate: '2026-12-13', status: 'Completed', completedAt: '2026-12-15 12:00:00' });
    expect(counts()).toEqual({ totalTasks: 4, completedTasks: 2 });
  });
  test('uses existing saved task changes without storing derived statistics', () => {
    const id = f.addTask();
    expect(counts()).toEqual({ totalTasks: 1, completedTasks: 0 });
    f.db.prepare("UPDATE tasks SET status = 'Completed', completed_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
    expect(counts()).toEqual({ totalTasks: 1, completedTasks: 1 });
    f.db.prepare("UPDATE tasks SET due_date = '2026-12-21' WHERE id = ?").run(id);
    expect(counts()).toEqual({ totalTasks: 0, completedTasks: 0 });
  });
  test('returns numeric zero counts for no tasks and binds child/date values as parameters', () => {
    expect(counts()).toEqual({ totalTasks: 0, completedTasks: 0 });
    f.addTask({ status: 'Completed' });
    expect(getWeeklyTaskCounts(f.db, '1 OR 1=1', '2026-12-14', '2026-12-20')).toEqual({ totalTasks: 0, completedTasks: 0 });
    expect(getWeeklyTaskCounts(f.db, f.childId, "2026-12-14' OR 1=1 --", '2026-12-20')).toEqual({ totalTasks: 0, completedTasks: 0 });
  });
  test('supports a due-week spanning a year boundary', () => {
    f.addTask({ dueDate: '2025-12-29', status: 'Completed' });
    f.addTask({ dueDate: '2026-01-04' });
    f.addTask({ dueDate: '2026-01-05', status: 'Completed' });
    expect(counts('2025-12-29', '2026-01-04')).toEqual({ totalTasks: 2, completedTasks: 1 });
  });
});
