import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import ChildMyTasks from '../src/ChildMyTasks'
import ChildDashboard from '../src/ChildDashboard'

const user = { id: 7, childId: 3, first_name: 'Deniz', last_name: 'Demo', role: 'child' }
const dateKey = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
const today = dateKey(new Date())
const task = (id = 1, fields = {}) => ({
  id, child_id: 3, assigned_by: 9, title: 'Read aloud', description: 'Read for fifteen minutes.',
  category: 'Academic', due_date: today, status: 'Not Started', completed_at: null, ...fields,
})
const ok = data => ({ ok: true, json: async () => data })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('start waits for confirmation, prevents duplicate actions and preserves completion progress', async () => {
  let finish
  const fetchMock = vi.fn().mockResolvedValueOnce(ok({ tasks: [task(), task(2, { title: 'Draw' })] }))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    .mockResolvedValueOnce(ok({ task: task(1, { status: 'Completed', completed_at: '2026-12-18 09:00:00' }) }))
  vi.stubGlobal('fetch', fetchMock)
  render(<ChildMyTasks user={user} token="child-token" />)
  const start = await screen.findByRole('button', { name: 'Start task — Read aloud' })
  await userEvent.dblClick(start)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(start).toBeDisabled()
  expect(start).toHaveTextContent('Starting...')
  expect(screen.getByRole('button', { name: 'I did it! — Read aloud' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Start task — Draw' })).toBeDisabled()
  expect(screen.queryByText('In Progress', { exact: true })).not.toBeInTheDocument()
  expect(fetchMock.mock.calls[1]).toEqual(['/api/tasks/1/start', expect.objectContaining({
    method: 'PATCH', headers: { Authorization: 'Bearer child-token' },
  })])
  finish(ok({ task: task(1, { status: 'In Progress' }) }))
  expect(await screen.findByText('In Progress', { exact: true })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Start task — Read aloud' })).not.toBeInTheDocument()
  expect(screen.getByText('You completed 0 tasks!')).toBeInTheDocument()
  expect(screen.getByText('Read aloud started. You can do it!')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'I did it! — Read aloud' }))
  expect(await screen.findByText('Completed', { exact: true })).toBeInTheDocument()
  expect(screen.getByText('You completed 1 task!')).toBeInTheDocument()
})

test.each([
  ['access denied', () => Promise.resolve({ ok: false, json: async () => ({ error: 'Access denied' }) })],
  ['conflict', () => Promise.resolve({ ok: false, json: async () => ({ error: 'Completed tasks cannot be started again.' }) })],
  ['network failure', () => Promise.reject(new Error('Offline'))],
  ['invalid JSON', () => Promise.resolve({ ok: true, json: async () => { throw new Error('Invalid JSON') } })],
  ['wrong task', () => Promise.resolve(ok({ task: task(2, { status: 'In Progress' }) }))],
  ['wrong status', () => Promise.resolve(ok({ task: task() }))],
])('failed start (%s) preserves the card and allows retry', async (_label, response) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok({ tasks: [task()] }))
    .mockImplementationOnce(response).mockResolvedValueOnce(ok({ task: task(1, { status: 'In Progress' }) })))
  render(<ChildMyTasks user={user} token="child-token" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Start task — Read aloud' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not start this task. Please try again.')
  expect(screen.queryByText('In Progress', { exact: true })).not.toBeInTheDocument()
  const start = screen.getByRole('button', { name: 'Start task — Read aloud' })
  expect(start).toBeEnabled()
  await userEvent.click(start)
  expect(await screen.findByText('In Progress', { exact: true })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('in-progress and completed cards never offer Start task', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok({ tasks: [
    task(1, { status: 'In Progress' }), task(2, { title: 'Draw', status: 'Completed' }),
  ] })))
  render(<ChildMyTasks user={user} token="child-token" />)
  await screen.findByText('In Progress', { exact: true })
  expect(screen.queryByRole('button', { name: /Start task/ })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'I did it! — Read aloud' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: 'I did it! — Draw' })).not.toBeInTheDocument()
})

