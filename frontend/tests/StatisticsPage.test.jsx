import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import StatisticsPage from '../src/StatisticsPage'
import App from '../src/App'
import { currentStatisticsWeek, statisticsWeek, statisticsDates } from '../src/statisticsWeek'
import { withHistory } from './helpers/statisticsHistory'

const child = { id: 10, first_name: 'Theo', last_name: 'Smith', grade: '4' }
const other = { id: 11, first_name: 'Emma', last_name: 'Johnson', grade: '3' }
const week = currentStatisticsWeek()
const ok = statistics => ({ ok: true, json: async () => ({ statistics }) })
const summary = (childId = child.id, weekStart = week, fields = {}) => {
  const statistics = { childId, ...statisticsWeek(weekStart), totalTasks: 3, completedTasks: 2, completionRate: 67, ...fields }
  return withHistory({ ...statistics, daily: fields.daily ?? statisticsDates(weekStart).map((date, index) => ({ date,
    totalTasks: index === 0 ? statistics.totalTasks : 0, completedTasks: index === 0 ? statistics.completedTasks : 0,
    completionRate: index === 0 ? statistics.completionRate : null,
  })), statuses: fields.statuses ?? [
    { status: 'Not Started', count: statistics.totalTasks - statistics.completedTasks, percentage: statistics.totalTasks ? Math.round((statistics.totalTasks - statistics.completedTasks) / statistics.totalTasks * 100) : null },
    { status: 'In Progress', count: 0, percentage: statistics.totalTasks ? 0 : null },
    { status: 'Completed', count: statistics.completedTasks, percentage: statistics.completionRate },
  ], categories: fields.categories ?? ['Academic', 'Extracurricular', 'Health'].map((category, index) => ({ category,
    totalTasks: index === 0 ? statistics.totalTasks : 0, completedTasks: index === 0 ? statistics.completedTasks : 0,
    completionRate: index === 0 ? statistics.completionRate : null,
  })) })
}
const fromUrl = url => { const params = new URL(url, 'http://test').searchParams; return summary(Number(params.get('childId')), params.get('weekStart')) }
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

test('selects the current week, sends the child session and navigates Monday-to-Sunday ranges', async () => {
  const fetch = vi.fn(async url => ok(fromUrl(url)))
  vi.stubGlobal('fetch', fetch)
  render(<StatisticsPage child={child} token="parent-token" />)
  expect(screen.getByRole('status')).toHaveTextContent('Loading statistics...')
  await screen.findByText(/Statistics loaded for Theo/)
  expect(fetch).toHaveBeenCalledWith('/api/statistics/weekly?childId=10&weekStart=' + week, expect.objectContaining({ headers: { Authorization: 'Bearer parent-token' }, cache: 'no-store' }))
  fireEvent.change(screen.getByLabelText('Select statistics week'), { target: { value: '2025-12-31' } })
  await screen.findByText(/Statistics loaded for Theo, Dec 29, 2025/)
  expect(screen.getByLabelText('Select statistics week')).toHaveValue('2025-12-29')
  await userEvent.click(screen.getByRole('button', { name: 'Next statistics week' }))
  await screen.findByText(/Statistics loaded for Theo, Jan 5/)
  expect(screen.getByLabelText('Select statistics week')).toHaveValue('2026-01-05')
  await userEvent.click(screen.getByRole('button', { name: 'Previous statistics week' }))
  await screen.findByText(/Statistics loaded for Theo, Dec 29, 2025/)
  expect(screen.getByRole('button', { name: 'Month', exact: true })).toHaveAttribute('aria-pressed', 'false')
})

test('hides previous child data immediately and ignores a late response after selection changes', async () => {
  let finish
  const fetch = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    .mockResolvedValueOnce(ok(summary(other.id)))
  vi.stubGlobal('fetch', fetch)
  const view = render(<StatisticsPage child={child} token="token" />)
  view.rerender(<StatisticsPage child={other} token="token" />)
  expect(await screen.findByText(/Statistics loaded for Emma/)).toBeInTheDocument()
  finish(ok(summary(child.id, week, { completedTasks: 99 })))
  expect(within(screen.getByRole('region', { name: 'Completed Tasks' })).getByText('2')).toBeInTheDocument()
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true)
})

