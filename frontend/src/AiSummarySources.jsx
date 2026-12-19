import { useEffect, useId, useRef, useState } from 'react'
import DocumentDetails from './DocumentDetails'
import { sourceFields, sourceReferences, sourceRequest } from './aiSummarySourceUtils'

const unavailableMessage = 'This source is no longer available or you do not have access to it.'
const failureMessage = 'Could not load this source. Please try again.'

function SourceRecord({ source, childId, token, weekStart, weekEnd, targetId, onClose }) {
  const panelRef = useRef(null)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const request = sourceRequest(source.type, childId, weekStart, weekEnd)
  const url = request?.url
  const collection = request?.collection
  const sourceId = source.id
  const sourceType = source.type
  const loading = result?.attempt !== attempt

  useEffect(() => { panelRef.current?.focus() }, [])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      if (!url || !token) return
      try {
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          cache: 'no-store',
        })
        const data = await response.json().catch(() => null)
        if (controller.signal.aborted) return
        if (!response.ok) {
          setResult({
            attempt,
            error: response.status === 401
              ? 'Your session has expired. Please log in again.'
              : [403, 404].includes(response.status) ? unavailableMessage : failureMessage,
            canRetry: response.status >= 500,
          })
          return
        }
        if (!Array.isArray(data?.[collection])) throw new Error('Invalid source response')
        const record = data[collection].find(item => item?.id === sourceId)
        if (!record) {
          setResult({ attempt, error: unavailableMessage })
          return
        }
        // The list endpoint checks the current user's access for this child.
        // Reject contradictory child metadata before showing any record fields.
        if (record.child_id != null && record.child_id !== childId) {
          throw new Error('Mismatched source child')
        }
        if (sourceType === 'document' && typeof record.original_name !== 'string') {
          throw new Error('Invalid document response')
        }
        setResult({ attempt, record })
      } catch {
        if (!controller.signal.aborted) setResult({ attempt, error: failureMessage, canRetry: true })
      }
    }
    load()
    return () => controller.abort()
  }, [url, collection, sourceId, sourceType, childId, token, attempt])

  return (
    <section className="ai-source-record" id={targetId} ref={panelRef} tabIndex={-1} aria-label="Source record">
      <div className="ai-source-record-top">
        <h4>{source.label}</h4>
        <button type="button" onClick={onClose}>Close source</button>
      </div>
      {loading ? <p role="status">Loading source record...</p> : result.error ? (
        <div className="ai-summary-error">
          <p role="alert">{result.error}</p>
          {result.canRetry && <button type="button" onClick={() => setAttempt(value => value + 1)}>Try Again</button>}
        </div>
      ) : source.type === 'document' ? (
        <DocumentDetails
          key={JSON.stringify([childId, source.id, token])}
          document={result.record}
          childId={childId}
          token={token}
          canManageSharing={false}
        />
      ) : (
        <>
          <h5>{typeof result.record.title === 'string' ? result.record.title : source.label}</h5>
          <dl>
            {sourceFields(source.type, result.record).map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
          <p className="ai-source-current">Current record. It may have changed since the summary was generated.</p>
        </>
      )}
    </section>
  )
}

function SourcesList({ sources, childId, token, weekStart, weekEnd }) {
  const prefix = `ai-source-${useId().replace(/:/g, '')}`
  const headingId = `${prefix}-heading`
  const openerRef = useRef(null)
  const [selection, setSelection] = useState(null)
  const references = sourceReferences(sources, weekStart, weekEnd)
  const active = references.sources.find(source => source.key === selection?.key)
  const available = Number.isSafeInteger(childId) && childId > 0 && !!token

  function close() {
    setSelection(null)
    openerRef.current?.focus()
  }

  return (
    <section className="ai-summary-sources" aria-labelledby={headingId}>
      <h3 id={headingId}>Sources used</h3>
      {!available || references.unavailable ? <p>Some source references are unavailable.</p> : null}
      {available && references.sources.length > 0 ? (
        <ul>
          {references.sources.map(source => (
            <li key={source.key}>
              <a
                href={`#${prefix}-${source.type}-${source.id}`}
                onClick={event => {
                  event.preventDefault()
                  openerRef.current = event.currentTarget
                  setSelection(previous => ({ key: source.key, version: (previous?.version || 0) + 1 }))
                }}
                aria-expanded={active?.key === source.key}
              >
                {source.title}
              </a>
              <small>{source.label} · <time dateTime={source.date}>{source.date}</time></small>
            </li>
          ))}
        </ul>
      ) : !references.unavailable && available ? <p>No source references were returned.</p> : null}
      {available && active && (
        <SourceRecord
          key={`${active.key}:${selection.version}`}
          source={active}
          childId={childId}
          token={token}
          weekStart={weekStart}
          weekEnd={weekEnd}
          targetId={`${prefix}-${active.type}-${active.id}`}
          onClose={close}
        />
      )}
    </section>
  )
}

export default function AiSummarySources(props) {
  return <SourcesList key={JSON.stringify([props.childId, props.token, props.weekStart, props.weekEnd])} {...props} />
}