test('loads own tasks and updates the completed card and progress only after server confirmation', async () => {
  let finish
  const fetchMock = vi.fn().mockResolvedValueOnce(ok({ tasks: [task()] }))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  vi.stubGlobal('fetch', fetchMock)
  render(<ChildMyTasks user={user} token="child-token" />)
  const action = await screen.findByRole('button', { name: 'I did it! — Read aloud' })
  expect(fetchMock).toHaveBeenCalledWith('/api/tasks/mine', expect.objectContaining({
    headers: { Authorization: 'Bearer child-token' },
  }))
  await userEvent.click(action)
  expect(screen.getByRole('button', { name: 'I did it! — Read aloud' })).toBeDisabled()
  expect(screen.queryByText('Completed', { exact: true })).not.toBeInTheDocument()
  finish(ok({ task: task(1, { status: 'Completed', completed_at: '2026-12-18 09:00:00' }) }))
  expect(await screen.findByText('Completed', { exact: true })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'I did it! — Read aloud' })).not.toBeInTheDocument()
  expect(screen.getByText('You completed 1 task!')).toBeInTheDocument()
  expect(screen.getByText('Read aloud completed. Well done!')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(fetchMock.mock.calls[1][0]).toBe('/api/tasks/1/complete')
})

test('failed completion keeps the task pending and allows retry', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(ok({ tasks: [task()] }))
    .mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Task is not accessible' }) })
    .mockResolvedValueOnce(ok({ task: task(1, { status: 'Completed', completed_at: '2026-12-18 09:00:00' }) }))
  vi.stubGlobal('fetch', fetchMock)
  render(<ChildMyTasks user={user} token="child-token" />)
  await userEvent.click(await screen.findByRole('button', { name: /I did it!/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this task.')
  expect(screen.queryByText('Completed', { exact: true })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /I did it!/ }))
  expect(await screen.findByText('Completed', { exact: true })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('load error can be retried and an empty dataset has no completion controls', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Access denied' }) })
    .mockResolvedValueOnce(ok({ tasks: [] })))
  render(<ChildMyTasks user={user} token="child-token" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your tasks.')
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/No tasks assigned yet/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /I did it!/ })).not.toBeInTheDocument()
})

test('week navigation exposes tasks outside today and handles already completed tasks', async () => {
  const lastWeek = new Date()
  lastWeek.setDate(lastWeek.getDate() - 7)
  const olderDate = dateKey(lastWeek)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok({ tasks: [
    task(1, { due_date: olderDate, title: 'Older task', status: 'Completed', completed_at: '2026-12-01 10:00:00' }),
  ] })))
  render(<ChildMyTasks user={user} token="child-token" />)
  await screen.findByText(/No tasks due on this day/)
  await userEvent.click(screen.getByRole('button', { name: 'Previous task week' }))
  expect(screen.getByRole('heading', { name: 'Older task' })).toBeInTheDocument()
  expect(screen.getByText('Completed', { exact: true })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /I did it!/ })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Today', exact: true }))
  expect(screen.queryByRole('heading', { name: 'Older task' })).not.toBeInTheDocument()
})

test('navigation preserves the read-only program and does not expose parent actions', async () => {
  vi.stubGlobal('fetch', vi.fn(async url => ok(url === '/api/tasks/mine' ? { tasks: [task()] } : { events: [] })))
  render(<ChildDashboard user={user} token="child-token" onLogout={vi.fn()} />)
  await screen.findByText('No upcoming activities.')
  await userEvent.click(screen.getByRole('button', { name: 'My Tasks', exact: true }))
  expect(await screen.findByRole('heading', { name: 'Read aloud' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Assign Task' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'My Program', exact: true }))
  expect(screen.getByRole('heading', { name: 'My Calendar' })).toBeInTheDocument()
  expect(within(screen.getByRole('navigation', { name: 'Child navigation' })).getByRole('button', { name: 'My Program' })).toHaveAttribute('aria-pressed', 'true')
})
