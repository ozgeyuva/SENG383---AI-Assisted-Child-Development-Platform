import { useChildSelection } from './ChildSelectionContext'
import ChildTaskPanel from './ChildTaskPanel'
import TaskSidebar from './TaskSidebar'
import ChildSelector from './ChildSelector'
import './Tasks.css'

function ChildTasksPage({ onBack, token, user, onLogout }) {
  const { selectedChild } = useChildSelection()

  if (!selectedChild) {
    return (
      <main className="dashboard">
        <p>Please select a child first.</p>
        <button
          type="button"
          className="secondary-button"
          onClick={onBack}
        >
          Back to Dashboard
        </button>
      </main>
    )
  }

  return (
    <main className="srs-task-shell">
      <TaskSidebar user={user} child={selectedChild} childPicker={<ChildSelector token={token} />} onLogout={onLogout}
        onNavigate={{ Dashboard: onBack, Programs: onBack, Tasks: () => window.scrollTo(0, 0) }} />
      <div className="srs-task-content">
        <header className="srs-page-heading"><small>Tasks</small>
          <h1>{selectedChild.first_name}’s Tasks</h1>
          <p>View all tasks assigned to your child, track progress, and create new tasks.</p>
          <button className="srs-back sr-only" onClick={onBack}>Back to Dashboard</button>
        </header>
        <ChildTaskPanel key={JSON.stringify([selectedChild.id, token])} child={selectedChild} token={token} />
      </div>
    </main>
  )
}

export default ChildTasksPage
