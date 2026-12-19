import { useEffect, useId, useRef, useState } from 'react'
import './AiSuggestionCards.css'

function validSuggestion(value) {
  const validId = Number.isSafeInteger(value?.id) && value.id > 0 ||
    typeof value?.id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value.id)
  return validId && ['category', 'title', 'explanation'].every(field => (
    typeof value[field] === 'string' && value[field].trim()
  ))
}

function SuggestionCard({ suggestion, onApply, onSave, onDismiss, onRemoved }) {
  const titleId = useId()
  const [busy, setBusy] = useState('')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const requestRef = useRef(null)
  const handlers = { Apply: onApply, Save: onSave, Dismiss: onDismiss }

  useEffect(() => () => {
    requestRef.current?.abort()
    requestRef.current = null
  }, [])

  async function run(action) {
    const handler = handlers[action]
    if (typeof handler !== 'function' || requestRef.current || action === 'Save' && saved) return
    const controller = new AbortController()
    requestRef.current = controller
    setBusy(action)
    setError('')
    try {
      // The integration handler owns API calls and must reject on failure.
      // Apply opens a review form; the card never creates a task itself.
      const outcome = await handler(suggestion, { signal: controller.signal })
      if (outcome === false) throw new Error('Suggestion action failed')
      if (controller.signal.aborted || requestRef.current !== controller) return
      if (action === 'Save') setSaved(true)
      if (action === 'Dismiss') onRemoved(suggestion.id)
    } catch {
      if (!controller.signal.aborted) setError(`Could not ${action.toLowerCase()} this suggestion. Please try again.`)
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null
        setBusy('')
      }
    }
  }

  return (
    <article className="ai-suggestion-card" aria-labelledby={titleId}>
      <p className="ai-suggestion-category">AI · {suggestion.category.toUpperCase()}</p>
      <h4 id={titleId}>{suggestion.title}</h4>
      <p className="ai-suggestion-explanation">{suggestion.explanation}</p>
      <div className="ai-suggestion-actions" role="group" aria-label={`Actions for ${suggestion.title}`}>
        {['Apply', 'Save', 'Dismiss'].map(action => (
          <button
            key={action}
            type="button"
            className={action === 'Apply' ? 'ai-suggestion-apply' : ''}
            disabled={!!busy || typeof handlers[action] !== 'function' || action === 'Save' && saved}
            aria-busy={busy === action}
            title={typeof handlers[action] !== 'function' ? 'This action is currently unavailable.' : undefined}
            onClick={() => run(action)}
          >
            {action === 'Save' && saved ? 'Saved' : action}
          </button>
        ))}
      </div>
      {busy && <p className="ai-suggestion-notice" role="status">{busy === 'Apply' ? 'Opening task review...' : busy === 'Save' ? 'Saving suggestion...' : 'Dismissing suggestion...'}</p>}
      {saved && !busy && <p className="ai-suggestion-notice" role="status">Suggestion saved.</p>}
      {error && <p className="ai-suggestion-error" role="alert">{error}</p>}
    </article>
  )
}

function SuggestionList({ announceDismissal = true, suggestions, childName, onApply, onSave, onDismiss }) {
  const headingId = useId()
  const [removed, setRemoved] = useState([])
  const [notice, setNotice] = useState('')
  const seen = new Set()
  const valid = (Array.isArray(suggestions) ? suggestions : []).filter(suggestion => {
    if (!validSuggestion(suggestion) || seen.has(String(suggestion.id))) return false
    seen.add(String(suggestion.id))
    return true
  }).map(({ id, category, title, explanation }) => ({
    id, category: category.trim(), title: title.trim(), explanation: explanation.trim(),
  }))
  const visible = valid.filter(suggestion => !removed.includes(String(suggestion.id)))

  return (
    <section className="ai-suggestions" aria-labelledby={headingId}>
      <h3 id={headingId}>AI Suggestions{childName ? ` for ${childName}` : ''}</h3>
      {visible.length === 0 ? (
        <p className="ai-suggestions-empty">No suggestions are available for this week.</p>
      ) : visible.map(suggestion => (
        <SuggestionCard
          key={String(suggestion.id)}
          suggestion={suggestion}
          onApply={onApply}
          onSave={onSave}
          onDismiss={onDismiss}
          onRemoved={id => {
            setRemoved(previous => [...previous, String(id)])
            if (announceDismissal) setNotice('Suggestion dismissed.')
          }}
        />
      ))}
      {notice && <p className="ai-suggestion-notice" role="status">{notice}</p>}
      <p className="ai-suggestions-footnote">AI suggestions are based on teacher input, observations, and past progress.</p>
    </section>
  )
}

export default function AiSuggestionCards({ scopeKey, ...props }) {
  return <SuggestionList key={scopeKey} {...props} />
}
