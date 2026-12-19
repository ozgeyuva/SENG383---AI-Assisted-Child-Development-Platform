import { act, cleanup, render, renderHook, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import useTaskData from '../src/useTaskData'
import ChildTaskPanel from '../src/ChildTaskPanel'
import AssignedTasks from '../src/AssignedTasks'

const dateKey = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
const task = { id: 1, child_id: 10, title: 'Read a story', description: 'Read for fifteen minutes.', category: 'Academic', due_date: dateKey(new Date()), status: 'Not Started', completed_at: null }
const done = { ...task, status: 'Completed', completed_at: '2026-12-19 10:20:00' }
const children = [{ id: 10, first_name: 'Deniz', last_name: 'Demo' }]
const ok = tasks => ({ ok: true, json: async () => ({ tasks }) })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })

test('opens the current week despite older tasks and preserves a manually selected week on refresh', async () => {
  const oldDate = new Date()
  oldDate.setDate(oldDate.getDate() - 21)
  const old = { ...task, id: 2, title: 'Old November-style assignment', due_date: dateKey(oldDate) }
  let tasks = [old, done]
  vi.stubGlobal('fetch', vi.fn(async url => String(url).endsWith('/categories')
    ? { ok: true, json: async () => ({ categories: ['Academic'] }) } : ok(tasks)))
  render(<ChildTaskPanel child={children[0]} token="parent-token" />)
  expect(await screen.findByRole('heading', { name: task.title })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: old.title })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Completed (1)' })).toBeInTheDocument()
  for (let index = 0; index < 3; index++) {
    await userEvent.click(screen.getByRole('button', { name: 'Previous task period' }))
    if (index === 0) expect(screen.getByText(/No tasks due in the selected week/)).toBeInTheDocument()
  }
  expect(screen.getByRole('heading', { name: old.title })).toBeInTheDocument()
  tasks = [{ ...old, id: 3, due_date: '2020-01-01' }, old, done]
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(screen.getByRole('heading', { name: old.title })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: task.title })).not.toBeInTheDocument()
})

test('polls visible pages, refreshes on visibility/focus, skips hidden pages and cleans up', async () => {
  vi.useFakeTimers()
  let tasks = [task]
  const fetchMock = vi.fn(async () => ok(tasks))
  vi.stubGlobal('fetch', fetchMock)
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const { result, unmount } = renderHook(() => useTaskData(10, 'parent-token'))
  await act(async () => {})
  expect(result.current.tasks[0].status).toBe('Not Started')
  tasks = [done]
  await act(async () => { await vi.advanceTimersByTimeAsync(15000) })
  expect(result.current.tasks[0].completed_at).toBe(done.completed_at)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  visibility.mockReturnValue('hidden')
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(30000)
  })
  expect(fetchMock).toHaveBeenCalledTimes(2)
  visibility.mockReturnValue('visible')
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(fetchMock).toHaveBeenCalledTimes(3)
  unmount()
  await act(async () => { window.dispatchEvent(new Event('focus')); await vi.advanceTimersByTimeAsync(30000) })
  expect(fetchMock).toHaveBeenCalledTimes(3)
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})

test('does not overlap slow refresh requests and discards results after unmount', async () => {
  vi.useFakeTimers()
  let finish
  const fetchMock = vi.fn(() => new Promise(resolve => { finish = resolve }))
  vi.stubGlobal('fetch', fetchMock)
  const { unmount } = renderHook(() => useTaskData(10, 'token'))
  await act(async () => { window.dispatchEvent(new Event('focus')); await vi.advanceTimersByTimeAsync(30000) })
  expect(fetchMock).toHaveBeenCalledTimes(1)
  unmount()
  await act(async () => { finish(ok([task])) })
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
})

test('parent refresh updates cards, counts and completion time without clearing the form or status filter', async () => {
  let tasks = [task]
  vi.stubGlobal('fetch', vi.fn(async url => String(url).endsWith('/categories')
    ? { ok: true, json: async () => ({ categories: ['Academic'] }) } : ok(tasks)))
  render(<ChildTaskPanel child={children[0]} token="parent-token" />)
  await screen.findByRole('heading', { name: task.title })
  await userEvent.type(screen.getByLabelText('Title', { exact: true }), 'Keep this draft')
  await userEvent.click(screen.getByRole('button', { name: 'Not Started (1)', exact: true }))
  tasks = [done]
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(await screen.findByText('No not started tasks.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Not Started (0)' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText('Title', { exact: true })).toHaveValue('Keep this draft')
  expect(within(screen.getByLabelText('Task overview')).getByText('100% completion rate')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'All (1)', exact: true }))
  expect(screen.getByText(/Completed 19 Dec 2026/)).toBeInTheDocument()
})

test('specialist detail refreshes in place, preserves search and removes stale detail on revoked access', async () => {
  let tasks = [task]
  let rejected = false
  vi.stubGlobal('fetch', vi.fn(async () => rejected
    ? { ok: false, json: async () => ({ error: 'Child profile is not accessible' }) } : ok(tasks)))
  render(<AssignedTasks children={children} token="specialist-token" user={{ first_name: 'Test' }} />)
  await screen.findByRole('heading', { name: task.title })
  await userEvent.type(screen.getByLabelText('Search tasks or children'), 'story')
  await userEvent.click(screen.getByRole('button', { name: /Read a story/ }))
  tasks = [done]
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(await screen.findByText('Task completed')).toBeInTheDocument()
  expect(screen.getByText(/19 Dec 2026/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /Back to Assigned Tasks/ }))
  expect(screen.getByLabelText('Search tasks or children')).toHaveValue('story')
  await userEvent.click(screen.getByRole('button', { name: /Read a story/ }))
  rejected = true
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(await screen.findByRole('alert')).toHaveTextContent('Child profile is not accessible')
  expect(screen.queryByRole('heading', { name: 'Task Program' })).not.toBeInTheDocument()
  expect(screen.queryByText('Task completed')).not.toBeInTheDocument()
  rejected = false
  tasks = []
  await userEvent.click(screen.getByRole('button', { name: 'Retry Tasks' }))
  await screen.findByText('No tasks assigned yet. Use the form to assign the first task.')
})
