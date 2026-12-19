function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? date
    : null
}

export function currentMonday(today = new Date()) {
  const calendarDate = [
    String(today.getFullYear()).padStart(4, '0'),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-')
  const date = parseDate(calendarDate)
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7)
  return date.toISOString().slice(0, 10)
}

export function weekEnding(weekStart) {
  const date = parseDate(weekStart)
  if (!date || date.getUTCDay() !== 1) return null
  date.setUTCDate(date.getUTCDate() + 6)
  const end = date.toISOString().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : null
}

export function formatSummaryWeek(weekStart) {
  const end = weekEnding(weekStart)
  if (!end) return ''
  const format = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  })
  return `${format.format(parseDate(weekStart))} – ${format.format(parseDate(end))}`
}
