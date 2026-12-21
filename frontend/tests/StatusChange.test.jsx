import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { StatusChange } from '../src/TaskStatusSummary'
import StatisticsPage from '../src/StatisticsPage'
import { currentStatisticsWeek, statisticsWeek, statisticsDates } from '../src/statisticsWeek'
import { withHistory } from './helpers/statisticsHistory'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
test.each([[3, '+3 from last week'], [-2, '-2 from last week'], [0, '0 from last week'], [null, 'N/A from last week']])('renders signed count change %s', (change, label) => {
  render(<StatusChange statistics={{ comparison: { statuses: [{ status: 'Completed', change }] } }} status="Completed" />)
  expect(screen.getByText(label)).toBeInTheDocument()
})
test('loading and errors do not invent a zero change or an N/A dataset', () => {
  render(<StatusChange statistics={null} status="Completed" />)
  expect(screen.getByText('—')).toBeInTheDocument()
  expect(screen.queryByText('0 from last week')).not.toBeInTheDocument()
})
test.each(['missing status', 'wrong dates', 'wrong current', 'wrong previous total', 'wrong change', 'fractional change'])('rejects malformed comparisons: %s', async type => {
  const week = currentStatisticsWeek()
  const statistics = withHistory({ childId: 10, ...statisticsWeek(week), totalTasks: 0, completedTasks: 0, completionRate: null,
    categories: [], statuses: ['Not Started', 'In Progress', 'Completed'].map(status => ({ status, count: 0, percentage: null })),
    daily: statisticsDates(week).map(date => ({ date, totalTasks: 0, completedTasks: 0, completionRate: null })) })
  if (type === 'missing status') statistics.comparison.statuses.pop()
  if (type === 'wrong dates') statistics.comparison.weekStart = week
  if (type === 'wrong current') statistics.comparison.statuses[0].currentCount = 1
  if (type === 'wrong previous total') Object.assign(statistics.comparison.statuses[0], { previousCount: 1, change: -1 })
  if (type === 'wrong change') statistics.comparison.statuses[0].change = -1
  if (type === 'fractional change') statistics.comparison.statuses[0].change = .5
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ statistics }) }))
  render(<StatisticsPage child={{ id: 10, first_name: 'Theo' }} token="token" />)
  await screen.findByRole('alert')
  expect(screen.queryByText('0 from last week')).not.toBeInTheDocument()
})
