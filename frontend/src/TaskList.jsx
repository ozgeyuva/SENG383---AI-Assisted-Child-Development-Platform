import { useState } from 'react'
import useTaskData from './useTaskData'
import TaskIcon from './TaskIcon'
import completionTime from './taskCompletionTime'

const statusClasses = {
  'Not Started': 'task-not-started',
  'In Progress': 'task-in-progress',
  Completed: 'task-completed',
}

function formatDate(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  })
}

function TaskList({ childId, token, tasks: suppliedTasks, emptyMessage }) {
  const loaded = useTaskData(childId, token, 0, suppliedTasks === undefined)
  const tasks = suppliedTasks ?? loaded.tasks
  const loading = suppliedTasks === undefined && loaded.loading
  const error = suppliedTasks === undefined && loaded.error
  const [filter, setFilter] = useState('All')

  if (loading) return <p role="status">Loading tasks...</p>
  if (error) return <div>
    <p className="form-error" role="alert">{error}</p>
    <button type="button" className="secondary-button" onClick={loaded.retry}>Retry Tasks</button>
  </div>
  if (!tasks.length) return <p>{emptyMessage || 'No tasks assigned yet. Use the form to assign the first task.'}</p>

  const visible = tasks.filter(task => filter === 'All' || task.status === filter)
  const groups = Object.groupBy(visible, task => task.due_date)

  return (
    <div className="task-list">
      <div className="task-filters" role="group" aria-label="Filter tasks by status">
        {['All', 'Not Started', 'In Progress', 'Completed'].map(status => (
          <button key={status} type="button" className="secondary-button"
            aria-label={`${status} (${status === 'All' ? tasks.length : tasks.filter(task => task.status === status).length})`}
            aria-pressed={filter === status} onClick={() => setFilter(status)}>
            {status === 'Not Started' ? 'To Do' : status} ({status === 'All' ? tasks.length : tasks.filter(task => task.status === status).length})
          </button>
        ))}
      </div>
      {!visible.length && <p>No {filter.toLowerCase()} tasks.</p>}
      {Object.entries(groups).sort(([a], [b]) => a.localeCompare(b)).map(([date, items]) => (
        <section className="task-day" key={date} aria-label={`Tasks due ${date}`}>
          <h3><time dateTime={date}>{formatDate(date)}</time><span>{items.length} {items.length === 1 ? 'task' : 'tasks'}</span></h3>
          <ul>
            {items.map(task => <li key={task.id} className="task-row">
              <span className={`srs-task-check ${task.status === 'Completed' ? 'is-complete' : ''}`} aria-hidden="true">
                {task.status === 'Completed' && <TaskIcon name="check" size={18} />}
              </span>
              <div className="srs-task-copy">
                <div className="task-row-heading"><h4>{task.title}</h4><span className="task-category" data-category={task.category}>{task.category}</span></div>
                <p className="task-description">{task.description}</p>
              </div>
              <div className="srs-task-meta">
                <span className={`task-badge ${statusClasses[task.status] || ''}`}>{task.status}</span>
                {task.status === 'Completed' && task.completed_at && (
                  <small className="task-completion-time">Completed {completionTime(task.completed_at)}</small>
                )}
              </div>
            </li>)}
          </ul>
        </section>
      ))}
    </div>
  )
}

export default TaskList
