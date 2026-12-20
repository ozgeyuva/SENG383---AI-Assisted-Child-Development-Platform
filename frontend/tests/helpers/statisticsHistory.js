import { moveStatisticsWeek, statisticsWeek } from '../../src/statisticsWeek'

export function withHistory(statistics) {
  const trend = Array.from({ length: 5 }, (_, index) => {
    const start = moveStatisticsWeek(statistics.weekStart, index - 4)
    if (!start) return { weekStart: null, weekEnd: null, totalTasks: null, completedTasks: null, completionRate: null }
    return { ...statisticsWeek(start), totalTasks: index === 4 ? statistics.totalTasks : 0,
      completedTasks: index === 4 ? statistics.completedTasks : 0, completionRate: index === 4 ? statistics.completionRate : null }
  })
  return { ...statistics, trend }
}
