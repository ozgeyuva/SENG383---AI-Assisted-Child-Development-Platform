import { useId } from 'react'

function label(value, full = false) {
  const date = new Date(value + 'T00:00:00Z')
  return full ? date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', year: 'numeric', day: 'numeric', timeZone: 'UTC' }) :
    date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }) + ' ' + date.getUTCDate()
}
const rate = day => day.completionRate === null ? 'N/A' : day.completionRate + '%'

export default function DailyCompletionChart({ statistics }) {
  const titleId = useId()
  const descriptionId = useId()
  const days = statistics?.daily ?? []
  const points = days.map((day, index) => day.completionRate === null ? null : {
    x: 40 + index * 68, y: 120 - day.completionRate * .9, day,
  })
  // Separate contiguous runs so empty days never become zero-valued points or interpolated progress.
  const segments = []
  let run = []
  for (const point of points) {
    if (point) run.push(point)
    else if (run.length) { segments.push(run); run = [] }
  }
  if (run.length) segments.push(run)
  return <section className="statistics-panel statistics-daily" aria-label="Weekly Progress by Day">
    <h2>Weekly Progress by Day</h2>
    {!statistics ? <div className="statistics-unavailable">Daily statistics are unavailable.</div> : <>
      <svg className="statistics-daily-chart" viewBox="0 0 480 154" role="img" aria-labelledby={titleId} aria-describedby={descriptionId}>
        <title id={titleId}>Daily task completion chart</title>
        <desc id={descriptionId}>Completion rates of tasks due each day. Days without tasks are N/A and are not connected by a line.</desc>
        {[100, 75, 50, 25, 0].map(value => <g key={value}>
          <line x1="40" x2="448" y1={120 - value * .9} y2={120 - value * .9} className="statistics-daily-grid" />
          <text x="2" y={124 - value * .9} className="statistics-daily-axis">{value}%</text>
        </g>)}
        {segments.filter(segment => segment.length > 1).map(segment => {
          const coordinates = segment.map(point => point.x + ',' + point.y).join(' L ')
          return <g key={segment[0].day.date}>
            <path d={'M ' + segment[0].x + ',120 L ' + coordinates + ' L ' + segment.at(-1).x + ',120 Z'} className="statistics-daily-area" />
            <path d={'M ' + coordinates} className="statistics-daily-line" />
          </g>
        })}
        {days.map((day, index) => <g key={day.date}>
          <text x={40 + index * 68} y="144" textAnchor="middle" className="statistics-daily-axis">{label(day.date)}</text>
          {points[index] ? <>
            <text x={points[index].x} y={points[index].y - 10} textAnchor="middle" className="statistics-daily-axis">{rate(day)}</text>
            <circle cx={points[index].x} cy={points[index].y} r="3.4" className="statistics-daily-point">
              <title>{label(day.date, true)}: {day.completedTasks} / {day.totalTasks} tasks completed ({rate(day)})</title>
            </circle>
          </> : <text x={40 + index * 68} y="110" textAnchor="middle" className="statistics-daily-axis">N/A</text>}
        </g>)}
      </svg>
      {days.some(day => day.completionRate === null) && <p className="statistics-daily-note">{statistics.totalTasks === 0 ? 'No tasks due this week.' : 'N/A means no tasks are due on that day.'}</p>}
      <ul className="sr-only" aria-label="Daily completion details">{days.map(day => <li key={day.date}>
        {label(day.date, true)}: {day.completedTasks} / {day.totalTasks} tasks completed ({rate(day)})
      </li>)}</ul>
    </>}
  </section>
}
