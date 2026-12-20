const express = require('express');
const { createRequireAuth } = require('../middleware/auth');
const { createRequireRole } = require('../middleware/access');
const { parseStatisticsWeek, weeklyCompletionRate, weeklyStatusDistribution, weeklyDailyCompletion, statisticsTrendWeeks, weeklyCompletionTrend, weeklyStatusComparison } = require('../statistics');
const { getWeeklyTaskCounts, getWeeklyCategoryCounts, getWeeklyStatusCounts, getDailyTaskCounts } = require('../db/statistics');

function createStatisticsRouter(db, options = {}) {
  const router = express.Router();
  router.use(createRequireAuth(options), createRequireRole(db, ['parent', 'specialist']));

  const readWeeklyStatistics = db.transaction((childId, auth, week) => {
    const accessQuery = auth.role === 'parent'
      ? 'SELECT 1 FROM children WHERE id = ? AND parent_id = ?'
      : 'SELECT 1 FROM child_specialist_links WHERE child_id = ? AND specialist_id = ?';
    if (!db.prepare(accessQuery).get(childId, auth.userId)) return null;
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
