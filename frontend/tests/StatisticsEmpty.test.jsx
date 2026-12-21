import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import StatisticsPage from '../src/StatisticsPage'
import { currentStatisticsWeek, statisticsWeek, statisticsDates } from '../src/statisticsWeek'
import { withHistory } from './helpers/statisticsHistory'

const child = { id: 10, first_name: 'Theo' }
const week = currentStatisticsWeek()
const metric = (category, totalTasks, completedTasks, completionRate) => ({ category, totalTasks, completedTasks, completionRate })
const mixed = () => withHistory({ childId: 10, ...statisticsWeek(week), totalTasks: 4, completedTasks: 2, completionRate: 50, categories: [
  metric('Academic', 2, 1, 50), metric('Extracurricular', 0, 0, null), metric('Health', 1, 0, 0), metric('Language', 1, 1, 100),
] , daily: statisticsDates(week).map((date, index) => ({ date, totalTasks: index === 0 ? 4 : 0, completedTasks: index === 0 ? 2 : 0, completionRate: index === 0 ? 50 : null })),
  statuses: [{ status: 'Not Started', count: 1, percentage: 25 }, { status: 'In Progress', count: 1, percentage: 25 }, { status: 'Completed', count: 2, percentage: 50 }] })
const empty = () => withHistory({ ...mixed(), totalTasks: 0, completedTasks: 0, completionRate: null,
  categories: mixed().categories.map(item => metric(item.category, 0, 0, null)),
  daily: mixed().daily.map(item => ({ ...item, totalTasks: 0, completedTasks: 0, completionRate: null })),
  statuses: mixed().statuses.map(item => ({ ...item, count: 0, percentage: null })) })
const ok = statistics => ({ ok: true, json: async () => ({ statistics }) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('empty categories show N/A, unfinished tasks show 0%, and dynamic labels remain visible', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok(mixed())))
  render(<StatisticsPage child={child} token="token" />)
  const panel = screen.getByRole('region', { name: 'Completion Rate by Subject' })
  const academic = await within(panel).findByRole('listitem', { name: 'Academic' })
  expect(within(academic).getByText('50%')).toBeInTheDocument()
  const absent = within(panel).getByRole('listitem', { name: 'Extracurricular' })
  expect(within(absent).getByText('N/A')).toBeInTheDocument()
  expect(within(absent).queryByRole('progressbar')).not.toBeInTheDocument()
  const health = within(panel).getByRole('listitem', { name: 'Health' })
  expect(within(health).getByText('0%')).toBeInTheDocument()
  expect(within(health).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  expect(within(within(panel).getByRole('listitem', { name: 'Language' })).getByText('100%')).toBeInTheDocument()
})

test('N/A appears only after a confirmed empty response, for both week and categories', async () => {
  let finish
  vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { finish = resolve })))
  render(<StatisticsPage child={child} token="token" />)
  expect(screen.getByRole('status')).toHaveTextContent('Loading statistics...')
  expect(screen.queryByText('N/A')).not.toBeInTheDocument()
  finish(ok(empty()))
  expect(await within(screen.getByRole('region', { name: 'Task Completion' })).findByText('N/A')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Completion Rate by Subject' })).getAllByText('N/A')).toHaveLength(4)
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Task Completion' })).queryByText('0%')).not.toBeInTheDocument()
})

test('access errors do not become N/A; retry shows the new dataset without old category rates', async () => {
  const response = mixed()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok(response))
    .mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Access denied' }) })
    .mockResolvedValueOnce(ok({ ...empty(), ...statisticsWeek(week), childId: 11 })))
  const view = render(<StatisticsPage child={child} token="token" />)
  await screen.findByRole('progressbar', { name: 'Academic completion' })
  view.rerender(<StatisticsPage child={{ id: 11, first_name: 'Emma' }} token="token" />)
  await screen.findByRole('alert')
  expect(screen.queryByText('N/A')).not.toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Retry statistics' }))
  expect(await within(screen.getByRole('region', { name: 'Task Completion' })).findByText('N/A')).toBeInTheDocument()
})

test.each(['missing categories', 'invalid empty rate', 'duplicate label', 'mismatched totals'])('rejects malformed category data: %s', async type => {
  const statistics = mixed()
  if (type === 'missing categories') delete statistics.categories
  if (type === 'invalid empty rate') statistics.categories[1].completionRate = 0
  if (type === 'duplicate label') statistics.categories[1].category = 'Academic'
  if (type === 'mismatched totals') statistics.categories[0].totalTasks = 3
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok(statistics)))
  render(<StatisticsPage child={child} token="token" />)
  await screen.findByRole('alert')
  expect(screen.queryByText('N/A')).not.toBeInTheDocument()
})
