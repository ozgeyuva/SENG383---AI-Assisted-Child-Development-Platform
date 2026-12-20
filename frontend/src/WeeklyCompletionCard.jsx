export default function WeeklyCompletionCard({ statistics, period = 'week' }) {
  const rate = statistics?.completionRate
  const value = !statistics ? '—' : rate === null ? 'N/A' : rate + '%'
  return <section className="statistics-metric" aria-label="Task Completion">
    <span>Task Completion</span>
    <strong>{value}</strong>
    <small>{statistics ? statistics.completedTasks + ' / ' + statistics.totalTasks + ' tasks completed' : (period === 'month' ? 'Monthly' : 'Weekly') + ' task completion'}</small>
    <span className="statistics-mini-ring" aria-hidden="true" style={{ '--completion': (rate ?? 0) + '%' }} />
  </section>
}
