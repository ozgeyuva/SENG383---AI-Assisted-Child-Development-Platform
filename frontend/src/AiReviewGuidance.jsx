import { useId } from 'react'

export default function AiReviewGuidance({ id }) {
  const headingId = useId()

  return (
    <section className="ai-review-guidance" id={id} aria-labelledby={headingId}>
      <h3 id={headingId}>For information only</h3>
      <p>
        Human review is required. AI summaries may contain mistakes.
        Review the source records before using this summary.
      </p>
      <p>
        This summary does not provide diagnoses, treatment recommendations
        or autonomous decisions. Decisions remain with the parent or a qualified specialist.
      </p>
    </section>
  )
}
