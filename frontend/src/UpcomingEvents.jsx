import { useEffect, useState } from 'react'

export default function UpcomingEvents({ childId, token }) {
  const [events, setEvents] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    async function load() {
      try {
        const query = new URLSearchParams({
          childId: String(childId),
        })

        const response = await fetch('/api/events/upcoming?' + query, {
          headers: {
            Authorization: 'Bearer ' + token,
          },
          signal,
        })

        if (!response.ok) throw new Error('Request failed')

        const data = await response.json()

        if (!Array.isArray(data.events)) {
          throw new Error('Invalid events')
        }

        if (!signal.aborted) setEvents(data.events)
      } catch {
        if (!signal.aborted) setFailed(true)
      }
    }

    load()
    return () => controller.abort()
  }, [childId, token, attempt])

  function retry() {
    setFailed(false)
    setEvents(null)
    setAttempt(value => value + 1)
  }

  return (
    <section className="upcoming-events" aria-label="Upcoming Activities">
      <h3>Upcoming Activities</h3>

      {failed ? (
        <>
          <p className="form-error" role="alert">
            Could not load upcoming activities.
          </p>
          <button type="button" className="secondary-button" onClick={retry}>
            Try Again
          </button>
        </>
      ) : events === null ? (
        <p role="status">Loading upcoming activities...</p>
      ) : events.length === 0 ? (
        <p>No upcoming activities.</p>
      ) : (
        <ol>
          {events.map(event => (
            <li key={event.id}>
              <time dateTime={event.event_date + 'T' + event.event_time}>
                {event.event_date} · {event.event_time}
              </time>
              <strong>{event.title}</strong>
              <span className="event-category" data-category={event.category}>
                {event.category}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}