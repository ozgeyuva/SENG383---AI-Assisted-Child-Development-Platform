import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import StatisticsPage from '../src/StatisticsPage'
import { statisticsWeek, statisticsDates } from '../src/statisticsWeek'
import { statisticsMonth, statisticsMonthDates, moveStatisticsMonth } from '../src/statisticsMonth'
import { withHistory } from './helpers/statisticsHistory'

const child = { id: 10, first_name: 'Theo' }
const ok = statistics => ({ ok: true, json: async () => ({ statistics }) })
function weekly(url) {
  const params = new URL(url, 'http://test').searchParams
  const start = params.get('weekStart')
  return withHistory({ childId: Number(params.get('childId')), ...statisticsWeek(start), totalTasks: 1, completedTasks: 1, completionRate: 100,
    categories: [{ category: 'Academic', totalTasks: 1, completedTasks: 1, completionRate: 100 }],
    statuses: ['Not Started', 'In Progress', 'Completed'].map(status => ({ status, count: status === 'Completed' ? 1 : 0, percentage: status === 'Completed' ? 100 : 0 })),
    daily: statisticsDates(start).map((date, index) => ({ date, totalTasks: index ? 0 : 1, completedTasks: index ? 0 : 1, completionRate: index ? null : 100 })) })
}
function monthly(url) {
  const params = new URL(url, 'http://test').searchParams
  const month = params.get('month')
  const range = statisticsMonth(month)
  const dates = statisticsMonthDates(month)
  const previous = moveStatisticsMonth(month, -1)
  return { childId: Number(params.get('childId')), ...range, totalTasks: 3, completedTasks: 2, completionRate: 67,
    categories: [{ category: 'Academic', totalTasks: 3, completedTasks: 2, completionRate: 67 }],
    statuses: [{ status: 'Not Started', count: 1, percentage: 33 }, { status: 'In Progress', count: 0, percentage: 0 }, { status: 'Completed', count: 2, percentage: 67 }],
    daily: dates.map((date, index) => ({ date, totalTasks: index === 0 ? 2 : index === dates.length - 1 ? 1 : 0,
      completedTasks: index === 0 || index === dates.length - 1 ? 1 : 0, completionRate: index === 0 ? 50 : index === dates.length - 1 ? 100 : null })),
    trend: Array.from({ length: 5 }, (_, index) => {
      const value = moveStatisticsMonth(month, index - 4)
      return value ? { ...statisticsMonth(value), totalTasks: index === 4 ? 3 : 0, completedTasks: index === 4 ? 2 : 0, completionRate: index === 4 ? 67 : null } :
        { monthStart: null, monthEnd: null, totalTasks: null, completedTasks: null, completionRate: null }
    }),
    comparison: { ...(previous ? statisticsMonth(previous) : { monthStart: null, monthEnd: null }), statuses: [
      { status: 'Not Started', currentCount: 1, previousCount: previous ? 0 : null, change: previous ? 1 : null },
      { status: 'In Progress', currentCount: 0, previousCount: previous ? 0 : null, change: previous ? 0 : null },
      { status: 'Completed', currentCount: 2, previousCount: previous ? 0 : null, change: previous ? 2 : null },
    ] },
  }
}
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const response = url => ok(url.startsWith('/api/statistics/monthly') ? monthly(url) : weekly(url))

test('Month uses the selected calendar date, leap-month days and monthly labels throughout', async () => {
  const fetch = vi.fn(async url => response(url))
  vi.stubGlobal('fetch', fetch)
  render(<StatisticsPage child={child} token="token" />)
  await within(screen.getByRole('region', { name: 'Task Completion' })).findByText('100%')
  fireEvent.change(screen.getByLabelText('Select statistics week'), { target: { value: '2024-02-28' } })
  await userEvent.click(screen.getByRole('button', { name: 'Month', exact: true }))
  await screen.findByText(/Statistics loaded for Theo, February 2024/)
  expect(screen.getByLabelText('Select statistics month')).toHaveValue('2024-02')
  expect(fetch).toHaveBeenCalledWith('/api/statistics/monthly?childId=10&month=2024-02', expect.objectContaining({ headers: { Authorization: 'Bearer token' }, cache: 'no-store' }))
  expect(within(screen.getByRole('region', { name: 'Task Completion' })).getByText('67%')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Monthly Completion Trend' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Monthly Progress by Day' })).toBeInTheDocument()
  expect(within(screen.getByRole('list', { name: 'Daily completion details' })).getAllByRole('listitem')).toHaveLength(29)
  expect(screen.getByText('+2 from last month')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Weekly Completion Trend' })).not.toBeInTheDocument()
})

