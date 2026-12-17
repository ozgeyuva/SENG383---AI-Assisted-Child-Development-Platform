import { useEffect, useState } from 'react'
import './Observations.css'

const noFilters = { authorType: '', area: '', from: '', to: '' }

function today() {
  const date = new Date()
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

function formatDay(value) {
  return new Date(value + 'T00:00:00Z').toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

function formatStamp(value) {
  return new Date(value.replace(' ', 'T') + 'Z').toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul',
  })
}

function validate(values) {
  if (!values.observation_date) return { field: 'observation_date', error: 'Select a date.' }
  if (!values.title.trim()) return { field: 'title', error: 'Enter a title.' }
  if (!values.development_area) return { field: 'development_area', error: 'Select a development area.' }
  if (!values.observation_text.trim()) return { field: 'observation_text', error: 'Enter your observation.' }
  return null
}

function ObservationForm({ label, initial, areas, submitLabel, onSubmit, onCancel }) {
  const [values, setValues] = useState(initial)
  const [problem, setProblem] = useState(null)
  const [saving, setSaving] = useState(false)
  const invalid = name => (problem?.field === name ? true : undefined)

  function change(event) {
    const { name, value } = event.target
    setValues(previous => ({ ...previous, [name]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const error = validate(values)

    if (error) {
      setProblem(error)
      form.elements.namedItem(error.field)?.focus()
      return
    }

    setSaving(true)
    setProblem(null)
    const result = await onSubmit(values)
    setSaving(false)

    if (result) {
      setProblem(result)
    } else {
      setValues(initial)
    }
  }

  return (
    <form className="observation-form" aria-label={label} onSubmit={submit} noValidate>
      <fieldset disabled={saving}>
        <label>
          Date
          <input type="date" name="observation_date" value={values.observation_date}
            onChange={change} aria-invalid={invalid('observation_date')} />
        </label>
        <label>
          Development area
          <select name="development_area" value={values.development_area}
            onChange={change} aria-invalid={invalid('development_area')}>
            <option value="">Select an area</option>
            {areas.map(area => <option key={area} value={area}>{area}</option>)}
          </select>
        </label>
        <label className="observation-wide">
          Title
          <input name="title" maxLength={120} value={values.title}
            onChange={change} aria-invalid={invalid('title')} />
        </label>
        <label className="observation-wide">
          Observation
          <textarea name="observation_text" rows={4} maxLength={5000} value={values.observation_text}
            onChange={change} aria-invalid={invalid('observation_text')} />
        </label>
      </fieldset>
      {problem && <p className="form-error" role="alert">{problem.error}</p>}
      <div className="observation-actions">
        <button type="submit" className="primary-button" disabled={saving}>
          {saving ? 'Saving...' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="secondary-button" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

export default function Observations({ childId, childName, token, canCreate = false }) {
  const [filters, setFilters] = useState(noFilters)
  const [areas, setAreas] = useState([])
  const [authorTypes, setAuthorTypes] = useState([])
  const [result, setResult] = useState(null)
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState(null)
  const [notice, setNotice] = useState('')
  const filtered = Object.values(filters).some(Boolean)
  const rangeError = filters.from && filters.to && filters.from > filters.to
    ? 'The start date must be before the end date.'
    : ''
  const query = new URLSearchParams({
    childId: String(childId),
    ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
  }).toString()
  const key = query + ':' + version

  useEffect(() => {
    const controller = new AbortController()

    fetch('/api/tasks/categories', {
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal,
    })
      .then(response => (response.ok ? response.json() : null))
      .then(data => {
        if (!controller.signal.aborted && Array.isArray(data?.categories)) setAreas(data.categories)
      })
      .catch(() => {})

    return () => controller.abort()
  }, [token])

  useEffect(() => {
    if (rangeError) return undefined
    const controller = new AbortController()

    async function load() {
      try {
        const response = await fetch('/api/observations?' + query, {
          headers: { Authorization: 'Bearer ' + token },
          signal: controller.signal,
        })
        const data = await response.json().catch(() => null)

        if (response.status === 403) throw new Error('You no longer have access to these observations.')
        if (!response.ok || !Array.isArray(data?.observations)) throw new Error('Could not load observations.')
        if (controller.signal.aborted) return

        setAuthorTypes(previous => [...new Set([...previous, ...data.observations.map(item => item.author_type)])].sort())
        setResult({ key, observations: data.observations })
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key, error: error.message })
      }
    }

    load()
    return () => controller.abort()
  }, [token, query, key, rangeError])

  async function save(url, method, body) {
    try {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => null)

      if (response.status === 403) {
        return {
          error: method === 'POST'
            ? `You are not linked to ${childName}, so the observation was not saved.`
            : 'You can no longer edit this observation.',
        }
      }

      if (!response.ok) {
        return { field: data?.field, error: data?.error || 'Could not save the observation.' }
      }

      setNotice(method === 'POST' ? 'Observation saved.' : 'Observation updated.')
      setEditing(null)
      setVersion(value => value + 1)
      return null
    } catch {
      return { error: 'Could not connect to the server. Please try again.' }
    }
  }

  function setFilter(name, value) {
    setNotice('')
    setFilters(previous => ({ ...previous, [name]: value }))
  }

  const groups = []
  for (const item of result?.observations ?? []) {
    const last = groups[groups.length - 1]
    if (last?.date === item.observation_date) last.items.push(item)
    else groups.push({ date: item.observation_date, items: [item] })
  }

  let content
  if (rangeError) {
    content = null
  } else if (result?.key !== key) {
    content = <p role="status">Loading observations...</p>
  } else if (result.error) {
    content = (
      <div className="observations-message">
        <p className="form-error" role="alert">{result.error}</p>
        <button type="button" className="secondary-button" onClick={() => setVersion(value => value + 1)}>
          Try Again
        </button>
      </div>
    )
  } else if (groups.length === 0) {
    content = (
      <p className="observations-message">
        {filtered ? 'No observations match these filters.' : 'No observations yet.'}
      </p>
    )
  } else {
    content = (
      <div className="observations-list">
        {groups.map(({ date, items }) => (
          <section key={date} aria-label={formatDay(date)}>
            <h3><time dateTime={date}>{formatDay(date)}</time></h3>
            <ul>
              {items.map(item => (
                <li key={item.id} className="observation-card">
                  {editing === item.id ? (
                    <ObservationForm
                      label="Edit observation"
                      initial={{
                        observation_date: item.observation_date,
                        title: item.title,
                        development_area: item.development_area,
                        observation_text: item.observation_text,
                      }}
                      areas={areas}
                      submitLabel="Save changes"
                      onSubmit={values => save('/api/observations/' + item.id, 'PATCH', values)}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <article>
                      <header>
                        <h4>{item.title}</h4>
                        <span className="observation-area">{item.development_area}</span>
                      </header>
                      <p className="observation-meta">{item.author_name} · {item.author_type}</p>
                      <p className="observation-text">{item.observation_text}</p>
                      <footer>
                        {item.edited && (
                          <span className="observation-edited">
                            Edited · <time dateTime={item.updated_at}>{formatStamp(item.updated_at)}</time>
                          </span>
                        )}
                        {canCreate && item.can_edit && (
                          <button type="button" className="secondary-button" aria-label={'Edit ' + item.title}
                            onClick={() => { setNotice(''); setEditing(item.id) }}>
                            Edit
                          </button>
                        )}
                      </footer>
                    </article>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    )
  }

  return (
    <section className="observations" aria-label={'Observations for ' + childName}>
      <header className="observations-head">
        <h2>Expert Inputs</h2>
        <p>Observations shared by {childName}’s specialists.</p>
      </header>

      {canCreate && (
        <details className="observations-new">
          <summary>+ New observation</summary>
          <ObservationForm
            label="New observation"
            initial={{ observation_date: today(), title: '', development_area: '', observation_text: '' }}
            areas={areas}
            submitLabel="Save observation"
            onSubmit={values => save('/api/observations', 'POST', { child_id: childId, ...values })}
          />
        </details>
      )}

      <div className="observations-filters" role="group" aria-label="Filter observations">
        <label>
          Author type
          <select value={filters.authorType} onChange={event => setFilter('authorType', event.target.value)}>
            <option value="">All authors</option>
            {authorTypes.map(type => <option key={type} value={type}>{type}</option>)}
          </select>
        </label>
        <label>
          Area
          <select value={filters.area} onChange={event => setFilter('area', event.target.value)}>
            <option value="">All areas</option>
            {areas.map(area => <option key={area} value={area}>{area}</option>)}
          </select>
        </label>
        <label>
          From
          <input type="date" value={filters.from} onChange={event => setFilter('from', event.target.value)} />
        </label>
        <label>
          To
          <input type="date" value={filters.to} onChange={event => setFilter('to', event.target.value)} />
        </label>
        <button type="button" className="secondary-button" disabled={!filtered} onClick={() => setFilters(noFilters)}>
          Clear filters
        </button>
      </div>

      {rangeError && <p className="form-error" role="alert">{rangeError}</p>}
      {notice && <p className="form-success" role="status">{notice}</p>}
      {content}
    </section>
  )
}