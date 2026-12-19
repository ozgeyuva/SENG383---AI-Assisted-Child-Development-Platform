// Internal read helper: callers authorize the child and validate the date range.
function getWeeklyTaskCounts(db, childId, weekStart, weekEnd) {
  return db.prepare(`
    SELECT COUNT(*) AS totalTasks,
           COUNT(CASE WHEN status = 'Completed' THEN 1 END) AS completedTasks
    FROM tasks
    WHERE child_id = ? AND due_date >= ? AND due_date <= ?
  `).get(childId, weekStart, weekEnd);
}

module.exports = { getWeeklyTaskCounts };
