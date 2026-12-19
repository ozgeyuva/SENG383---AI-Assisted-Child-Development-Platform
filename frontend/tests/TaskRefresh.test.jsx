import { act, cleanup, render, renderHook, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import useTaskData from '../src/useTaskData'
import ChildTaskPanel from '../src/ChildTaskPanel'
import AssignedTasks from '../src/AssignedTasks'

const task = { id: 1, child_id: 10, title: 'Read a story', description: 'Read for fifteen minutes.', category: 'Academic', due_date: '2026-12-17', status: 'Not Started', completed_at: null }
const done = { ...task, status: 'Completed', completed_at: '2026-12-19 10:20:00' }
const children = [{ id: 10, first_name: 'Deniz', last_name: 'Demo' }]
const ok = tasks => ({ ok: true, json: async () => ({ tasks }) })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })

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
