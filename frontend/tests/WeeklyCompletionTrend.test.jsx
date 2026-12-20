import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import WeeklyCompletionTrend from '../src/WeeklyCompletionTrend'
import StatisticsPage from '../src/StatisticsPage'
import { currentStatisticsWeek, statisticsWeek, statisticsDates } from '../src/statisticsWeek'
import { withHistory } from './helpers/statisticsHistory'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const trend = [
  { weekStart: '2025-12-08', weekEnd: '2025-12-14', totalTasks: 2, completedTasks: 1, completionRate: 50 },
  { weekStart: '2025-12-15', weekEnd: '2025-12-21', totalTasks: 1, completedTasks: 0, completionRate: 0 },
  { weekStart: '2025-12-22', weekEnd: '2025-12-28', totalTasks: 0, completedTasks: 0, completionRate: null },
  { weekStart: '2025-12-29', weekEnd: '2026-01-04', totalTasks: 8, completedTasks: 1, completionRate: 13 },
  { weekStart: '2026-01-05', weekEnd: '2026-01-11', totalTasks: 1, completedTasks: 1, completionRate: 100 },
]
test('renders five chronological labels, actual zero/rounded rates, N/A and a highlighted selected week', () => {
  render(<WeeklyCompletionTrend statistics={{ trend }} />)
  const chart = screen.getByRole('img', { name: 'Weekly task completion trend' })
  expect(within(chart).getByText('Dec 8')).toBeInTheDocument()
  expect(within(chart).getByText('Jan 5')).toHaveAttribute('data-selected', 'true')
  expect(within(chart).getByText('13%')).toBeInTheDocument()
  expect(within(chart).getByText('N/A')).toBeInTheDocument()
  expect(chart.querySelectorAll('.statistics-trend-bar')).toHaveLength(4)
  expect(chart.querySelector('.statistics-trend-bar[data-selected="true"]')).toHaveAttribute('height', '180')
  expect(within(screen.getByRole('list', { name: 'Weekly completion details' })).getAllByRole('listitem')).toHaveLength(5)
})
test('unavailable earlier history and empty weeks show no fabricated bars', () => {
  render(<WeeklyCompletionTrend statistics={{ trend: [
    ...Array(4).fill({ weekStart: null, weekEnd: null, totalTasks: null, completedTasks: null, completionRate: null }),
    { weekStart: '0001-01-01', weekEnd: '0001-01-07', totalTasks: 0, completedTasks: 0, completionRate: null },
  ] }} />)
  const chart = screen.getByRole('img', { name: 'Weekly task completion trend' })
  expect(chart.querySelectorAll('.statistics-trend-bar')).toHaveLength(0)
  expect(within(chart).getAllByText('N/A')).toHaveLength(5)
})
test('errors/loading clear the previous chart rather than claiming empty history', () => {
  const view = render(<WeeklyCompletionTrend statistics={{ trend }} />)
  view.rerender(<WeeklyCompletionTrend statistics={null} />)
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(screen.getByText('Weekly trend statistics are unavailable.')).toBeInTheDocument()
})
test.each(['missing week', 'wrong order', 'wrong range', 'wrong selected totals', 'invalid empty rate', 'forged unavailable week'])('rejects malformed history: %s', async type => {
  const week = currentStatisticsWeek()
  const statistics = withHistory({ childId: 10, ...statisticsWeek(week), totalTasks: 0, completedTasks: 0, completionRate: null,
    categories: [], statuses: ['Not Started', 'In Progress', 'Completed'].map(status => ({ status, count: 0, percentage: null })),
    daily: statisticsDates(week).map(date => ({ date, totalTasks: 0, completedTasks: 0, completionRate: null })) })
  if (type === 'missing week') statistics.trend.pop()
  if (type === 'wrong order') statistics.trend.reverse()
  if (type === 'wrong range') statistics.trend[0].weekEnd = week
  if (type === 'wrong selected totals') Object.assign(statistics.trend[4], { totalTasks: 1, completionRate: 0 })
  if (type === 'invalid empty rate') statistics.trend[0].completionRate = 0
  if (type === 'forged unavailable week') statistics.trend[0] = { weekStart: null, weekEnd: null, totalTasks: null, completedTasks: null, completionRate: null }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ statistics }) }))
  render(<StatisticsPage child={{ id: 10, first_name: 'Theo' }} token="token" />)
  await screen.findByRole('alert')
  expect(screen.queryByRole('img', { name: 'Weekly task completion trend' })).not.toBeInTheDocument()
})
