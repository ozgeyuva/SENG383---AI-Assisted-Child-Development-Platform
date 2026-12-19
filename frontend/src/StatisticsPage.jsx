import { useState } from 'react'
import TaskIcon from './TaskIcon'
import useWeeklyStatistics from './useWeeklyStatistics'
import { currentStatisticsWeek, moveStatisticsWeek, statisticsWeek, statisticsWeekLabel } from './statisticsWeek'
import './Statistics.css'

function UnavailablePanel({ title, className = '', children }) {
  return <section className={'statistics-panel ' + className} aria-label={title}>
    <h2>{title}</h2>
    <div className="statistics-unavailable">{children || 'No data available.'}</div>
  </section>
}

export default function StatisticsPage({ child, token, childPicker }) {
  const [weekStart, setWeekStart] = useState(currentStatisticsWeek)
  const { statistics, loading, error, retry } = useWeeklyStatistics(child?.id, weekStart, token)
  const previous = moveStatisticsWeek(weekStart, -1)
  const next = moveStatisticsWeek(weekStart, 1)
  return <section className="statistics-page" aria-label="Child statistics">
    <header className="statistics-heading">
      <div><small>Statistics</small><h1>{child ? child.first_name + '’s Progress' : 'Statistics'}</h1>
        <p>View {childPicker ? 'task' : 'your child’s task'} completion rates and progress over time.</p>
      </div>
      <div className="statistics-toolbar">
        <div className="statistics-week-control">
          <button type="button" aria-label="Previous statistics week" disabled={!previous} onClick={() => setWeekStart(previous)}>‹</button>
          <label className="statistics-week-picker"><span>{statisticsWeekLabel(weekStart)}</span>
            <input type="date" aria-label="Select statistics week" value={weekStart} min="0001-01-01" max="9999-12-26"
              onChange={event => { const week = statisticsWeek(event.target.value); if (week) setWeekStart(week.weekStart) }} />
          </label>
          <button type="button" aria-label="Next statistics week" disabled={!next} onClick={() => setWeekStart(next)}>›</button>
        </div>
        <div className="statistics-period" aria-label="Statistics period"><button type="button" aria-pressed="true">Week</button><button type="button" disabled>Month</button></div>
        <span className="statistics-notification" aria-label="Notifications"><TaskIcon name="bell" /><i /></span>
      </div>
    </header>
    {childPicker}
    {!child ? <p className="statistics-message">Select a child to view statistics.</p> : <>
      {loading && <p role="status" className="statistics-message">Loading statistics...</p>}
      {error && <div className="statistics-message" role="alert"><p>{error}</p><button type="button" className="secondary-button" onClick={retry}>Retry statistics</button></div>}
      {!loading && !error && statistics && <p className="sr-only" role="status">Statistics loaded for {child.first_name}, {statisticsWeekLabel(weekStart)}.</p>}
      <div className="statistics-summary" aria-busy={loading}>
        <section className="statistics-metric" aria-label="Task Completion"><span>Task Completion</span><strong>—</strong><small>Weekly task completion</small><span className="statistics-mini-ring" aria-hidden="true" /></section>
        <section className="statistics-metric" aria-label="Completed Tasks"><span>Completed Tasks</span><strong>{statistics?.completedTasks ?? '—'}</strong><small>Tasks due this week</small><span className="statistics-metric-icon"><TaskIcon name="chart" size={28} /></span></section>
        <section className="statistics-metric" aria-label="In Progress"><span>In Progress</span><strong>—</strong><small>No status breakdown available.</small><span className="statistics-dots" aria-hidden="true" /></section>
        <section className="statistics-metric" aria-label="Not Started"><span>Not Started</span><strong>—</strong><small>No status breakdown available.</small><span className="statistics-dots unstarted" aria-hidden="true" /></section>
      </div>
      <div className="statistics-panels">
        <UnavailablePanel title="Completion Rate by Subject" className="statistics-subjects">No category statistics available.</UnavailablePanel>
        <UnavailablePanel title="Weekly Completion Trend" className="statistics-trend">No weekly trend data available.</UnavailablePanel>
        <UnavailablePanel title="Tasks Overview" className="statistics-overview">No status breakdown available.</UnavailablePanel>
        <UnavailablePanel title="Weekly Progress by Day" className="statistics-daily">No daily statistics available.</UnavailablePanel>
      </div>
    </>}
  </section>
}
