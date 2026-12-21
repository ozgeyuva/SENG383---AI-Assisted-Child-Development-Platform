const order = ['Completed', 'In Progress', 'Not Started']
const percentageText = item => !item ? '—' : item.percentage === null ? 'N/A' : item.percentage + '%'

export function StatusChange({ statistics, status, period = 'week' }) {
  const item = statistics?.comparison?.statuses.find(item => item.status === status)
  return <small>{!item ? '—' : item.change === null ? 'N/A from last ' + period :
    (item.change > 0 ? '+' : '') + item.change + ' from last ' + period}</small>
}

export function StatusMetric({ statistics, status, period = 'week' }) {
  const item = statistics?.statuses.find(item => item.status === status)
  return <section className="statistics-metric" aria-label={status}>
    <span>{status}</span><strong>{item?.count ?? '—'}</strong>
    <StatusChange statistics={statistics} status={status} period={period} />
    <span className={'statistics-dots' + (status === 'Not Started' ? ' unstarted' : '')} aria-hidden="true" />
  </section>
}

export default function TaskStatusSummary({ statistics }) {
  const total = statistics?.totalTasks ?? 0
  const completed = statistics?.statuses.find(item => item.status === 'Completed')?.count ?? 0
  const inProgress = statistics?.statuses.find(item => item.status === 'In Progress')?.count ?? 0
  return <section className="statistics-panel statistics-overview" aria-label="Tasks Overview">
    <h2>Tasks Overview</h2>
    <div className="statistics-status-layout">
      <div className="statistics-status-donut" data-empty={!total} style={{
        '--completed-stop': (total ? completed / total * 100 : 0) + '%',
        '--progress-stop': (total ? (completed + inProgress) / total * 100 : 0) + '%',
      }}>
        <div className="statistics-status-center"><strong>{statistics?.totalTasks ?? '—'}</strong><small>total tasks</small></div>
      </div>
      <ul className="statistics-status-legend">{order.map(status => {
        const item = statistics?.statuses.find(item => item.status === status)
        return <li key={status} aria-label={status}>
          <span className="statistics-status-dot" data-status={status} aria-hidden="true" />
          <span>{status}</span><strong>{item?.count ?? '—'}</strong><span>{percentageText(item)}</span>
        </li>
      })}</ul>
    </div>
  </section>
}
