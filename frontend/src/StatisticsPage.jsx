import { useState } from 'react'
import TaskIcon from './TaskIcon'
import useWeeklyStatistics from './useWeeklyStatistics'
import WeeklyCompletionCard from './WeeklyCompletionCard'
import CategoryCompletion from './CategoryCompletion'
import TaskStatusSummary, { StatusMetric, StatusChange } from './TaskStatusSummary'
import DailyCompletionChart from './DailyCompletionChart'
import WeeklyCompletionTrend from './WeeklyCompletionTrend'
import { moveStatisticsWeek, statisticsWeek, statisticsWeekLabel } from './statisticsWeek'
import { currentStatisticsDate, statisticsMonth, statisticsMonthLabel, moveStatisticsMonth } from './statisticsMonth'
import './Statistics.css'

export default function StatisticsPage({ child, token, childPicker }) {
  const [selection, setSelection] = useState(currentStatisticsDate)
  const [period, setPeriod] = useState('week')
  const monthly = period === 'month'
  const weekStart = statisticsWeek(selection)?.weekStart
  const month = selection.slice(0, 7)
  const periodLabel = monthly ? statisticsMonthLabel(month) : statisticsWeekLabel(weekStart)
  const { statistics, loading, error, retry } = useWeeklyStatistics(child?.id, monthly ? month : weekStart, token, period)
  const previous = monthly ? moveStatisticsMonth(month, -1) : moveStatisticsWeek(weekStart, -1)
  const next = monthly ? moveStatisticsMonth(month, 1) : moveStatisticsWeek(weekStart, 1)
  const navigate = value => setSelection(monthly ? value + '-01' : value)
  return <section className="statistics-page" aria-label="Child statistics">
    <header className="statistics-heading">
      <div><small>Statistics</small><h1>{child ? child.first_name + '’s Progress' : 'Statistics'}</h1>
        <p>View {childPicker ? 'task' : 'your child’s task'} completion rates and progress over time.</p>
      </div>
      <div className="statistics-toolbar">
        <div className="statistics-week-control">
          <button type="button" aria-label={'Previous statistics ' + period} disabled={!previous} onClick={() => navigate(previous)}>‹</button>
          <label className="statistics-week-picker"><span>{periodLabel}</span>
            <input type={monthly ? 'month' : 'date'} aria-label={'Select statistics ' + period} value={monthly ? month : weekStart} min={monthly ? '0001-01' : '0001-01-01'} max={monthly ? '9999-12' : '9999-12-26'}
              onChange={event => {
                if (monthly ? statisticsMonth(event.target.value) : statisticsWeek(event.target.value)) {
                  setSelection(monthly ? event.target.value + '-01' : event.target.value)
                }
              }} />
          </label>
          <button type="button" aria-label={'Next statistics ' + period} disabled={!next} onClick={() => navigate(next)}>›</button>
        </div>
        <div className="statistics-period" aria-label="Statistics period">{['week', 'month'].map(value => <button type="button" key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>{value === 'week' ? 'Week' : 'Month'}</button>)}</div>
        <span className="statistics-notification" aria-label="Notifications"><TaskIcon name="bell" /><i /></span>
      </div>
    </header>
    {childPicker}
    {!child ? <p className="statistics-message">Select a child to view statistics.</p> : <>
      {loading && <p role="status" className="statistics-message">Loading statistics...</p>}
      {error && <div className="statistics-message" role="alert"><p>{error}</p><button type="button" className="secondary-button" onClick={retry}>Retry statistics</button></div>}
      {!loading && !error && statistics && <p className="sr-only" role="status">Statistics loaded for {child.first_name}, {periodLabel}.</p>}
      <div className="statistics-summary" aria-busy={loading}>
        <WeeklyCompletionCard statistics={statistics} period={period} />
        <section className="statistics-metric" aria-label="Completed Tasks"><span>Completed Tasks</span><strong>{statistics?.completedTasks ?? '—'}</strong><StatusChange statistics={statistics} status="Completed" period={period} /><span className="statistics-metric-icon"><TaskIcon name="chart" size={28} /></span></section>
        <StatusMetric statistics={statistics} status="In Progress" period={period} />
        <StatusMetric statistics={statistics} status="Not Started" period={period} />
      </div>
      <div className="statistics-panels">
        <CategoryCompletion statistics={statistics} />
        <WeeklyCompletionTrend statistics={statistics} period={period} />
        <TaskStatusSummary statistics={statistics} />
        <DailyCompletionChart statistics={statistics} period={period} />
      </div>
    </>}
  </section>
}
