import { useEffect, useState } from 'react'
import AiSuggestionCards from './AiSuggestionCards.jsx'
import { dismissalEvent, dismissalKey, persistDismissal, readDismissals } from './aiDismissalStore'
import './AiDismissal.css'

const loadError = 'Could not restore your dismissed suggestions. Please try again.'

function load(key) {
  try { return { ids: readDismissals(key) } }
  catch { return { ids: [], error: loadError } }
}

function PersistedList({ storageKey, scopeKey, suggestions, childName, onApply, onSave, onDismiss }) {
  const [stored, setStored] = useState(() => load(storageKey))
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!storageKey) return undefined
    function refresh(event) {
      if (event.type === 'storage' && (event.key === storageKey || event.key === null) ||
          event.type === dismissalEvent && event.detail?.key === storageKey) {
        setStored(load(storageKey))
      }
    }
    window.addEventListener('storage', refresh)
    window.addEventListener(dismissalEvent, refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener(dismissalEvent, refresh)
    }
  }, [storageKey])

  async function dismiss(suggestion, { signal }) {
    if (signal.aborted) return false
    if (typeof onDismiss === 'function') {
      const result = await onDismiss(suggestion, { signal })
      if (result === false || signal.aborted) return false
    }
    if (signal.aborted) return false
    const ids = persistDismissal(storageKey, suggestion.id)
    setStored({ ids })
    setNotice('Suggestion dismissed.')
    return true
  }

  if (stored.error) {
    return (
      <section className="ai-suggestions" aria-label="Suggestion preferences">
        <h3>AI Suggestions{childName ? ` for ${childName}` : ''}</h3>
        <p role="alert">{stored.error}</p>
        <button type="button" className="secondary-button" onClick={() => setStored(load(storageKey))}>Try Again</button>
      </section>
    )
  }

  const visible = Array.isArray(suggestions)
    ? suggestions.filter(suggestion => !stored.ids.includes(String(suggestion?.id)))
    : []

  return (
    <div className="ai-persisted-suggestions">
      <AiSuggestionCards
        announceDismissal={!storageKey}
        scopeKey={scopeKey}
        suggestions={visible}
        childName={childName}
        onApply={onApply}
        onSave={onSave}
        onDismiss={storageKey ? dismiss : onDismiss}
      />
      {notice && <p className="ai-dismissal-notice" role="status">{notice}</p>}
    </div>
  )
}

export default function AiPersistedSuggestions({ parentId, childId, weekStart, weekEnd, scopeKey, ...props }) {
  const storageKey = dismissalKey(parentId, childId, weekStart, weekEnd)
  return <PersistedList key={JSON.stringify([storageKey, scopeKey])} storageKey={storageKey} scopeKey={scopeKey} {...props} />
}
