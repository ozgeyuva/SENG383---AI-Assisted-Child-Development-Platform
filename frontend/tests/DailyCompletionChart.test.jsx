import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import DailyCompletionChart from '../src/DailyCompletionChart'
import StatisticsPage from '../src/StatisticsPage'
import { currentStatisticsWeek, statisticsWeek, statisticsDates } from '../src/statisticsWeek'
import { withHistory } from './helpers/statisticsHistory'

const chartData = { totalTasks: 13, daily: [
  { date: '2025-12-29', totalTasks: 1, completedTasks: 1, completionRate: 100 },
  { date: '2025-12-30', totalTasks: 2, completedTasks: 1, completionRate: 50 },
  { date: '2025-12-31', totalTasks: 0, completedTasks: 0, completionRate: null },
  { date: '2026-01-01', totalTasks: 1, completedTasks: 0, completionRate: 0 },
  { date: '2026-01-02', totalTasks: 8, completedTasks: 1, completionRate: 13 },
  { date: '2026-01-03', totalTasks: 0, completedTasks: 0, completionRate: null },
  { date: '2026-01-04', totalTasks: 1, completedTasks: 1, completionRate: 100 },
] }
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('renders SRS date labels, zero/full/rounded rates and separate line segments around empty days', () => {
  render(<DailyCompletionChart statistics={chartData} />)
  const chart = screen.getByRole('img', { name: 'Daily task completion chart' })
  expect(within(chart).getByText('Mon 29')).toBeInTheDocument()
  expect(within(chart).getByText('Sun 4')).toBeInTheDocument()
  expect(within(chart).getByText('13%')).toBeInTheDocument()
  expect(chart.querySelectorAll('.statistics-daily-point')).toHaveLength(5)
  expect(chart.querySelectorAll('.statistics-daily-line')).toHaveLength(2)
  expect(chart.querySelectorAll('.statistics-daily-area')).toHaveLength(2)
  expect(within(chart).getAllByText('N/A')).toHaveLength(2)
  const details = screen.getByRole('list', { name: 'Daily completion details' })
  expect(within(details).getAllByRole('listitem')).toHaveLength(7)
  expect(within(details).getByText(/Thursday, Jan 1, 2026: 0 \/ 1 tasks completed \(0%\)/)).toBeInTheDocument()
})

test('empty weeks show N/A and no fabricated zero-percent dots or lines', () => {
  render(<DailyCompletionChart statistics={{ totalTasks: 0, daily: chartData.daily.map(day => ({ ...day, totalTasks: 0, completedTasks: 0, completionRate: null })) }} />)
  const chart = screen.getByRole('img', { name: 'Daily task completion chart' })
  expect(chart.querySelectorAll('.statistics-daily-point,.statistics-daily-line')).toHaveLength(0)
  expect(within(chart).getAllByText('N/A')).toHaveLength(7)
  expect(screen.getByText('No tasks due this week.')).toBeInTheDocument()
})

test('loading or error state does not retain chart points or claim an empty week', () => {
  const view = render(<DailyCompletionChart statistics={chartData} />)
  view.rerender(<DailyCompletionChart statistics={null} />)
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(screen.getByText('Daily statistics are unavailable.')).toBeInTheDocument()
  expect(screen.queryByText('No tasks due this week.')).not.toBeInTheDocument()
})

test.each(['missing dates', 'wrong order', 'wrong total', 'invalid empty rate', 'wrong week'])('rejects malformed daily responses: %s', async type => {
  const week = currentStatisticsWeek()
  const daily = statisticsDates(week).map(date => ({ date, totalTasks: 0, completedTasks: 0, completionRate: null }))
  if (type === 'missing dates') daily.pop()
  if (type === 'wrong order') [daily[0], daily[1]] = [daily[1], daily[0]]
  if (type === 'wrong total') daily[0] = { ...daily[0], totalTasks: 1, completionRate: 0 }
  if (type === 'invalid empty rate') daily[0].completionRate = 0
  if (type === 'wrong week') daily[0].date = '2000-01-03'
  const statistics = withHistory({ childId: 10, ...statisticsWeek(week), totalTasks: 0, completedTasks: 0, completionRate: null,
    categories: [], statuses: ['Not Started', 'In Progress', 'Completed'].map(status => ({ status, count: 0, percentage: null })), daily })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ statistics }) }))
  render(<StatisticsPage child={{ id: 10, first_name: 'Theo' }} token="token" />)
  await screen.findByRole('alert')
  expect(screen.queryByRole('img', { name: 'Daily task completion chart' })).not.toBeInTheDocument()
})
