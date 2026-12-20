import { useEffect, useId, useRef, useState } from 'react'
import { currentMonday, formatSummaryWeek, weekEnding } from './aiSummaryDates'
import sparkIcon from './assets/ai-summary-spark.svg'
import AiSummarySources from './AiSummarySources.jsx'
import AiReviewGuidance from './AiReviewGuidance.jsx'
import AiPersistedSuggestions from './AiPersistedSuggestions.jsx'
import AiTaskReview from './AiTaskReview.jsx'
import AiSummaryFeedback from './AiSummaryFeedback.jsx'
import './AiSummary.css'

const failureMessage = 'The AI summary could not be generated. Please try again.'
const summaryTimeoutMs = 20_000

function SummaryForm({ child, token, userId, onApplySuggestion, onSaveSuggestion, onDismissSuggestion }) {
  const headingId = useId()
  const weekId = useId()
  const helpId = useId()
  const reviewId = useId()
  const [weekStart, setWeekStart] = useState(currentMonday)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [canRetry, setCanRetry] = useState(false)
  const [saving, setSaving] = useState(false)
  const [taskReview, setTaskReview] = useState(null)
  const [taskNotice, setTaskNotice] = useState('')
  const draftVersion = useRef(0)
  const openerRef = useRef(null)
  const hadReview = useRef(false)
  const requestRef = useRef(null)
  const timeoutRef = useRef(null)

  useEffect(() => {
    if (taskReview) hadReview.current = true
    else if (hadReview.current) {
      openerRef.current?.focus()
      hadReview.current = false
    }
  }, [taskReview])

    async function dismissSuggestion(suggestion, { signal }) {
    const response = await fetch('/api/ai/suggestions/dismiss', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        child_id: child.id,
        week_start: result.weekStart,
        suggestion_id: suggestion.id,
      }),
      signal,
    })

    if (!response.ok) {
      throw new Error('Could not save dismissal')
    }

    return true
  }
  function openTaskReview(suggestion) {
    openerRef.current = document.activeElement
    draftVersion.current += 1
    setTaskNotice('')
    setTaskReview({ suggestion, version: draftVersion.current })
  }

  useEffect(() => () => {
    clearTimeout(timeoutRef.current)
    timeoutRef.current = null
    const request = requestRef.current
    requestRef.current = null
    request?.abort()
  }, [])

  function changeWeek(value) {
    clearTimeout(timeoutRef.current)
    timeoutRef.current = null
    const request = requestRef.current
    requestRef.current = null
    request?.abort()
    setWeekStart(value)
    setResult(null)
    setError('')
    setCanRetry(false)
    setSaving(false)
    setTaskReview(null)
    setTaskNotice('')
  }

  async function generate(event) {
    event.preventDefault()
    if (requestRef.current) return
    setResult(null)
    setError('')
    setCanRetry(false)
    setTaskReview(null)
    setTaskNotice('')

    if (!Number.isSafeInteger(child?.id) || child.id < 1 || !token) {
      setError('Select a child before generating a summary.')
      return
    }

    const weekEnd = weekEnding(weekStart)
    if (!weekEnd) {
      setError('Choose a Monday for the start of the week.')
      return
    }

    const controller = new AbortController()
    requestRef.current = controller
    setSaving(true)
    const timeoutId = setTimeout(() => {
      if (requestRef.current !== controller) return
      requestRef.current = null
      timeoutRef.current = null
      controller.abort()
      setSaving(false)
      setError(failureMessage)
      setCanRetry(true)
    }, summaryTimeoutMs)
    timeoutRef.current = timeoutId

    try {
      const response = await fetch('/api/ai/summaries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ child_id: child.id, week_start: weekStart }),
        signal: controller.signal,
        cache: 'no-store',
      })
      const data = await response.json().catch(() => null)
      if (controller.signal.aborted || requestRef.current !== controller) return

      if (!response.ok) {
        const message = typeof data?.error === 'string' ? data.error.trim() : ''
        setError(message || failureMessage)
        setCanRetry(response.status >= 500 || [408, 429].includes(response.status))
        return
      }

      if (data?.child_id !== child.id || data.week_start !== weekStart || data.week_end !== weekEnd) {
        throw new Error('Unexpected summary response')
      }

      if (data.status === 'no_records' && data.summary === null) {
        setResult({ status: 'no_records' })
        return
      }

      if (data.status !== 'ok' || data.summary?.ai_generated !== true ||
          typeof data.summary.text !== 'string' || !data.summary.text.trim()) {
        throw new Error('Unexpected summary response')
      }

      setResult({ status: 'ok', summary: data.summary, weekStart: data.week_start, weekEnd: data.week_end })
    } catch {
      if (!controller.signal.aborted && requestRef.current === controller) {
        setError(failureMessage)
        setCanRetry(true)
      }
    } finally {
      clearTimeout(timeoutId)
      if (requestRef.current === controller) {
        requestRef.current = null
        timeoutRef.current = null
        setSaving(false)
      }
    }
  }

  return (
    <div className="ai-summary-stack">
    <section className="ai-summary-card" aria-labelledby={headingId}>
      <header className="ai-summary-heading">
        <img src={sparkIcon} alt="" width="24" height="24" />
        <h2 id={headingId}>AI Summary</h2>
      </header>

      <p className="ai-summary-intro">
        Generate a weekly summary from the records you can access.
      </p>

      <form onSubmit={generate} aria-label="Generate a weekly AI summary" aria-busy={saving} aria-describedby={reviewId}>
        <p className="ai-summary-child">
          <span>Child</span>
          <strong>{child ? `${child.first_name} ${child.last_name || ''}`.trim() : 'Select a child'}</strong>
        </p>
        <label htmlFor={weekId}>Week starting</label>
        <input
          id={weekId}
          type="date"
          value={weekStart}
          onChange={event => changeWeek(event.target.value)}
          aria-describedby={helpId}
          aria-invalid={!!error && !weekEnding(weekStart)}
          required
        />
        <small id={helpId}>Select a Monday. The summary covers Monday to Sunday.</small>
        {weekEnding(weekStart) && result?.status !== 'ok' && (
          <p className="ai-summary-range">{formatSummaryWeek(weekStart)}</p>
        )}
        <button type="submit" disabled={saving || !child || !token}>
          {saving ? 'Generating...' : 'Generate Summary'}
        </button>
      </form>

      {result?.status !== 'ok' && <AiReviewGuidance id={reviewId} />}
      {saving && <p role="status">Generating your weekly summary...</p>}
      {error && (
        <div className="ai-summary-error">
          <p role="alert">{error}</p>
          {canRetry && <button type="button" onClick={generate}>Try Again</button>}
        </div>
      )}
      {result?.status === 'no_records' && (
        <p role="status">There are no records for this week yet.</p>
      )}
      {result?.status === 'ok' && (
        <div className="ai-summary-result">
          <div className="ai-summary-output" role="status" aria-describedby={reviewId}>
            <span className="ai-summary-badge">AI-generated</span>
            <p className="ai-summary-covered">
              <strong>Covered week</strong>
              <span>{formatSummaryWeek(result.weekStart)}</span>
            </p>
            <AiReviewGuidance id={reviewId} />
            <p className="ai-summary-text">{result.summary.text}</p>
            {typeof result.summary.disclaimer === 'string' && result.summary.disclaimer.trim() && (
              <p className="ai-summary-disclaimer">{result.summary.disclaimer}</p>
            )}
          </div>
          {Number.isSafeInteger(result.summary.id) && result.summary.id > 0 &&
            ['parent', 'specialist'].includes(result.summary.audience) && (
              <AiSummaryFeedback key={result.summary.id} summaryId={result.summary.id} token={token} />
          )}
          <AiSummarySources
            sources={result.summary.sources}
            childId={child.id}
            token={token}
            weekStart={result.weekStart}
            weekEnd={result.weekEnd}
          />
          {result.summary.audience === 'parent' && Array.isArray(result.summary.suggestions) && (
            <AiPersistedSuggestions
              parentId={userId ?? child.parent_id}
              childId={child.id}
              weekStart={result.weekStart}
              weekEnd={result.weekEnd}
              scopeKey={JSON.stringify([child.id, token, result.weekStart, result.weekEnd])}
              childName={child.first_name}
              suggestions={result.summary.suggestions}
              onApply={taskReview ? undefined : onApplySuggestion || openTaskReview}
              onSave={onSaveSuggestion}
                            onDismiss={onDismissSuggestion || dismissSuggestion}
            />
          )}
        </div>
      )}
      {taskNotice && <p role="status">{taskNotice}</p>}
    </section>
    {taskReview && result?.status === 'ok' && result.summary.audience === 'parent' && (
      <AiTaskReview
        key={taskReview.version}
        child={child}
        token={token}
        suggestion={taskReview.suggestion}
        onCancel={() => setTaskReview(null)}
        onCreated={() => {
          setTaskReview(null)
          setTaskNotice('Task assigned successfully. Status: Not Started.')
        }}
      />
    )}
    </div>
  )
}

export default function AiSummary({ child, token, ...actions }) {
  return <SummaryForm key={JSON.stringify([child?.id ?? null, token])} child={child} token={token} {...actions} />
}
