import TaskIcon from './TaskIcon'

function countTasks(tasks) {
  return {
    total: tasks.length,
    completed: tasks.filter((task) => task.status === 'Completed').length,
    progress: tasks.filter((task) => task.status === 'In Progress').length,
    pending: tasks.filter((task) => task.status === 'Not Started').length,
  }
}

export function TaskDonut({ tasks }) {
  const counts = countTasks(tasks)
  const complete = counts.total ? (counts.completed / counts.total) * 100 : 0
  const progress = counts.total ? (counts.progress / counts.total) * 100 : 0
  return (
    <section className="srs-card srs-statistics" aria-label="Task statistics">
      <h2>Task Statistics</h2>
      <div className="srs-statistics-body">
        <div
          className="srs-donut"
          role="img"
          aria-label={`${counts.total} tasks, ${counts.completed} completed, ${counts.progress} in progress, ${counts.pending} not started`}
          style={{
            background: `conic-gradient(#268779 0 ${complete}%, #c95025 ${complete}% ${complete + progress}%, #fa9980 ${complete + progress}% 100%)`,
          }}
        >
          <div>
            <strong>{counts.total}</strong>
            <span>tasks</span>
          </div>
        </div>
        <ul>
          {[
            ['Completed', counts.completed],
            ['In Progress', counts.progress],
            ['Not Started', counts.pending],
          ].map(([label, count]) => (
            <li key={label}>
              <i data-status={label} />
              {label}
              <b>{count}</b>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export default function TaskSummary({ tasks }) {
  const counts = countTasks(tasks)
  const percentage = counts.total
    ? Math.round((counts.completed / counts.total) * 100)
    : 0
  return (
    <div className="srs-summary" aria-label="Task overview">
      {[
        ['Total Tasks', counts.total, 'for this period', 'total'],
        [
          'Completed',
          counts.completed,
          `${percentage}% completion rate`,
          'complete',
        ],
        ['In Progress', counts.progress, 'keep going!', 'progress'],
        ['Not Started', counts.pending, 'needs attention', 'pending'],
      ].map(([label, count, detail, style]) => (
        <section className="srs-card" key={label}>
          <span>{label}</span>
          <strong>{count}</strong>
          <small>{detail}</small>
          <div className={`srs-summary-symbol ${style}`} aria-hidden="true">
            {style === 'total' ? (
              <TaskIcon name="calendar" size={27} />
            ) : (
              <span />
            )}
          </div>
        </section>
      ))}
    </div>
  )
}
