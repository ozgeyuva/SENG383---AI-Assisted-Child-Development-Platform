import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import TaskStatusSummary, { StatusMetric } from '../src/TaskStatusSummary'
import StatisticsPage from '../src/StatisticsPage'
import { currentStatisticsWeek, statisticsWeek, statisticsDates } from '../src/statisticsWeek'
import { withHistory } from './helpers/statisticsHistory'

const statuses = [
  { status: 'Not Started', count: 1, percentage: 33 },
  { status: 'In Progress', count: 1, percentage: 33 },
  { status: 'Completed', count: 1, percentage: 33 },
]
const statistics = withHistory({ childId: 10, ...statisticsWeek(currentStatisticsWeek()), totalTasks: 3, completedTasks: 1, completionRate: 33, statuses,
  daily: statisticsDates(currentStatisticsWeek()).map((date, index) => ({ date, totalTasks: index === 0 ? 3 : 0, completedTasks: index === 0 ? 1 : 0, completionRate: index === 0 ? 33 : null })),
  categories: [{ category: 'Academic', totalTasks: 3, completedTasks: 1, completionRate: 33 }] })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('shows each status count and server percentage, while the donut uses exact count proportions', () => {
  render(<TaskStatusSummary statistics={statistics} />)
  for (const status of ['Completed', 'In Progress', 'Not Started']) {
    const row = screen.getByRole('listitem', { name: status })
    expect(within(row).getByText('1')).toBeInTheDocument()
    expect(within(row).getByText('33%')).toBeInTheDocument()
  }
  const donut = screen.getByRole('region', { name: 'Tasks Overview' }).querySelector('.statistics-status-donut')
  expect(parseFloat(donut.style.getPropertyValue('--completed-stop'))).toBeCloseTo(100 / 3, 8)
  expect(parseFloat(donut.style.getPropertyValue('--progress-stop'))).toBeCloseTo(200 / 3, 8)
  expect(within(donut).getByText('3')).toBeInTheDocument()
})

test('empty weeks retain zero counts with N/A percentages and a neutral ring', () => {
  render(<TaskStatusSummary statistics={{ totalTasks: 0, statuses: statuses.map(item => ({ ...item, count: 0, percentage: null })) }} />)
  expect(screen.getAllByText('N/A')).toHaveLength(3)
  expect(screen.getAllByText('0')).toHaveLength(4)
  expect(document.querySelector('.statistics-status-donut')).toHaveAttribute('data-empty', 'true')
})

test('summary cards show current counts and percentages without inventing previous-week comparisons', () => {
  render(<><StatusMetric statistics={statistics} status="In Progress" /><StatusMetric statistics={statistics} status="Not Started" /></>)
  for (const status of ['In Progress', 'Not Started']) {
    const card = screen.getByRole('region', { name: status })
    expect(within(card).getByText('1')).toBeInTheDocument()
    expect(within(card).getByText('33% of tasks')).toBeInTheDocument()
  }
})

test('unavailable data shows dashes rather than successful-empty counts', () => {
  render(<TaskStatusSummary statistics={null} />)
  expect(screen.queryByText('0')).not.toBeInTheDocument()
  expect(screen.queryByText('N/A')).not.toBeInTheDocument()
})

test.each(['missing status', 'duplicate status', 'unknown status', 'wrong total', 'wrong completed count', 'fractional percentage'])('rejects malformed distributions: %s', async type => {
  const bad = structuredClone(statistics)
  if (type === 'missing status') bad.statuses.pop()
  if (type === 'duplicate status') bad.statuses[0].status = 'Completed'
  if (type === 'unknown status') bad.statuses[0].status = 'Unknown'
  if (type === 'wrong total') bad.statuses[0].count = 2
  if (type === 'wrong completed count') { bad.statuses[0].count = 0; bad.statuses[2].count = 2 }
  if (type === 'fractional percentage') bad.statuses[0].percentage = 33.33
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ statistics: bad }) }))
  render(<StatisticsPage child={{ id: 10, first_name: 'Theo' }} token="token" />)
  await screen.findByRole('alert')
  expect(within(screen.getByRole('region', { name: 'Tasks Overview' })).queryByText('33%')).not.toBeInTheDocument()
})
