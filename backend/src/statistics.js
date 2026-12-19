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

function weeklyCompletionRate({ totalTasks, completedTasks }) {
  return totalTasks === 0 ? null : Math.round(completedTasks / totalTasks * 100);
}

module.exports = { parseStatisticsWeek, weeklyCompletionRate };
