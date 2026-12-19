import { useEffect, useRef, useState } from 'react'
import TaskIcon from './TaskIcon'
import './ChildTasks.css'

const dateKey = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
const parseDate = date => new Date(date + 'T12:00:00')
const dateLabel = date => parseDate(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
function completedTime(value) {
  if (!value) return ''
  const date = new Date(value.replace(' ', 'T') + (value.endsWith('Z') ? '' : 'Z'))
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

export default function ChildMyTasks({ user, token }) {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState(() => dateKey(new Date()))
  const [pendingId, setPendingId] = useState(null)
  const [pendingAction, setPendingAction] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const inFlight = useRef(false)
  const mutation = useRef(null)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/tasks/mine', {
          headers: { Authorization: 'Bearer ' + token }, signal: controller.signal,
        })
        const data = await response.json()
        if (!response.ok || !Array.isArray(data.tasks)) throw new Error('Could not load your tasks. Please try again.')
        if (!controller.signal.aborted) { setTasks(data.tasks); setLoading(false) }
      } catch {
        if (!controller.signal.aborted) { setError('Could not load your tasks. Please try again.'); setLoading(false) }
      }
    }
    load()
    return () => { controller.abort(); mutation.current?.abort() }
  }, [token, attempt])
  async function updateTask(task, action) {
    if (inFlight.current) return
    inFlight.current = true
    setPendingId(task.id)
    setPendingAction(action)
    setActionError(null)
    setAnnouncement('')
    const controller = new AbortController()
    mutation.current = controller
    try {
      const response = await fetch('/api/tasks/' + task.id + '/' + action, {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + token }, signal: controller.signal,
      })
      const data = await response.json()
      const expectedStatus = action === 'start' ? 'In Progress' : 'Completed'
      if (!response.ok || data.task?.id !== task.id || data.task?.status !== expectedStatus) {
        throw new Error('Task update failed')
      }
      if (!controller.signal.aborted) {
        setTasks(previous => previous.map(item => item.id === task.id ? data.task : item))
        setAnnouncement(task.title + (action === 'start' ? ' started. You can do it!' : ' completed. Well done!'))
      }
    } catch {
      if (!controller.signal.aborted) setActionError({ id: task.id, message: action === 'start' ? 'Could not start this task. Please try again.' : 'Could not save this task. Please try again.' })
    } finally {
      if (!controller.signal.aborted) { inFlight.current = false; setPendingId(null); setPendingAction(null) }
    }
  }
  const today = dateKey(new Date())
  const start = parseDate(selected)
  start.setDate(start.getDate() - (start.getDay() + 6) % 7)
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start)
    date.setDate(date.getDate() + index)
    const key = dateKey(date)
    const items = tasks.filter(task => task.due_date === key)
    return { key, date, total: items.length, completed: items.filter(task => task.status === 'Completed').length }
  })
  const visible = tasks.filter(task => task.due_date === selected)
  const completed = visible.filter(task => task.status === 'Completed').length
  const weekCompleted = days.reduce((sum, day) => sum + day.completed, 0)
  function changeWeek(direction) {
    const date = parseDate(selected)
    date.setDate(date.getDate() + direction * 7)
    setSelected(dateKey(date))
  }
  return (
    <section className="child-my-tasks" aria-label="My tasks">
      <div className="child-task-intro">
        <div><time dateTime={selected}>{dateLabel(selected)}</time>
          <h1>Hello, {user.first_name}!</h1>
          <p>{loading ? 'Let’s see what’s planned for you.' : error ? 'Your tasks could not be loaded.' :
            'You have ' + visible.length + (visible.length === 1 ? ' task ' : ' tasks ') + (selected === today ? 'today' : 'on this day') + '. You’ve finished ' + completed + ' of them.'}</p>
        </div>
        {!loading && !error && <div className="child-task-today">
          <div className="child-task-ring" style={{ '--progress': (visible.length ? completed / visible.length * 100 : 0) + '%' }}>
            <strong>{completed}/{visible.length}</strong>
          </div><strong>{selected === today ? 'Today’s' : 'Selected day’s'}<br />tasks</strong>
        </div>}
      </div>
      <aside className="child-task-note"><span><TaskIcon name="star" size={24} /></span><div>
        <h2>A note for you</h2><p>Choose “Start task” when you begin. Take your time, do your best, and choose “I did it!” when you finish a task.</p>
      </div></aside>
      <h2>{selected === today ? 'Today’s tasks' : 'Tasks for ' + dateLabel(selected)}</h2>
      {loading ? <p role="status">Loading your tasks...</p> : error ? <div role="alert">
        <p>{error}</p><button onClick={() => { setLoading(true); setError(''); setAttempt(value => value + 1) }}>Try again</button>
      </div> : <>
        {!visible.length && <p className="child-task-empty">{tasks.length ? 'No tasks due on this day. Choose another day or week below.' : 'No tasks assigned yet. Your tasks will appear here when your parent or specialist adds them.'}</p>}
        <ul className="child-task-cards">
          {visible.map(task => <li key={task.id} className={task.status === 'Completed' ? 'is-completed' : ''}>
            <span className={'child-task-symbol ' + (task.status === 'Completed' ? 'done' : '')}><TaskIcon name={task.status === 'Completed' ? 'check' : task.category === 'Academic' ? 'book' : 'star'} size={24} /></span>
            <div className="child-task-text"><h3>{task.title}</h3><p>{task.description}</p>
              <small>{task.category}</small>
              {task.status === 'Completed' && <strong className="child-task-completed-time">Completed{task.completed_at ? ' · ' + completedTime(task.completed_at) : ''}</strong>}
              {task.status === 'In Progress' && <small>In Progress</small>}
              {actionError?.id === task.id && <p role="alert">{actionError.message}</p>}
            </div>
            {task.status === 'Completed' ? <span className="child-task-done">Completed</span> :
              <div className="child-task-actions" aria-busy={pendingId === task.id}>
                {task.status === 'Not Started' && <button className="child-task-complete child-task-start" disabled={pendingId !== null} aria-label={'Start task — ' + task.title} onClick={() => updateTask(task, 'start')}>
                  {pendingId === task.id && pendingAction === 'start' ? 'Starting...' : 'Start task'}
                </button>}
                <button className="child-task-complete" disabled={pendingId !== null} aria-label={'I did it! — ' + task.title} onClick={() => updateTask(task, 'complete')}>
                  <TaskIcon name="check" size={18} />{pendingId === task.id && pendingAction === 'complete' ? 'Saving...' : 'I did it!'}
                </button>
              </div>}
          </li>)}
        </ul>
        <section className="child-task-week" aria-label="This week’s task progress">
          <header><h2>{days.some(day => day.key === today) ? 'This week' : 'Week’s progress'}</h2><span>You completed {weekCompleted} {weekCompleted === 1 ? 'task' : 'tasks'}!</span></header>
          <div className="child-week-tools"><button aria-label="Previous task week" onClick={() => changeWeek(-1)}>‹</button>
            <span>{days[0].key} – {days[6].key}</span><button aria-label="Next task week" onClick={() => changeWeek(1)}>›</button>
            <button onClick={() => setSelected(today)}>Today</button></div>
          <div className="child-week-days">{days.map(day => <button key={day.key} aria-label={day.key + ', ' + day.completed + ' of ' + day.total + ' tasks completed'} aria-pressed={selected === day.key} className={day.total > 0 && day.total === day.completed ? 'all-completed' : ''} onClick={() => setSelected(day.key)}>
            <span>{day.key === today ? 'Today' : day.date.toLocaleDateString('en-US', { weekday: 'short' })}</span>
            <TaskIcon name="star" size={24} /><strong>{day.completed}/{day.total}</strong>
          </button>)}</div><p>A coral star means you completed all your tasks that day.</p>
        </section>
      </>}
      <p className="child-task-announcement" role="status">{announcement}</p>
    </section>
  )
}
