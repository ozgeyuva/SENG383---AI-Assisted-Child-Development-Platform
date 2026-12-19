export function statisticsWeek(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return null
  const date = new Date(value + 'T00:00:00Z')
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7)
  const weekStart = date.toISOString().slice(0, 10)
  date.setUTCDate(date.getUTCDate() + 6)
  if (date.getUTCFullYear() > 9999) return null
  return { weekStart, weekEnd: date.toISOString().slice(0, 10) }
}

export function currentStatisticsWeek() {
  const now = new Date()
  return statisticsWeek([now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')).weekStart
}

export function moveStatisticsWeek(weekStart, direction) {
  const date = new Date(weekStart + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + direction * 7)
  return statisticsWeek(date.toISOString().slice(0, 10))?.weekStart ?? null
}

export function statisticsWeekLabel(weekStart) {
  const { weekEnd } = statisticsWeek(weekStart)
  const format = (value, year) => new Date(value + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC',
  })
  return format(weekStart, weekStart.slice(0, 4) !== weekEnd.slice(0, 4)) + ' – ' + format(weekEnd, true)
}

export function statisticsDates(weekStart) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() + index)
    return date.toISOString().slice(0, 10)
  })
}
