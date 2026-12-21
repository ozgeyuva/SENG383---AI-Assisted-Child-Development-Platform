import { useId } from 'react'
import { statisticsWeekLabel } from './statisticsWeek'
import { statisticsMonthLabel } from './statisticsMonth'

const rate = week => week.completionRate === null ? 'N/A' : week.completionRate + '%'
const dateLabel = date => !date ? '—' : new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export default function WeeklyCompletionTrend({ statistics, period = 'week' }) {
  const titleId = useId()
  const descriptionId = useId()
  const monthly = period === 'month'
  const heading = (monthly ? 'Monthly' : 'Weekly') + ' Completion Trend'
  const startKey = monthly ? 'monthStart' : 'weekStart'
  const rangeLabel = start => monthly ? statisticsMonthLabel(start.slice(0, 7)) : statisticsWeekLabel(start)
  const shortLabel = start => monthly && start ? new Date(start + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) : dateLabel(start)
  return <section className="statistics-panel statistics-trend" aria-label={heading}>
    <h2>{heading}</h2>
    {!statistics ? <div className="statistics-unavailable">{monthly ? 'Monthly' : 'Weekly'} trend statistics are unavailable.</div> : <>
      <svg className="statistics-trend-chart" viewBox="0 0 240 248" role="img" aria-labelledby={titleId} aria-describedby={descriptionId}>
        <title id={titleId}>{monthly ? 'Monthly' : 'Weekly'} task completion trend</title>
        <desc id={descriptionId}>The selected {period} and four preceding {period}s. The selected {period} is green; empty or unavailable periods are N/A.</desc>
        {[100, 75, 50, 25, 0].map(value => <g key={value}>
          <line x1="32" x2="226" y1={204 - value * 1.8} y2={204 - value * 1.8} className="statistics-daily-grid" />
          <text x="0" y={208 - value * 1.8} className="statistics-trend-axis">{value}%</text>
        </g>)}
        {statistics.trend.map((week, index) => <g key={index} data-selected={index === 4}>
          {week.completionRate !== null && <rect className="statistics-trend-bar" data-selected={index === 4} x={33 + index * 40} y={204 - week.completionRate * 1.8} width="22" height={week.completionRate * 1.8} rx="3">
            <title>{rangeLabel(week[startKey])}: {week.completedTasks} / {week.totalTasks} tasks completed ({rate(week)})</title>
          </rect>}
          <text x={44 + index * 40} y={week.completionRate === null ? 194 : 196 - week.completionRate * 1.8} textAnchor="middle" className="statistics-trend-value" data-selected={index === 4}>{rate(week)}</text>
          <text x={44 + index * 40} y="232" textAnchor="middle" className="statistics-trend-axis" data-selected={index === 4}>{shortLabel(week[startKey])}</text>
        </g>)}
      </svg>
      <ul className="sr-only" aria-label={(monthly ? 'Monthly' : 'Weekly') + ' completion details'}>{statistics.trend.map((week, index) => <li key={index}>
        {week[startKey] ? rangeLabel(week[startKey]) + ': ' + week.completedTasks + ' / ' + week.totalTasks + ' tasks completed (' + rate(week) + ')' : 'Earlier ' + period + ' unavailable (N/A)'}
      </li>)}</ul>
    </>}
  </section>
}
