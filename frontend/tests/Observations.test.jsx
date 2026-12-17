import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import Observations from '../src/Observations'
import ChildDashboard from '../src/ChildDashboard'

const stored = [
  {
    id: 2,
    child_id: 1,
    author_id: 7,
    author_type: 'Psychologist',
    observation_date: '2026-12-12',
    title: 'Calmer mornings',
    development_area: 'Health',
    observation_text: 'Settled quickly after arrival.',
    created_at: '2026-12-12 08:00:00',
    updated_at: '2026-12-13 09:30:00',
    author_name: 'Ada Psy',
    edited: true,
    can_edit: false,
  },
  {
    id: 1,
    child_id: 1,
    author_id: 5,
    author_type: 'Teacher',
    observation_date: '2026-12-10',
    title: 'Reading practice',
    development_area: 'Academic',
    observation_text: 'Read two short stories aloud with support.',
    created_at: '2026-12-10 08:00:00',
    updated_at: null,
    author_name: 'Demo Specialist',
    edited: false,
    can_edit: true,
  },
]

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

function mockApi(handlers = {}) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    const method = options.method || 'GET'

    if (url === '/api/tasks/categories') {
      return json({ categories: ['Academic', 'Extracurricular', 'Health'] })
    }

    if (method === 'GET' && url.startsWith('/api/observations?')) {
      return handlers.list ? handlers.list(url) : json({ observations: stored })
    }

    if (method === 'POST' && url === '/api/observations') {
      return handlers.create(JSON.parse(options.body))
    }

    if (method === 'PATCH' && url.startsWith('/api/observations/')) {
      return handlers.update(url, JSON.parse(options.body))
    }

    if (url.startsWith('/api/events')) {
      return json({ events: [] })
    }

    throw new Error(`Unexpected fetch request: ${method} ${url}`)
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const listCalls = fetchMock => fetchMock.mock.calls
  .map(([url]) => url)
  .filter(url => url.startsWith('/api/observations?'))

const callWith = (fetchMock, method) => fetchMock.mock.calls
  .find(([, options]) => options?.method === method)

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('shows observations grouped by date for a parent without editing controls', async () => {
  mockApi()
  render(<Observations childId={1} childName="Deniz" token="parent-token" />)

  const newer = await screen.findByRole('region', { name: 'Saturday, December 12, 2026' })
  expect(within(newer).getByText('Calmer mornings')).toBeTruthy()
  expect(within(newer).getByText('Ada Psy · Psychologist')).toBeTruthy()
  expect(within(newer).getByText('Health')).toBeTruthy()
  expect(within(newer).getByText(/^Edited/)).toBeTruthy()

  const older = screen.getByRole('region', { name: 'Thursday, December 10, 2026' })
  expect(within(older).getByText('Reading practice')).toBeTruthy()
  expect(within(older).queryByText(/^Edited/)).toBeNull()

  expect(screen.queryByRole('button', { name: /^Edit / })).toBeNull()
  expect(screen.queryByText('+ New observation')).toBeNull()
})

test('shows an empty state when there are no observations', async () => {
  mockApi({ list: () => json({ observations: [] }) })
  render(<Observations childId={1} childName="Deniz" token="parent-token" />)

  expect(await screen.findByText('No observations yet.')).toBeTruthy()
})

test('validates and creates an observation as a linked specialist', async () => {
  let saved = false
  const fetchMock = mockApi({
    list: () => json({ observations: saved ? [{ ...stored[1], id: 3, title: 'Shared reading' }] : [] }),
    create: body => {
      saved = true
      return json({ observation: { id: 3, ...body } }, 201)
    },
  })
  const user = userEvent.setup()
  render(<Observations childId={1} childName="Deniz" token="specialist-token" canCreate />)

  await screen.findByText('No observations yet.')
  await user.click(screen.getByText('+ New observation'))

  const form = screen.getByRole('form', { name: 'New observation' })
  await within(form).findByRole('option', { name: 'Academic' })

  await user.click(within(form).getByRole('button', { name: 'Save observation' }))
  expect(within(form).getByRole('alert').textContent).toBe('Enter a title.')
  expect(callWith(fetchMock, 'POST')).toBeUndefined()

  fireEvent.change(within(form).getByLabelText('Date'), { target: { value: '2026-12-14' } })
  await user.type(within(form).getByLabelText('Title'), 'Shared reading')
  await user.selectOptions(within(form).getByLabelText('Development area'), 'Academic')
  await user.type(within(form).getByLabelText('Observation'), 'Read with a partner.')
  await user.click(within(form).getByRole('button', { name: 'Save observation' }))

  expect(await screen.findByText('Observation saved.')).toBeTruthy()
  expect(JSON.parse(callWith(fetchMock, 'POST')[1].body)).toEqual({
    child_id: 1,
    observation_date: '2026-12-14',
    title: 'Shared reading',
    development_area: 'Academic',
    observation_text: 'Read with a partner.',
  })
  expect(await screen.findByText('Shared reading')).toBeTruthy()
})

