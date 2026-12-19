import { useState } from 'react'
import TaskForm from './TaskForm'
import TaskList from './TaskList'
import TaskSummary, { TaskDonut } from './TaskSummary'
import TaskIcon from './TaskIcon'
import useTaskData from './useTaskData'
import './Tasks.css'

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function ChildTaskPanel({ child, token }) {
  const [version, setVersion] = useState(0)
  const { tasks, loading, error, retry } = useTaskData(child.id, token, version)
  const [period, setPeriod] = useState('Week')
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()))
  const reference = selectedDate || dateKey(new Date())
  const start = new Date(`${reference}T12:00:00`)
  if (period === 'Week')
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  else start.setDate(1)
  const end = new Date(start)
  if (period === 'Week') end.setDate(end.getDate() + 6)
  else end.setMonth(end.getMonth() + 1, 0)
  const visible = tasks.filter(
    (task) => task.due_date >= dateKey(start) && task.due_date <= dateKey(end),
  )
  const shortDate = (date) =>
    date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  function move(direction) {
    const date = new Date(start)
    if (period === 'Week') date.setDate(date.getDate() + direction * 7)
    else date.setMonth(date.getMonth() + direction)
    setSelectedDate(dateKey(date))
  }

  return (
    <div className="srs-task-workspace">
      <div className="srs-period-tools">
        <div className="srs-range">
          <button
            type="button"
            aria-label="Previous task period"
            onClick={() => move(-1)}
          >
            ‹
          </button>
          <span>
            {shortDate(start)} – {shortDate(end)}, {end.getFullYear()}
          </span>
          <button
            type="button"
            aria-label="Next task period"
            onClick={() => move(1)}
          >
            ›
          </button>
        </div>
        <div className="srs-period-toggle">
          {['Week', 'Month'].map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === period}
              onClick={() => setPeriod(value)}
            >
              {value}
            </button>
          ))}
        </div>
        <span className="srs-notification" aria-label="Notifications">
          <TaskIcon name="bell" />
          <i />
        </span>
      </div>
      <TaskSummary tasks={visible} />
      <div className="child-tasks-layout">
        <section className="srs-card srs-list-card">
          <h2>Task List</h2>
          {loading ? (
            <p role="status">Loading tasks...</p>
          ) : error ? (
            <div>
              <p className="form-error" role="alert">
                {error}
              </p>
              <button className="secondary-button" onClick={retry}>
                Retry Tasks
              </button>
            </div>
          ) : (
            <TaskList key={version} tasks={visible}
              emptyMessage={tasks.length ? 'No tasks due in the selected ' + period.toLowerCase() + '. Use the date arrows to view another period.' : undefined} />
          )}
        </section>
        <div className="srs-task-aside">
          <aside className="srs-card srs-assignment">
            <h2>Assign a New Task</h2>
            <TaskForm
              key={JSON.stringify([child.id, token])}
              childId={child.id}
              token={token}
              onCreated={(task) => {
                setSelectedDate(task.due_date)
                setVersion((previous) => previous + 1)
              }}
            />
          </aside>
          <TaskDonut tasks={visible} />
        </div>
      </div>
    </div>
  )
}

export default ChildTaskPanel
