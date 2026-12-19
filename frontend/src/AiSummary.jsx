import { useEffect, useId, useRef, useState } from 'react'
import { currentMonday, formatSummaryWeek, weekEnding } from './aiSummaryDates'
import sparkIcon from './assets/ai-summary-spark.svg'
import AiSummarySources from './AiSummarySources.jsx'
import AiReviewGuidance from './AiReviewGuidance.jsx'
import './AiSummary.css'

const failureMessage = 'The AI summary could not be generated. Please try again.'

function SummaryForm({ child, token }) {
  const headingId = useId()
  const weekId = useId()
  const helpId = useId()
  const reviewId = useId()
  const [weekStart, setWeekStart] = useState(currentMonday)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [canRetry, setCanRetry] = useState(false)
  const [saving, setSaving] = useState(false)
  const requestRef = useRef(null)

  useEffect(() => () => {
    requestRef.current?.abort()
    requestRef.current = null
  }, [])

  function changeWeek(value) {
    requestRef.current?.abort()
    requestRef.current = null
    setWeekStart(value)
    setResult(null)
    setError('')
    setCanRetry(false)
    setSaving(false)
  }

  async function generate(event) {
    event.preventDefault()
    if (requestRef.current) return
    setResult(null)
    setError('')
    setCanRetry(false)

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
        setError(typeof data?.error === 'string' ? data.error : failureMessage)
        setCanRetry(response.status >= 500)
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
      if (requestRef.current === controller) {
        requestRef.current = null
        setSaving(false)
      }
    }
  }

  return (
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
          <AiSummarySources
            sources={result.summary.sources}
            childId={child.id}
            token={token}
            weekStart={result.weekStart}
            weekEnd={result.weekEnd}
          />
        </div>
      )}
    </section>
  )
}

export default function AiSummary({ child, token }) {
  return <SummaryForm key={JSON.stringify([child?.id ?? null, token])} child={child} token={token} />
}
