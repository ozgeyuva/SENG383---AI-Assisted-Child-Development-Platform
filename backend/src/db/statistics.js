// Internal read helper: callers authorize the child and validate the date range.
function getWeeklyTaskCounts(db, childId, weekStart, weekEnd) {
  return db.prepare(`
    SELECT COUNT(*) AS totalTasks,
           COUNT(CASE WHEN status = 'Completed' THEN 1 END) AS completedTasks
    FROM tasks
    WHERE child_id = ? AND due_date >= ? AND due_date <= ?
  `).get(childId, weekStart, weekEnd);
}

// Keep categories with zero due tasks: filtering the joined rows in WHERE would lose them.
function getWeeklyCategoryCounts(db, childId, weekStart, weekEnd) {
  return db.prepare(`
    SELECT c.name AS category, COUNT(t.id) AS totalTasks,
           COUNT(CASE WHEN t.status = 'Completed' THEN 1 END) AS completedTasks
    FROM task_categories c LEFT JOIN tasks t
      ON t.category = c.name AND t.child_id = ? AND t.due_date >= ? AND t.due_date <= ?
    GROUP BY c.name ORDER BY c.name
  `).all(childId, weekStart, weekEnd);
}

function getWeeklyStatusCounts(db, childId, weekStart, weekEnd) {
  return db.prepare(`
    SELECT status, COUNT(*) AS count FROM tasks
    WHERE child_id = ? AND due_date >= ? AND due_date <= ?
    GROUP BY status
  `).all(childId, weekStart, weekEnd);
}

function getDailyTaskCounts(db, childId, weekStart, weekEnd) {
  return db.prepare(`
    SELECT due_date AS date, COUNT(*) AS totalTasks,
           COUNT(CASE WHEN status = 'Completed' THEN 1 END) AS completedTasks
    FROM tasks WHERE child_id = ? AND due_date >= ? AND due_date <= ?
    GROUP BY due_date ORDER BY due_date
  `).all(childId, weekStart, weekEnd);
}

module.exports = { getWeeklyTaskCounts, getWeeklyCategoryCounts, getWeeklyStatusCounts, getDailyTaskCounts };
