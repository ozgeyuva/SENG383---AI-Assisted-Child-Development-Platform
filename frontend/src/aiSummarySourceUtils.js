import { weekEnding } from './aiSummaryDates'

const labels = new Map([
  ['task', 'Task'], ['event', 'Event'],
  ['observation', 'Observation'], ['document', 'Document'],
])

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function sourceReferences(sources, weekStart, weekEnd) {
  const end = weekEnding(weekStart)
  if (!Array.isArray(sources) || !end || end !== weekEnd) {
    return { sources: [], unavailable: true }
  }
  const seen = new Set()
  const valid = []
  let unavailable = false
  for (const source of sources) {
    if (!source || !labels.has(source.type) || !Number.isSafeInteger(source.id) || source.id < 1 ||
        !validDate(source.date) || source.date < weekStart || source.date > weekEnd) {
      unavailable = true
      continue
    }
    const key = `${source.type}:${source.id}`
    if (seen.has(key)) continue
    seen.add(key)
    valid.push({
      key, id: source.id, type: source.type, date: source.date,
      label: labels.get(source.type),
      title: typeof source.title === 'string' && source.title.trim()
        ? source.title.trim()
        : `${labels.get(source.type)} #${source.id}`,
    })
  }
  return { sources: valid, unavailable }
}

export function sourceRequest(type, childId, weekStart, weekEnd) {
  const end = weekEnding(weekStart)
  if (!Number.isSafeInteger(childId) || childId < 1 || !labels.has(type) ||
      !end || end !== weekEnd) return null

  switch (type) {
    case 'task':
      return { url: `/api/tasks?childId=${childId}`, collection: 'tasks' }
    case 'event':
      return { url: `/api/events?childId=${childId}&weekStart=${weekStart}`, collection: 'events' }
    case 'observation':
      return { url: `/api/observations?childId=${childId}&from=${weekStart}&to=${weekEnd}`, collection: 'observations' }
    case 'document':
      return { url: `/api/children/${childId}/documents`, collection: 'documents' }
    default:
      return null
  }
}

export function sourceFields(type, record) {
  const entries = {
    task: [
      ['Due date', record.due_date], ['Status', record.status],
      ['Category', record.category], ['Description', record.description],
    ],
    event: [
      ['Date', record.event_date], ['Time', record.event_time], ['Category', record.category],
    ],
    observation: [
      ['Date', record.observation_date], ['Development area', record.development_area],
      ['Author', record.author_name || record.author_type], ['Observation', record.observation_text],
    ],
  }
  return (Object.hasOwn(entries, type) ? entries[type] : []).filter(([, value]) => (
    typeof value === 'string' && value.trim()
  ))
}
