import { useEffect, useRef, useState } from 'react'
import './Documents.css'

function validSharing(data, documentId) {
  if (
    !data || data.document_id !== documentId ||
    !['all_linked', 'selected'].includes(data.sharing_mode) ||
    !Array.isArray(data.specialists)
  ) return false

  const ids = data.specialists.map(item => item?.id)
  return new Set(ids).size === ids.length && data.specialists.every(item => (
    Number.isSafeInteger(item?.id) && item.id > 0 &&
    typeof item.first_name === 'string' &&
    typeof item.last_name === 'string' &&
    typeof item.can_view === 'boolean' &&
    typeof item.required === 'boolean' &&
    (!item.required || item.can_view)
  ))
}

async function readSharing(response, documentId) {
  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(data?.error || 'Could not update document permissions.')
  }
  if (!validSharing(data, documentId)) {
    throw new Error('Invalid sharing response. Please try again.')
  }

  return data
}

export default function DocumentPermissions({
  childId,
  documentId,
  token,
  onSharingChanged,
}) {
  const scopeKey = JSON.stringify([childId, documentId, token])
  const endpoint = `/api/children/${childId}/documents/${documentId}/permissions`
  const [loadState, setLoadState] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [savingScope, setSavingScope] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const saveRef = useRef(null)

  const current = loadState?.key === scopeKey ? loadState : null
  const loading = !current || current.status === 'loading'
  const sharing = current?.data || null
  const loadError = current?.error || ''
  const saving = savingScope === scopeKey
  const currentFeedback = feedback?.key === scopeKey ? feedback : null

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const response = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          signal: controller.signal,
        })
        const data = await readSharing(response, documentId)

        if (!controller.signal.aborted) {
          setLoadState({ key: scopeKey, status: 'ready', data, error: '' })
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadState({
            key: scopeKey,
            status: 'error',
            data: null,
            error: error.message || 'Could not load document permissions.',
          })
        }
      }
    }

    load()

    return () => {
      controller.abort()
      saveRef.current?.abort()
      saveRef.current = null
    }
  }, [endpoint, documentId, token, scopeKey, attempt])

  function retry() {
    setFeedback(null)
    setLoadState({ key: scopeKey, status: 'loading', data: null, error: '' })
    setAttempt(previous => previous + 1)
  }

  async function changePermission(id, checked) {
    if (loading || !sharing || saveRef.current) return
    const recipient = sharing.specialists.find(item => item.id === id)
    if (!recipient || recipient.required) return

    const specialistIds = sharing.specialists
      .filter(item => item.id === id ? checked : item.can_view)
      .map(item => item.id)

    const controller = new AbortController()
    saveRef.current = controller
    setSavingScope(scopeKey)
    setFeedback(null)
    let updated = false

    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ specialist_ids: specialistIds }),
        signal: controller.signal,
      })
      const data = await readSharing(response, documentId)

      if (!controller.signal.aborted) {
        setLoadState({ key: scopeKey, status: 'ready', data, error: '' })
        setFeedback({ key: scopeKey, error: false, message: 'Permissions updated.' })
        updated = true
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setFeedback({
          key: scopeKey,
          error: true,
          message: error.message || 'Could not save permissions. Please try again.',
        })
      }
    } finally {
      if (saveRef.current === controller) {
        saveRef.current = null
        setSavingScope(null)
      }
    }

    if (updated && !controller.signal.aborted) onSharingChanged?.()
  }

  return (
    <section
      className="document-permissions"
      aria-label="Document permissions"
      aria-busy={loading || saving}
    >
      <h3>Who can view this document?</h3>

      <fieldset disabled={loading || saving}>
        <label className="document-permission-row is-locked">
          <input type="checkbox" checked disabled readOnly />
          <span>You (parent) · always</span>
        </label>

        {sharing?.specialists.map(specialist => (
          <label
            key={specialist.id}
            className={`document-permission-row${specialist.required ? ' is-locked' : ''}`}
          >
            <input
              type="checkbox"
              checked={specialist.can_view}
              disabled={specialist.required}
              onChange={event => changePermission(specialist.id, event.target.checked)}
            />
            <span>
              {specialist.first_name} {specialist.last_name}
              {specialist.required
                ? ' · uploaded by'
                : specialist.specialist_type ? ` · ${specialist.specialist_type}` : ''}
            </span>
          </label>
        ))}
      </fieldset>

      {loading && (
        <p className="document-permission-feedback" role="status">
          Loading permissions...
        </p>
      )}

      {loadError && (
        <>
          <p className="document-permission-error" role="alert">{loadError}</p>
          <button type="button" className="document-permission-retry" onClick={retry}>
            Retry permissions
          </button>
        </>
      )}

      {sharing && sharing.specialists.length === 0 && (
        <p className="document-permission-note">No specialists linked to this child.</p>
      )}

      {saving && (
        <p className="document-permission-feedback" role="status">Saving permissions...</p>
      )}

      {!saving && currentFeedback && (
        <p
          className={currentFeedback.error ? 'document-permission-error' : 'document-permission-feedback'}
          role={currentFeedback.error ? 'alert' : 'status'}
        >
          {currentFeedback.message}
        </p>
      )}

      <p className="document-permission-note">
        Only linked specialists can be given access. Children cannot view documents.
      </p>
    </section>
  )
}