test('cross-year selection and month arrows preserve the calendar anchor when switching modes', async () => {
  vi.stubGlobal('fetch', vi.fn(async url => response(url)))
  render(<StatisticsPage child={child} token="token" />)
  fireEvent.change(screen.getByLabelText('Select statistics week'), { target: { value: '2026-01-01' } })
  expect(screen.getByLabelText('Select statistics week')).toHaveValue('2025-12-29')
  await userEvent.click(screen.getByRole('button', { name: 'Month', exact: true }))
  await screen.findByText(/Statistics loaded for Theo, January 2026/)
  await userEvent.click(screen.getByRole('button', { name: 'Previous statistics month' }))
  await screen.findByText(/Statistics loaded for Theo, December 2025/)
  await userEvent.click(screen.getByRole('button', { name: 'Next statistics month' }))
  await screen.findByText(/Statistics loaded for Theo, January 2026/)
  await userEvent.click(screen.getByRole('button', { name: 'Week', exact: true }))
  await screen.findByText(/Statistics loaded for Theo, Dec 29, 2025/)
  await userEvent.click(screen.getByRole('button', { name: 'Month', exact: true }))
  await screen.findByText(/Statistics loaded for Theo, January 2026/)
})

test('a late monthly response cannot overwrite the week after a mode switch', async () => {
  let finish
  const fetch = vi.fn(async url => url.startsWith('/api/statistics/monthly') ? new Promise(resolve => { finish = () => resolve(ok(monthly(url))) }) : response(url))
  vi.stubGlobal('fetch', fetch)
  render(<StatisticsPage child={child} token="token" />)
  await screen.findByText(/Statistics loaded for Theo/)
  await userEvent.click(screen.getByRole('button', { name: 'Month', exact: true }))
  await userEvent.click(screen.getByRole('button', { name: 'Week', exact: true }))
  await act(async () => { finish() })
  await screen.findByText(/Statistics loaded for Theo/)
  expect(screen.getByRole('button', { name: 'Week', exact: true })).toHaveAttribute('aria-pressed', 'true')
  expect(within(screen.getByRole('region', { name: 'Task Completion' })).getByText('100%')).toBeInTheDocument()
})

test.each(['wrong month', 'missing day', 'forbidden'])('monthly %s response shows retry, not a successful empty dataset', async type => {
  vi.stubGlobal('fetch', vi.fn(async url => {
    if (!url.startsWith('/api/statistics/monthly')) return response(url)
    const data = monthly(url)
    if (type === 'wrong month') data.monthStart = '2000-01-01'
    if (type === 'missing day') data.daily.pop()
    return type === 'forbidden' ? { ok: false, json: async () => ({ error: 'Access denied' }) } : ok(data)
  }))
  render(<StatisticsPage child={child} token="token" />)
  await userEvent.click(screen.getByRole('button', { name: 'Month', exact: true }))
  await screen.findByRole('alert')
  expect(screen.queryByRole('img', { name: 'Monthly task completion trend' })).not.toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Task Completion' })).getByText('—')).toBeInTheDocument()
})

test.each([['2024-02', 29], ['2023-02', 28], ['2026-04', 30], ['2026-12', 31]])('calendar utility handles %s', (month, count) => {
  expect(statisticsMonthDates(month)).toHaveLength(count)
  expect(statisticsMonth(month).monthEnd).toBe(month + '-' + count)
})
test('month navigation respects supported year bounds', () => {
  expect(moveStatisticsMonth('0001-01', -1)).toBeNull()
  expect(moveStatisticsMonth('9999-12', 1)).toBeNull()
})
