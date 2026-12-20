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

function shiftStatisticsWeek(weekStart, offset) {
  const date = new Date(weekStart + 'T00:00:00.000Z');
  date.setUTCDate(date.getUTCDate() + offset * 7);
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return null;
  return parseStatisticsWeek(date.toISOString().slice(0, 10));
}

function statisticsTrendWeeks(weekStart) {
  return Array.from({ length: 5 }, (_, index) => shiftStatisticsWeek(weekStart, index - 4));
}

function weeklyCompletionTrend(rows, weeks) {
  return weeks.map(week => {
    if (!week) return { weekStart: null, weekEnd: null, totalTasks: null, completedTasks: null, completionRate: null };
    const counts = rows.filter(row => row.date >= week.weekStart && row.date <= week.weekEnd)
      .reduce((sum, row) => ({ totalTasks: sum.totalTasks + row.totalTasks, completedTasks: sum.completedTasks + row.completedTasks }), { totalTasks: 0, completedTasks: 0 });
    return { ...week, ...counts, completionRate: weeklyCompletionRate(counts) };
  });
}

function weeklyStatusComparison(current, previous, week) {
  return { weekStart: week?.weekStart ?? null, weekEnd: week?.weekEnd ?? null,
    statuses: current.map(item => {
      const previousCount = week ? previous.find(row => row.status === item.status)?.count ?? 0 : null;
      return { status: item.status, currentCount: item.count, previousCount,
        change: previousCount === null ? null : item.count - previousCount };
    }) };
}

function parseStatisticsMonth(value) {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || value.startsWith('0000-')) return null;
  const date = new Date(value + '-01T00:00:00.000Z');
  date.setUTCMonth(date.getUTCMonth() + 1);
  date.setUTCDate(0);
  return { monthStart: value + '-01', monthEnd: date.toISOString().slice(0, 10) };
}

function shiftStatisticsMonth(monthStart, offset) {
  const date = new Date(monthStart + 'T00:00:00.000Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return null;
  return parseStatisticsMonth(date.toISOString().slice(0, 7));
}

function monthlyDailyCompletion(rows, month) {
  const start = new Date(month.monthStart + 'T00:00:00.000Z');
  const length = Number(month.monthEnd.slice(8));
  return Array.from({ length }, (_, index) => {
    const day = new Date(start);
    day.setUTCDate(day.getUTCDate() + index);
    const date = day.toISOString().slice(0, 10);
    const counts = rows.find(row => row.date === date) ?? { totalTasks: 0, completedTasks: 0 };
    return { date, totalTasks: counts.totalTasks, completedTasks: counts.completedTasks, completionRate: weeklyCompletionRate(counts) };
  });
}

function monthlyCompletionTrend(rows, months) {
  return months.map(month => {
    if (!month) return { monthStart: null, monthEnd: null, totalTasks: null, completedTasks: null, completionRate: null };
    const counts = rows.filter(row => row.date >= month.monthStart && row.date <= month.monthEnd)
      .reduce((sum, row) => ({ totalTasks: sum.totalTasks + row.totalTasks, completedTasks: sum.completedTasks + row.completedTasks }), { totalTasks: 0, completedTasks: 0 });
    return { ...month, ...counts, completionRate: weeklyCompletionRate(counts) };
  });
}

function monthlyStatusComparison(current, previous, month) {
  const result = weeklyStatusComparison(current, previous, month ? { weekStart: month.monthStart, weekEnd: month.monthEnd } : null);
  return { monthStart: result.weekStart, monthEnd: result.weekEnd, statuses: result.statuses };
}

module.exports = { parseStatisticsWeek, weeklyCompletionRate, weeklyStatusDistribution, weeklyDailyCompletion,
  shiftStatisticsWeek, statisticsTrendWeeks, weeklyCompletionTrend, weeklyStatusComparison,
  parseStatisticsMonth, shiftStatisticsMonth, monthlyDailyCompletion, monthlyCompletionTrend, monthlyStatusComparison };
