export default function completionTime(value) {
  if (!value) return '—'
  // SQLite CURRENT_TIMESTAMP is UTC and omits the timezone suffix.
  const normalized = value.replace(' ', 'T')
  const date = new Date(/(Z|[+-]\d{2}:\d{2})$/.test(normalized) ? normalized : normalized + 'Z')
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}
