import { afterEach, expect, test, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import ChildSchedule from '../src/ChildSchedule'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const event = {
  id: 1,
  event_date: '2030-01-01',
  event_time: '10:30',
  title: 'Reading',
  category: 'School',
}

const ok = events => ({
  ok: true,
  json: async () => ({ events }),
})

const panel = () => within(
  screen.getByRole('region', { name: 'Upcoming Activities' })
)

function setup(upcoming) {
  vi.stubGlobal('fetch', async (url, options) => {
    if (url.startsWith('/api/events/upcoming?')) {
      return upcoming(url, options)
    }

    if (url.startsWith('/api/events?')) return ok([])

    if (url === '/api/events' && options.method === 'POST') {
      return { ok: true }
    }

    throw new Error('Unexpected request')
  })

  return render(
    <ChildSchedule childId={11} token="test-token" />
  )
}

test('shows upcoming activities in API order', async () => {
  const upcoming = vi.fn().mockResolvedValue(
    ok([
      event,
      {
        ...event,
        id: 2,
        title: 'Music',
        event_date: '2030-02-01',
      },
    ])
  )

  setup(upcoming)

  const rows = await panel().findAllByRole('listitem')

  expect(upcoming).toHaveBeenCalledWith(
    '/api/events/upcoming?childId=11',
    expect.objectContaining({
      headers: { Authorization: 'Bearer test-token' },
    })
  )

  expect(rows[0].textContent).toContain('2030-01-01 · 10:30')
  expect(rows[0].textContent).toContain('Reading')
  expect(rows[0].textContent).toContain('School')
  expect(rows[1].textContent).toContain('Music')
})

test('retries after a failed request', async () => {
  setup(
    vi.fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce(ok([]))
  )

  await panel().findByRole('alert')

  fireEvent.click(
    panel().getByRole('button', { name: 'Try Again' })
  )

  await panel().findByText('No upcoming activities.')
})

test('clears activities when the selected child changes', async () => {
  const view = setup(
    vi.fn()
      .mockResolvedValueOnce(ok([event]))
      .mockResolvedValueOnce(ok([]))
  )

  await panel().findByText('Reading')

  view.rerender(
    <ChildSchedule childId={12} token="test-token" />
  )

  expect(panel().queryByText('Reading')).toBeNull()

  await panel().findByText('No upcoming activities.')
})

test('refreshes activities after creating an event', async () => {
  setup(
    vi.fn()
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(ok([event]))
  )

  await panel().findByText('No upcoming activities.')

  fireEvent.click(screen.getByText('+ Add activity'))
  const form = screen.getByRole('form', {
    name: 'Add an event',
  })

  for (const field of ['title', 'event_date', 'event_time', 'category']) {
    fireEvent.change(form.elements.namedItem(field), {
      target: { value: event[field] },
    })
  }

  fireEvent.submit(form)

  await screen.findByText('Event added successfully.')
  await panel().findByText('Reading')
})