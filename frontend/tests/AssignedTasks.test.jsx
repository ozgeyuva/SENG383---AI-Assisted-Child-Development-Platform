import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

test('combines authorized child lists, filters by child name and status, and opens task details', async () => {
  const fetchMock = vi.fn(async (url) => ({
    ok: true,
    json: async () => ({
      tasks: url.endsWith('=1')
        ? [
            {
              id: 3,
              child_id: 1,
              title: 'Read a book',
              description: 'Read together.',
              category: 'Academic',
              due_date: '2026-12-17',
              status: 'Not Started',
            },
          ]
        : [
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
  expect(fetchMock).toHaveBeenCalledTimes(2)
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
