// Date-only UTC arithmetic keeps week boundaries independent of server timezone/DST.
function parseStatisticsWeek(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) {
    return null;
  }
  const date = new Date(value + 'T00:00:00.000Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || date.getUTCDay() !== 1) {
    return null;
  }
  date.setUTCDate(date.getUTCDate() + 6);
  // The inclusive Sunday must remain representable as a four-digit calendar year.
  if (date.getUTCFullYear() > 9999) return null;
  return { weekStart: value, weekEnd: date.toISOString().slice(0, 10) };
}

function taskPercentage(count, total) {
  return total === 0 ? null : Math.round(count / total * 100);
}

function weeklyCompletionRate({ totalTasks, completedTasks }) {
  return taskPercentage(completedTasks, totalTasks);
}

function weeklyStatusDistribution(counts, totalTasks) {
  return ['Not Started', 'In Progress', 'Completed'].map(status => {
    const count = counts.find(item => item.status === status)?.count ?? 0;
    return { status, count, percentage: taskPercentage(count, totalTasks) };
  });
}

function weeklyDailyCompletion(rows, weekStart) {
  const start = new Date(weekStart + 'T00:00:00.000Z');
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setUTCDate(day.getUTCDate() + index);
    const date = day.toISOString().slice(0, 10);
    const counts = rows.find(row => row.date === date) ?? { totalTasks: 0, completedTasks: 0 };
    return { date, totalTasks: counts.totalTasks, completedTasks: counts.completedTasks, completionRate: weeklyCompletionRate(counts) };
  });
}

module.exports = { parseStatisticsWeek, weeklyCompletionRate, weeklyStatusDistribution, weeklyDailyCompletion };