test.each(['forbidden', 'invalid JSON', 'wrong child', 'wrong week'])('failed response (%s) shows retry without stale values', async type => {
  const failed = type === 'forbidden' ? { ok: false, json: async () => ({ error: 'Access denied' }) }
    : type === 'invalid JSON' ? { ok: true, json: async () => { throw new Error('HTML response') } }
      : ok(summary(type === 'wrong child' ? 99 : child.id, type === 'wrong week' ? '2026-01-05' : week))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(failed).mockResolvedValueOnce(ok(summary())))
  render(<StatisticsPage child={child} token="token" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load statistics.')
  expect(within(screen.getByRole('region', { name: 'Completed Tasks' })).getByText('—', { selector: 'strong' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Retry statistics' }))
  await screen.findByText(/Statistics loaded for Theo/)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('no selection sends no statistics request', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  render(<StatisticsPage child={null} token="token" />)
  expect(screen.getByText('Select a child to view statistics.')).toBeInTheDocument()
  expect(fetch).not.toHaveBeenCalled()
})

test('a stalled request times out with retry and aborts on unmount', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
  }))
  vi.stubGlobal('fetch', fetch)
  const view = render(<StatisticsPage child={child} token="token" />)
  await act(async () => { await vi.advanceTimersByTimeAsync(20000) })
  expect(screen.getByRole('alert')).toHaveTextContent('Could not load statistics.')
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true)
  view.unmount()
  expect(vi.getTimerCount()).toBe(0)
})

test.each([
  [3, 2, 67, '67%'], [8, 1, 13, '13%'], [2, 0, 0, '0%'], [2, 2, 100, '100%'], [0, 0, null, 'N/A'],
])('renders the API rounded percentage and counts (%i/%i)', async (totalTasks, completedTasks, completionRate, expected) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok(summary(child.id, week, { totalTasks, completedTasks, completionRate }))))
  render(<StatisticsPage child={child} token="token" />)
  const card = screen.getByRole('region', { name: 'Task Completion' })
  expect(await within(card).findByText(expected, { exact: true })).toBeInTheDocument()
  expect(within(card).getByText(completedTasks + ' / ' + totalTasks + ' tasks completed')).toBeInTheDocument()
  expect(card.querySelector('.statistics-mini-ring')).toHaveStyle({ '--completion': (completionRate ?? 0) + '%' })
})

test.each([
  { completionRate: 66.67 }, { completionRate: 101 }, { completionRate: null },
  { totalTasks: -1 }, { completedTasks: 4 }, { totalTasks: 0, completedTasks: 0, completionRate: 0 },
])('rejects malformed metrics without showing a misleading percentage: %j', async fields => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok(summary(child.id, week, fields))))
  render(<StatisticsPage child={child} token="token" />)
  await screen.findByRole('alert')
  expect(within(screen.getByRole('region', { name: 'Task Completion' })).getByText('—')).toBeInTheDocument()
})

test('clears the displayed percentage during a new request, including when the new week is denied', async () => {
  let finish
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok(summary()))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve })))
  render(<StatisticsPage child={child} token="token" />)
  await within(screen.getByRole('region', { name: 'Task Completion' })).findByText('67%')
  await userEvent.click(screen.getByRole('button', { name: 'Next statistics week' }))
  expect(screen.queryByText('67%')).not.toBeInTheDocument()
  finish({ ok: false, json: async () => ({ error: 'Access denied' }) })
  await screen.findByRole('alert')
  expect(screen.queryByText('67%')).not.toBeInTheDocument()
})

test.each(['parent', 'specialist'])('%s navigation uses the existing authorized child selection', async role => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const fetch = vi.fn(async url => {
    if (url.startsWith('/api/statistics/weekly')) return ok(fromUrl(url))
    if (url.startsWith('/api/events')) return { ok: true, json: async () => ({ events: [] }) }
    return { ok: true, json: async () => ({ children: [child, other] }) }
  })
  vi.stubGlobal('fetch', fetch)
  render(<App user={{ id: 1, role, first_name: 'Demo', last_name: 'User' }} token="session-token" />)
  if (role === 'parent') {
    expect(screen.getByRole('button', { name: 'Statistics', exact: true })).toBeDisabled()
    await userEvent.selectOptions(await screen.findByLabelText('Select your child'), String(child.id))
  } else await screen.findByRole('button', { name: 'Open tasks for Theo Smith' })
  await userEvent.click(screen.getByRole('button', { name: 'Statistics', exact: true }))
  await screen.findByText(/Statistics loaded for Theo/)
  await userEvent.selectOptions(screen.getByLabelText(role === 'parent' ? 'Select your child' : 'Child for statistics'), String(other.id))
  await screen.findByText(/Statistics loaded for Emma/)
  expect(screen.getByRole('heading', { name: 'Emma’s Progress' })).toBeInTheDocument()
})
