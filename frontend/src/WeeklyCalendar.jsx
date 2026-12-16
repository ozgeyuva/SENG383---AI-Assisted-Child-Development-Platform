import { useEffect, useState } from 'react'
import './Program.css'

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const iso = date => date.toISOString().slice(0, 10)
const asDate = value => new Date(value + 'T00:00:00Z')
const format = (value, options) => asDate(value).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
const shortDate = value => format(value, { month: 'short', day: 'numeric' })

function addDays(value, count) {
  const date = asDate(value)
  date.setUTCDate(date.getUTCDate() + count)
  return iso(date)
}

function monday(value) {
  return addDays(value, -((asDate(value).getUTCDay() + 6) % 7))
}

function startMonth(value, offset = 0) {
  const date = asDate(value)
  date.setUTCMonth(date.getUTCMonth() + offset, 1)
  return iso(date)
}

function today() {
  const date = new Date()
  return iso(new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())))
}

function Activities({ events, slots }) {
  if (!events.length) return <p className="program-empty">No scheduled activities</p>
  return (
    <ul className="program-items">
      {events.map(event => (
        <li key={event.id} data-category={event.category}
          style={slots ? { gridRow: slots.get(event.id) } : undefined}>
          <time>{event.event_time}</time>
          <strong>{event.title}</strong>
          <small>{event.category}</small>
        </li>
      ))}
    </ul>
  )
}

export default function WeeklyCalendar({ childId, token, refresh, compact = false }) {
  const [selected, setSelected] = useState(today)
  const [monthly, setMonthly] = useState(false)
  const [result, setResult] = useState(null)
  const [retry, setRetry] = useState(0)
  const first = monthly ? startMonth(selected) : monday(selected)
  const last = monthly ? addDays(startMonth(first, 1), -1) : addDays(first, 6)
  const start = monday(first)
  const end = monday(last)
  const key = JSON.stringify([childId, start, end, refresh, retry])

  useEffect(() => {
    const controller = new AbortController()
    async function load(weekStart) {
      const query = new URLSearchParams({ childId, weekStart })
      const response = await fetch('/api/events?' + query, {
        headers: { Authorization: 'Bearer ' + token },
        signal: controller.signal,
      })
      if (!response.ok) throw new Error('Schedule unavailable')
      const data = await response.json()
      if (!Array.isArray(data.events)) throw new Error('Invalid schedule')
      return data.events
    }

    const requests = []
    for (let date = start; date <= end; date = addDays(date, 7)) requests.push(load(date))
    Promise.all(requests).then(weeks => {
      if (!controller.signal.aborted) setResult({ key, events: weeks.flat() })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key, error: true })
    })
    return () => controller.abort()
  }, [childId, token, start, end, key])

  const unit = monthly ? 'month' : 'week'
  const dates = []
  for (let date = first; date <= last; date = addDays(date, 1)) dates.push(date)
  const eventsFor = date => result.events.filter(event => event.event_date === date)
  const move = n => setSelected(monthly ? startMonth(selected, n) : addDays(selected, n * 7))
  const current = today()
  const hours = [...new Set([
    '08', '10', '12', '14', '16', '18', '20',
    ...(monthly ? [] : result?.events?.map(event => event.event_time.slice(0, 2)) ?? []),
  ])].sort()
  const slots = new Map()
  const rows = []
  if (!monthly && !compact && result?.events) {
    for (const hour of hours) {
      const counts = new Map()
      for (const event of result.events) {
        if (!event.event_time.startsWith(hour)) continue
        const index = counts.get(event.event_date) ?? 0
        slots.set(event.id, rows.length + index + 1)
        counts.set(event.event_date, index + 1)
      }
      rows.push(hour + ':00', ...Array(Math.max(1, ...counts.values()) - 1).fill(''))
    }
  }

  return (
    <section className="program-calendar" aria-label={monthly ? 'Monthly schedule' : 'Weekly schedule'}>
      <header className="program-tools">
        <div className="program-toggle">
          <button aria-pressed={!monthly} onClick={() => setMonthly(false)}>Week</button>
          <button aria-pressed={monthly} onClick={() => setMonthly(true)}>Month</button>
        </div>
        <div className="program-range">
          <button aria-label={'Previous ' + unit} onClick={() => move(-1)}>‹</button>
          <strong aria-live="polite">{monthly
            ? format(first, { month: 'long', year: 'numeric' })
            : shortDate(first) + ' – ' + shortDate(last) + ', ' + last.slice(0, 4)}</strong>
          <button aria-label={'Next ' + unit} onClick={() => move(1)}>›</button>
        </div>
      </header>
      <div className="program-surface">
        <div className="program-title">
          <h3>{monthly ? 'Monthly Schedule' : 'Weekly Schedule'}</h3>
          <button onClick={() => setSelected(current)}>Today</button>
        </div>
        {result?.key !== key ? <p role="status">Loading events...</p>
        : result.error ? <p role="alert">Could not load the schedule. <button onClick={() => setRetry(retry + 1)}>Try Again</button></p>
        : compact || monthly ? (
          <>
            <div className="program-picker">
              {days.map(day => <span key={day}>{day.slice(0, 3)}</span>)}
              {dates.map((date, i) => {
                const count = eventsFor(date).length
                return (
                  <button key={date} aria-pressed={selected === date}
                    aria-current={date === current ? 'date' : undefined}
                    aria-label={date + ', ' + count + (count === 1 ? ' activity' : ' activities')}
                    style={i === 0 ? { gridColumnStart: days.indexOf(format(date, { weekday: 'long' })) + 1 } : undefined}
                    onClick={() => setSelected(date)}>
                    {Number(date.slice(8))}
                    <small>{count || '–'}</small>
                  </button>
                )
              })}
            </div>
            <h4>{format(selected, { weekday: 'long', month: 'long', day: 'numeric' })}</h4>
            <Activities events={eventsFor(selected)} />
          </>
        ) : (
          <>
            <div className="program-key">
              {['School', 'Extracurricular', 'Health', 'Other'].map(category =>
                <span key={category} data-category={category}>{category}</span>)}
            </div>
            <div className="program-week" style={{ '--rows': rows.length }}>
              <div className="program-hours" aria-hidden="true">
                {rows.map((label, i) => <span key={i} style={{ gridRow: i + 2 }}>{label}</span>)}
              </div>
              {dates.map((date, i) => (
                <section key={date} aria-current={date === current ? 'date' : undefined}>
                  <h4 aria-label={days[i] + ' · ' + date}>
                    {days[i].slice(0, 3)} <time dateTime={date}>{Number(date.slice(8))}</time>
                  </h4>
                  <Activities events={eventsFor(date)} slots={slots} />
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
