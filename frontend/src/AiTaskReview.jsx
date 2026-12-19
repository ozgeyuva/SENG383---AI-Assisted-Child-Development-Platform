import { useEffect, useId, useRef } from 'react'
import TaskForm from './TaskForm.jsx'
import './AiTaskReview.css'

export default function AiTaskReview({ child, token, suggestion, onCancel, onCreated }) {
  const headingId = useId()
  const headingRef = useRef(null)

  useEffect(() => { headingRef.current?.focus() }, [])

  return (
    <section className="ai-task-review" aria-labelledby={headingId}>
      <h3 id={headingId} ref={headingRef} tabIndex={-1}>Review suggested task</h3>
      <p>
        Review and edit the details for {child.first_name}. Choose a valid category and due date,
        then confirm to assign the task.
      </p>
      <TaskForm
        childId={child.id}
        token={token}
        initialValues={{ title: suggestion.title, description: suggestion.explanation, category: suggestion.category, due_date: '' }}
        submitLabel="Confirm and assign task"
        onCancel={onCancel}
        onCreated={onCreated}
      />
    </section>
  )
}
