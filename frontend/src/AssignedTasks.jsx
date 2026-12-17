import { useEffect, useState } from 'react'
import TaskForm from './TaskForm'
import TaskIcon from './TaskIcon'
import './Tasks.css'

function dateText(value) {
  if (!value) return '—'
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(
    'en-US',
    { month: 'short', day: 'numeric', year: 'numeric' },
  )
}

export default function AssignedTasks({
  children,
  token,
  user,
  initialChildId,
  newEntry = false,
  onPageChange,
}) {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [query, setQuery] = useState('')
  const [childFilter, setChildFilter] = useState(
    initialChildId ? String(initialChildId) : '',
  )
  const [status, setStatus] = useState('')
  const [order, setOrder] = useState('newest')
  const [formOpen, setFormOpen] = useState(newEntry)
  const [formChildId, setFormChildId] = useState(
    initialChildId ? String(initialChildId) : String(children[0]?.id || ''),
  )
  const [detail, setDetail] = useState(null)

  useEffect(() => {
    onPageChange?.(formOpen ? 'New Entry' : 'Assigned Tasks')
  }, [formOpen, onPageChange])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const groups = await Promise.all(
          children.map(async (child) => {
            const response = await fetch(`/api/tasks?childId=${child.id}`, {
              headers: { Authorization: `Bearer ${token}` },
              signal: controller.signal,
            })
            const data = await response.json()
            if (!response.ok || !Array.isArray(data.tasks))
              throw new Error(data.error || 'Could not load tasks.')
            return data.tasks.map((task) => ({ ...task, child }))
          }),
        )
        if (!controller.signal.aborted) {
          setTasks(groups.flat())
          setLoading(false)
          setError('')
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setTasks([])
          setError(error.message || 'Could not load tasks.')
          setLoading(false)
        }
      }
    }
    load()
    return () => controller.abort()
  }, [children, token, version])

  function reload() {
    setLoading(true)
    setError('')
    setVersion((previous) => previous + 1)
  }
  const visible = tasks
    .filter(
      (task) =>
        (!childFilter ||
          String(task.child_id || task.child.id) === childFilter) &&
        (!status || task.status === status) &&
        `${task.title} ${task.child.first_name} ${task.child.last_name}`
          .toLowerCase()
          .includes(query.toLowerCase().trim()),
    )
    .sort((a, b) =>
      order === 'due' ? a.due_date.localeCompare(b.due_date) : b.id - a.id,
    )
  const formChild = children.find((child) => String(child.id) === formChildId)

  if (detail)
    return (
      <div className="srs-specialist-tasks">
        <header className="srs-page-heading">
          <small>SPECIALIST</small>
          <h1>Task Program</h1>
          <p>Review the task, its instructions, and each child’s progress.</p>
        </header>
        <button className="srs-text-button" onClick={() => setDetail(null)}>
          ‹ Back to Assigned Tasks
        </button>
        <section className="srs-card srs-detail-title">
          <span className="srs-status" data-status={detail.status}>
            {detail.status}
          </span>
          <h2>{detail.title}</h2>
          <p>{detail.description}</p>
        </section>
        <div className="srs-detail-grid">
          <div>
            <section className="srs-card">
              <h2>Program overview</h2>
              <dl className="srs-overview">
                <div>
                  <dt>Entry date</dt>
                  <dd>{dateText(detail.created_at)}</dd>
                </div>
                <div>
                  <dt>Entry type</dt>
                  <dd>Task</dd>
                </div>
                <div>
                  <dt>Development area</dt>
                  <dd>{detail.category}</dd>
                </div>
                <div>
                  <dt>Due date</dt>
                  <dd>{dateText(detail.due_date)}</dd>
                </div>
              </dl>
            </section>
            <section className="srs-card">
              <h2>What to do</h2>
              <p className="srs-instructions">{detail.description}</p>
            </section>
            <section className="srs-card">
              <h2>Assigned children</h2>
              <div className="srs-detail-child">
                <b>
                  {detail.child.first_name} {detail.child.last_name}
                </b>
                <span className="srs-status" data-status={detail.status}>
                  {detail.status}
                </span>
              </div>
              <small>Progress is tracked separately for each child.</small>
            </section>
          </div>
          <aside>
            <section className="srs-card">
              <h2>Task status</h2>
              <span className="srs-status" data-status={detail.status}>
                {detail.status}
              </span>
              <p>
                <b>
                  Assigned by {user?.first_name} {user?.last_name}
                </b>
              </p>
              <small>
                Created {dateText(detail.created_at)}
                <br />
                Due {dateText(detail.due_date)}
              </small>
            </section>
            <section className="srs-card">
              <h2>Shared with</h2>
              <p className="srs-shared">
                <TaskIcon name="check" />
                Parents / Guardians
              </p>
            </section>
            <section className="srs-card">
              <h2>Activity</h2>
              <b>Task assigned</b>
              <p>{dateText(detail.created_at)}</p>
              {detail.completed_at && (
                <>
                  <b>Task completed</b>
                  <p>{dateText(detail.completed_at)}</p>
                </>
              )}
            </section>
          </aside>
        </div>
      </div>
    )

  if (formOpen)
    return (
      <div className="srs-specialist-tasks srs-new-entry-page">
        <header className="srs-page-heading">
          <small>SPECIALIST</small>
          <h1>New Entry</h1>
          <p>Add a task and instructions to support a child’s development.</p>
        </header>
        <button className="srs-text-button" onClick={() => setFormOpen(false)}>
          ‹ Back to Assigned Tasks
        </button>
        <section className="srs-card srs-new-entry-card">
          {formChild ? (
            <TaskForm
              key={formChild.id}
              childId={formChild.id}
              token={token}
              entryPage
              onCreated={() => {
                reload()
                setChildFilter(formChildId)
                setFormOpen(false)
              }}
            >
              <div className="srs-select-children">
                <h2>Select child</h2>
                <label>
                  Assign to child
                  <select
                    aria-label="Assign to child"
                    value={formChildId}
                    onChange={(event) => setFormChildId(event.target.value)}
                  >
                    {children.map((child) => (
                      <option key={child.id} value={child.id}>
                        {child.first_name} {child.last_name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="srs-entry-children">
                  {children.map((child) => (
                    <button
                      type="button"
                      key={child.id}
                      aria-pressed={String(child.id) === formChildId}
                      onClick={() => setFormChildId(String(child.id))}
                    >
                      <span className="srs-avatar">
                        {child.first_name[0]}
                        {child.last_name[0]}
                      </span>
                      <span>
                        <b>
                          {child.first_name} {child.last_name}
                        </b>
                        <small>Grade {child.grade || '—'}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </TaskForm>
          ) : (
            <p>No children linked to your account yet.</p>
          )}
        </section>
      </div>
    )

  return (
    <div className="srs-specialist-tasks">
      <header className="srs-page-heading">
        <small>SPECIALIST</small>
        <h1>Assigned Tasks</h1>
        <p>Track every task you have assigned across all children.</p>
        <button
          className="primary-button srs-new-entry"
          disabled={!children.length}
          onClick={() => setFormOpen(true)}
        >
          <TaskIcon name="plus" size={16} />
          New Entry
        </button>
      </header>
      <div className="srs-assigned-tools">
        <label className="srs-search">
          <TaskIcon name="search" />
          <input
            aria-label="Search tasks or children"
            placeholder="Search tasks or children"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          aria-label="Filter tasks by child"
          value={childFilter}
          onChange={(event) => setChildFilter(event.target.value)}
        >
          <option value="">All children</option>
          {children.map((child) => (
            <option key={child.id} value={child.id}>
              {child.first_name} {child.last_name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter tasks by status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="">All statuses</option>
          {['Not Started', 'In Progress', 'Completed'].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <select
          aria-label="Sort tasks"
          value={order}
          onChange={(event) => setOrder(event.target.value)}
        >
          <option value="newest">Newest first</option>
          <option value="due">Due date</option>
        </select>
      </div>
      <div className="srs-assigned-summary">
        <span>
          <b>{tasks.length}</b>assigned programs
        </span>
        <span>
          <b>{new Set(tasks.map((task) => task.child.id)).size}</b>children
          included
        </span>
        <span>
          <b>{tasks.filter((task) => task.status === 'In Progress').length}</b>
          in progress
        </span>
        <span>
          <b>{tasks.filter((task) => task.status === 'Completed').length}</b>
          completed
        </span>
      </div>
      <section className="srs-card srs-assigned-table">
        <h2>Tasks across all children</h2>
        {loading ? (
          <p role="status">Loading tasks...</p>
        ) : error ? (
          <div>
            <p role="alert" className="form-error">
              {error}
            </p>
            <button className="secondary-button" onClick={reload}>
              Retry Tasks
            </button>
          </div>
        ) : (
          <>
            <div className="srs-assigned-head">
              <span>TASK / PROGRAM</span>
              <span>CHILDREN</span>
              <span>DUE DATE</span>
              <span>STATUS</span>
              <span />
            </div>
            {!visible.length && (
              <p>
                {tasks.length
                  ? 'No tasks match your filters.'
                  : 'No tasks assigned yet. Use the form to assign the first task.'}
              </p>
            )}
            <ul>
              {visible.map((task) => (
                <li key={`${task.child.id}-${task.id}`}>
                  <button
                    className="srs-assigned-row"
                    onClick={() => setDetail(task)}
                  >
                    <span>
                      <h3>{task.title}</h3>
                      <small>{task.description}</small>
                    </span>
                    <span>
                      {task.child.first_name} {task.child.last_name}
                    </span>
                    <time dateTime={task.due_date}>
                      {dateText(task.due_date)}
                    </time>
                    <span>
                      <span className="srs-status" data-status={task.status}>
                        {task.status}
                      </span>
                    </span>
                    <span aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>
            <small>Select a task to open its program and details.</small>
          </>
        )}
      </section>
    </div>
  )
}
