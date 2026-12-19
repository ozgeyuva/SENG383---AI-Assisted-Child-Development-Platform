import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import AssignedTasks from '../src/AssignedTasks'

const children = [
  { id: 1, first_name: 'Theo', last_name: 'Smith' },
  { id: 2, first_name: 'Emma', last_name: 'Johnson' },
]
const user = { first_name: 'Dr.', last_name: 'Allen' }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('loads specialist assignments, filters by child name and status, and opens task details', async () => {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    json: async () => ({
      tasks: [
            {
              id: 3,
              child_id: 1,
              title: 'Read a book',
              description: 'Read together.',
              category: 'Academic',
              due_date: '2026-12-17',
              status: 'Not Started',
            },
            {
              id: 4,
              child_id: 2,
              title: 'Practice piano',
              description: 'Practice scales.',
              category: 'Extracurricular',
              due_date: '2026-12-18',
              status: 'Completed',
            },
          ],
    }),
  }))
  vi.stubGlobal('fetch', fetchMock)
  render(
    <AssignedTasks children={children} user={user} token="specialist-token" />,
  )
  await screen.findByRole('heading', { name: 'Read a book' })
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock.mock.calls[0][0]).toBe('/api/tasks/assigned')
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(
    'Bearer specialist-token',
  )
  await userEvent.type(
    screen.getByLabelText('Search tasks or children'),
    'Emma',
  )
  expect(screen.queryByRole('heading', { name: 'Read a book' })).toBeNull()
  expect(screen.getByRole('heading', { name: 'Practice piano' })).toBeTruthy()
  await userEvent.selectOptions(
    screen.getByLabelText('Filter tasks by status'),
    'Not Started',
  )
  expect(screen.getByText('No tasks match your filters.')).toBeTruthy()
  await userEvent.selectOptions(
    screen.getByLabelText('Filter tasks by status'),
    '',
  )
  await userEvent.click(screen.getByRole('button', { name: /Practice piano/ }))
  expect(screen.getByRole('heading', { name: 'Task Program' })).toBeTruthy()
  expect(screen.getByText('Emma Johnson')).toBeTruthy()
  await userEvent.click(
    screen.getByRole('button', { name: /Back to Assigned Tasks/ }),
  )
  expect(screen.getByLabelText('Search tasks or children').value).toBe('Emma')
})

test('does not display a partial list when a child request is rejected and allows retry', async () => {
  let rejected = true
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: !rejected,
      json: async () =>
        rejected ? { error: 'Child profile is not accessible' } : { tasks: [] },
    })),
  )
  render(
    <AssignedTasks children={children} user={user} token="specialist-token" />,
  )
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Child profile is not accessible',
  )
  rejected = false
  await userEvent.click(screen.getByRole('button', { name: 'Retry Tasks' }))
  await screen.findByText(
    'No tasks assigned yet. Use the form to assign the first task.',
  )
  expect(screen.queryByRole('alert')).toBeNull()
})

test('searches titles and full names independently, normalizes whitespace and clears without resetting filters', async () => {
  const tasks = [
    { id: 1, child_id: 1, title: 'Read a book', description: 'Secret description', due_date: '2026-12-19', status: 'In Progress' },
    { id: 2, child_id: 2, title: 'Draw 100%', description: 'Art', due_date: '2026-12-20', status: 'Completed' },
  ]
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ tasks }) }))
  render(<AssignedTasks children={children} user={user} token="specialist-token" />)
  await screen.findByRole('heading', { name: 'Read a book' })
  const input = screen.getByLabelText('Search tasks or children')
  for (const value of ['  READ   A BOOK ', 'tHEo   SMITH']) {
    await userEvent.type(input, value)
    expect(screen.getByRole('heading', { name: 'Read a book' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Draw 100%' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear task search' }))
  }
  for (const value of ['Secret description', 'book Theo', '100_']) {
    await userEvent.type(input, value)
    expect(screen.getByText('No tasks match your filters.')).toBeInTheDocument()
    await userEvent.clear(input)
  }
  await userEvent.selectOptions(screen.getByLabelText('Filter tasks by status'), 'Completed')
  await userEvent.type(input, 'missing')
  await userEvent.click(screen.getByRole('button', { name: 'Clear task search' }))
  expect(input).toHaveValue('')
  expect(screen.getByLabelText('Filter tasks by status')).toHaveValue('Completed')
  expect(screen.getByRole('heading', { name: 'Draw 100%' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Read a book' })).not.toBeInTheDocument()
})

test('loading and empty assignments remain distinct from an empty search result', async () => {
  let finish
  vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { finish = resolve })))
  render(<AssignedTasks children={children} user={user} token="specialist-token" />)
  expect(screen.getByRole('status')).toHaveTextContent('Loading tasks...')
  await userEvent.type(screen.getByLabelText('Search tasks or children'), 'read')
  finish({ ok: true, json: async () => ({ tasks: [] }) })
  expect(await screen.findByText('No tasks assigned yet. Use the form to assign the first task.')).toBeInTheDocument()
  expect(screen.queryByText('No tasks match your filters.')).not.toBeInTheDocument()
})
