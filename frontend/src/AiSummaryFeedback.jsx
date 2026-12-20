import { useEffect, useRef, useState } from 'react'

const failureMessage = 'Could not save your feedback. Please try again.'
const timeoutMs = 20_000

export default function AiSummaryFeedback({ summaryId, token }) {
  const [rating, setRating] = useState('')
  const [pending, setPending] = useState('')
  const [error, setError] = useState(null)
  const requestRef = useRef(null)
  const timeoutRef = useRef(null)
  const attemptedRef = useRef('')

  useEffect(() => () => {
    clearTimeout(timeoutRef.current)
    requestRef.current?.abort()
  }, [])

  async function submit(nextRating) {
    if (requestRef.current || !token) return
    const controller = new AbortController()
    requestRef.current = controller
    attemptedRef.current = nextRating
    setPending(nextRating)
    setError(null)
    const timer = setTimeout(() => {
      if (requestRef.current !== controller) return
      requestRef.current = null
      timeoutRef.current = null
      controller.abort()
      setPending('')
      setError({ message: failureMessage, retryable: true })
    }, timeoutMs)
    timeoutRef.current = timer

    try {
      const response = await fetch(`/api/ai/summaries/${summaryId}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rating: nextRating }),
        cache: 'no-store',
        signal: controller.signal,
      })
      const data = await response.json().catch(() => null)
      if (controller.signal.aborted || requestRef.current !== controller) return

      if ([401, 403].includes(response.status)) {
        setError({
          message: response.status === 401
            ? 'Your session has expired. Sign in again to send feedback.'
            : 'This summary is no longer accessible. Generate a new summary.',
          retryable: false,
        })
        return
      }
      if (!response.ok || data?.feedback?.summary_id !== summaryId || data.feedback.rating !== nextRating) {
        throw new Error('Unexpected feedback response')
      }
      setRating(nextRating)
    } catch {
      if (!controller.signal.aborted && requestRef.current === controller) {
        setError({ message: failureMessage, retryable: true })
      }
    } finally {
      clearTimeout(timer)
      if (requestRef.current === controller) {
        requestRef.current = null
        timeoutRef.current = null
        setPending('')
      }
    }
  }

  return (
    <div className="ai-summary-feedback" role="group" aria-label="AI summary feedback" aria-busy={!!pending}>
      <div className="ai-feedback-actions">
        {['helpful', 'incorrect'].map(value => (
          <button
            key={value}
            type="button"
            className={`ai-feedback-${value}`}
            aria-pressed={rating === value}
            disabled={!!pending || !token}
            onClick={() => submit(value)}
          >
            {value === 'helpful' ? 'Helpful' : 'Incorrect'}
          </button>
        ))}
      </div>
      {pending && <p role="status">Saving feedback...</p>}
      {!pending && !error && rating && <p role="status">Feedback saved. Thank you.</p>}
      {error && (
        <div className="ai-summary-error">
          <p role="alert">{error.message}</p>
          {error.retryable && <button type="button" onClick={() => submit(attemptedRef.current)}>Try Again</button>}
        </div>
      )}
    </div>
  )
}
