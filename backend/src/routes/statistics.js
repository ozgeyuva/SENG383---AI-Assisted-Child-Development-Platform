const express = require('express');
const { createRequireAuth } = require('../middleware/auth');
const { createRequireRole } = require('../middleware/access');
const { parseStatisticsWeek, weeklyCompletionRate, weeklyStatusDistribution, weeklyDailyCompletion, statisticsTrendWeeks, weeklyCompletionTrend, weeklyStatusComparison } = require('../statistics');
const { getWeeklyTaskCounts, getWeeklyCategoryCounts, getWeeklyStatusCounts, getDailyTaskCounts } = require('../db/statistics');
const { parseStatisticsMonth, shiftStatisticsMonth, monthlyDailyCompletion, monthlyCompletionTrend, monthlyStatusComparison } = require('../statistics');

function createStatisticsRouter(db, options = {}) {
  const router = express.Router();
  router.use(createRequireAuth(options), createRequireRole(db, ['parent', 'specialist']));

  function canAccessChild(childId, auth) {
    const accessQuery = auth.role === 'parent'
      ? 'SELECT 1 FROM children WHERE id = ? AND parent_id = ?'
      : 'SELECT 1 FROM child_specialist_links WHERE child_id = ? AND specialist_id = ?';
    return Boolean(db.prepare(accessQuery).get(childId, auth.userId));
  }

  const readWeeklyStatistics = db.transaction((childId, auth, week) => {
    if (!canAccessChild(childId, auth)) return null;
    const counts = getWeeklyTaskCounts(db, childId, week.weekStart, week.weekEnd);
    const categories = getWeeklyCategoryCounts(db, childId, week.weekStart, week.weekEnd)
      .map(counts => ({ ...counts, completionRate: weeklyCompletionRate(counts) }));
    const statuses = weeklyStatusDistribution(getWeeklyStatusCounts(db, childId, week.weekStart, week.weekEnd), counts.totalTasks);
    const weeks = statisticsTrendWeeks(week.weekStart);
    const rows = getDailyTaskCounts(db, childId, weeks.find(Boolean).weekStart, week.weekEnd);
    const daily = weeklyDailyCompletion(rows, week.weekStart);
    const trend = weeklyCompletionTrend(rows, weeks);
    const previousWeek = weeks[3];
    const comparison = weeklyStatusComparison(statuses, previousWeek ? getWeeklyStatusCounts(db, childId, previousWeek.weekStart, previousWeek.weekEnd) : [], previousWeek);
    return { childId, ...week, ...counts, completionRate: weeklyCompletionRate(counts), categories, statuses, daily, trend, comparison };
  });

  const readMonthlyStatistics = db.transaction((childId, auth, month) => {
    if (!canAccessChild(childId, auth)) return null;
    // Existing query helpers accept inclusive date bounds and are reused for calendar months.
    const counts = getWeeklyTaskCounts(db, childId, month.monthStart, month.monthEnd);
    const categories = getWeeklyCategoryCounts(db, childId, month.monthStart, month.monthEnd)
      .map(counts => ({ ...counts, completionRate: weeklyCompletionRate(counts) }));
    const statuses = weeklyStatusDistribution(getWeeklyStatusCounts(db, childId, month.monthStart, month.monthEnd), counts.totalTasks);
    const months = Array.from({ length: 5 }, (_, index) => shiftStatisticsMonth(month.monthStart, index - 4));
    const rows = getDailyTaskCounts(db, childId, months.find(Boolean).monthStart, month.monthEnd);
    const daily = monthlyDailyCompletion(rows, month);
    const trend = monthlyCompletionTrend(rows, months);
    const previous = months[3];
    const comparison = monthlyStatusComparison(statuses, previous ? getWeeklyStatusCounts(db, childId, previous.monthStart, previous.monthEnd) : [], previous);
    return { childId, ...month, ...counts, completionRate: weeklyCompletionRate(counts), categories, statuses, daily, trend, comparison };
  });

  router.get('/monthly', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
      const { childId, month: selected } = req.query;
      if (typeof childId !== 'string' || !/^[1-9]\d*$/.test(childId) || !Number.isSafeInteger(Number(childId))) {
        return res.status(400).json({ error: 'Invalid child ID', field: 'childId' });
      }
      const month = parseStatisticsMonth(selected);
      if (!month) return res.status(400).json({ error: 'month must use YYYY-MM with a valid calendar month.', field: 'month' });
      const statistics = readMonthlyStatistics(Number(childId), req.auth, month);
      if (!statistics) return res.status(403).json({ error: 'Child profile is not accessible' });
      return res.json({ statistics });
    } catch (error) { return next(error); }
  });

  router.get('/weekly', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
      const { childId, weekStart } = req.query;
      if (typeof childId !== 'string' || !/^[1-9]\d*$/.test(childId) || !Number.isSafeInteger(Number(childId))) {
        return res.status(400).json({ error: 'Invalid child ID', field: 'childId' });
      }
      const week = parseStatisticsWeek(weekStart);
      if (!week) {
        return res.status(400).json({ error: 'weekStart must be a valid Monday in YYYY-MM-DD format.', field: 'weekStart' });
      }
      const statistics = readWeeklyStatistics(Number(childId), req.auth, week);
      if (!statistics) return res.status(403).json({ error: 'Child profile is not accessible' });
      return res.json({ statistics });
    } catch (error) { return next(error); }
  });
  return router;
}

module.exports = { createStatisticsRouter };
