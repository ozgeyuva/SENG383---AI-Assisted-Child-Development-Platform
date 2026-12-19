import { weekEnding } from './aiSummaryDates'

export const dismissalEvent = 'lumi:ai-dismissal-changed'

function normalizedId(value) {
  if (Number.isSafeInteger(value) && value > 0) return String(value)
  if (typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value)) return value
  throw new Error('Invalid suggestion ID')
}

export function dismissalKey(parentId, childId, weekStart, weekEnd) {
  const end = weekEnding(weekStart)
  if (!Number.isSafeInteger(parentId) || parentId < 1 || !Number.isSafeInteger(childId) || childId < 1 || !end || end !== weekEnd) return null
  return `lumi:ai-dismissals:v1:${parentId}:${childId}:${weekStart}`
}

export function readDismissals(key) {
  if (!key) return []
  const raw = window.localStorage.getItem(key)
  if (raw === null) return []
  const data = JSON.parse(raw)
  if (data?.version !== 1 || !Array.isArray(data.ids)) throw new Error('Invalid dismissal data')
  return [...new Set(data.ids.map(normalizedId))]
}

export function persistDismissal(key, id) {
  if (!key) throw new Error('Missing dismissal scope')
  const normalized = normalizedId(id)
  const ids = [...new Set([...readDismissals(key), normalized])]
  window.localStorage.setItem(key, JSON.stringify({ version: 1, ids }))
  const confirmed = readDismissals(key)
  if (!confirmed.includes(normalized)) throw new Error('Dismissal was not persisted')
  window.dispatchEvent(new CustomEvent(dismissalEvent, { detail: { key } }))
  return confirmed
}
