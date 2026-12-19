import { useChildSelection } from './ChildSelectionContext'
import ChildTaskPanel from './ChildTaskPanel'
import './Tasks.css'

function ChildTasksPage({ onBack, token }) {
  const { selectedChild } = useChildSelection()

  if (!selectedChild) {
    return (
      <section className="srs-task-content">
        <p>Please select a child first.</p>
        <button
          type="button"
          className="secondary-button"
          onClick={onBack}
        >
          Back to Dashboard
        </button>
      </section>
    )
  }

  return (
    <section className="srs-task-content">
      <header className="srs-page-heading">
        <small>Tasks</small>
        <h1>{selectedChild.first_name}’s Tasks</h1>
        <p>
          View all tasks assigned to your child, track progress,
          and create new tasks.
        </p>

        <button
          type="button"
          className="srs-back sr-only"
          onClick={onBack}
        >
          Back to Dashboard
        </button>
      </header>

      <ChildTaskPanel
        key={JSON.stringify([selectedChild.id, token])}
        child={selectedChild}
        token={token}
      />
    </section>
  )
}

export default ChildTasksPage