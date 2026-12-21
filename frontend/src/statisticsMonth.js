export function statisticsMonth(value) {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || value.startsWith('0000-')) return null
  const date = new Date(value + '-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + 1)
  date.setUTCDate(0)
  return { monthStart: value + '-01', monthEnd: date.toISOString().slice(0, 10) }
}

export function moveStatisticsMonth(month, offset) {
  const date = new Date(month + '-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999 ? null : date.toISOString().slice(0, 7)
}

export function statisticsMonthDates(month) {
  const range = statisticsMonth(month)
  return Array.from({ length: Number(range.monthEnd.slice(8)) }, (_, index) => month + '-' + String(index + 1).padStart(2, '0'))
}

export function statisticsMonthLabel(month) {
  return new Date(month + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export function currentStatisticsDate() {
  const date = new Date()
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