test('explains when the specialist is no longer linked to the child', async () => {
  mockApi({
    list: () => json({ observations: [] }),
    create: () => json({ error: 'You are not linked to this child.' }, 403),
  })
  const user = userEvent.setup()
  render(<Observations childId={1} childName="Deniz" token="specialist-token" canCreate />)

  await screen.findByText('No observations yet.')
  await user.click(screen.getByText('+ New observation'))

  const form = screen.getByRole('form', { name: 'New observation' })
  await within(form).findByRole('option', { name: 'Health' })
  fireEvent.change(within(form).getByLabelText('Date'), { target: { value: '2026-12-14' } })
  await user.type(within(form).getByLabelText('Title'), 'Note')
  await user.selectOptions(within(form).getByLabelText('Development area'), 'Health')
  await user.type(within(form).getByLabelText('Observation'), 'Text')
  await user.click(within(form).getByRole('button', { name: 'Save observation' }))

  expect((await within(form).findByRole('alert')).textContent)
    .toBe('You are not linked to Deniz, so the observation was not saved.')
  expect(within(form).getByLabelText('Title').value).toBe('Note')
})

test('lets the author edit only their own observation', async () => {
  let edited = false
  const fetchMock = mockApi({
    list: () => json({
      observations: edited
        ? [{ ...stored[1], title: 'Reading aloud', edited: true, updated_at: '2026-12-15 10:00:00' }]
        : stored,
    }),
    update: () => {
      edited = true
      return json({ observation: {} })
    },
  })
  const user = userEvent.setup()
  render(<Observations childId={1} childName="Deniz" token="specialist-token" canCreate />)

  const editButton = await screen.findByRole('button', { name: 'Edit Reading practice' })
  expect(screen.queryByRole('button', { name: 'Edit Calmer mornings' })).toBeNull()

  await user.click(editButton)
  const form = screen.getByRole('form', { name: 'Edit observation' })
  const title = within(form).getByLabelText('Title')
  await user.clear(title)
  await user.type(title, 'Reading aloud')
  await user.click(within(form).getByRole('button', { name: 'Save changes' }))

  expect(await screen.findByText('Observation updated.')).toBeTruthy()
  const [url, options] = callWith(fetchMock, 'PATCH')
  expect(url).toBe('/api/observations/1')
  expect(JSON.parse(options.body)).toEqual({
    observation_date: '2026-12-10',
    title: 'Reading aloud',
    development_area: 'Academic',
    observation_text: 'Read two short stories aloud with support.',
  })
  expect(await screen.findByText('Reading aloud')).toBeTruthy()
  expect(screen.getByText(/^Edited/)).toBeTruthy()
})

test('sends filters to the API and blocks a reversed date range', async () => {
  const fetchMock = mockApi()
  const user = userEvent.setup()
  render(<Observations childId={1} childName="Deniz" token="parent-token" />)

  await screen.findByText('Reading practice')
  const filters = screen.getByRole('group', { name: 'Filter observations' })

  await user.selectOptions(within(filters).getByLabelText('Author type'), 'Teacher')
  await waitFor(() => expect(listCalls(fetchMock).at(-1))
    .toBe('/api/observations?childId=1&authorType=Teacher'))

  await within(filters).findByRole('option', { name: 'Academic' })
  await user.selectOptions(within(filters).getByLabelText('Area'), 'Academic')
  await waitFor(() => expect(listCalls(fetchMock).at(-1))
    .toBe('/api/observations?childId=1&authorType=Teacher&area=Academic'))

  fireEvent.change(within(filters).getByLabelText('From'), { target: { value: '2026-12-20' } })
  fireEvent.change(within(filters).getByLabelText('To'), { target: { value: '2026-12-01' } })

  expect(screen.getByRole('alert').textContent).toBe('The start date must be before the end date.')
  expect(listCalls(fetchMock).some(url => url.includes('to=2026-12-01'))).toBe(false)

  await user.click(within(filters).getByRole('button', { name: 'Clear filters' }))
  await waitFor(() => expect(listCalls(fetchMock).at(-1)).toBe('/api/observations?childId=1'))
})

test('does not show or request observations in the child dashboard', async () => {
  const fetchMock = mockApi()
  render(
    <ChildDashboard
      user={{ id: 9, first_name: 'Deniz', last_name: 'K', role: 'child', childId: 1 }}
      token="child-token"
      onLogout={() => {}}
    />
  )

  await screen.findByText('My Calendar')
  await waitFor(() => expect(fetchMock).toHaveBeenCalled())

  expect(screen.queryByText(/Expert Inputs|Observations/)).toBeNull()
  expect(listCalls(fetchMock)).toEqual([])
})