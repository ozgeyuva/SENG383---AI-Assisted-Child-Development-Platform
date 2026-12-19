import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import App from './App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test.each([
  ['specialist', 'Specialist Dashboard', 'Welcome, Demo User!'],
  ['child', 'My Dashboard', 'Welcome, Demo User!'],
])('shows the %s screen without parent controls', async (role, title, heading) => {
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  if (role === 'specialist') {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ children: [] }),
    })
  }
  render(
    <App
      user={{
        id: 7,
        first_name: 'Demo',
        last_name: 'User',
        role,
      }}
      token="test-only-token"
    />
  )

  expect(screen.getByText(title)).toBeInTheDocument()
  expect(
    screen.getByRole('heading', { name: heading })
  ).toBeInTheDocument()

  expect(screen.queryByText('Parent Dashboard')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: /add my children/i })
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('combobox', { name: /select your child/i })
  ).not.toBeInTheDocument()

    if (role === 'specialist') {
    expect(
      await screen.findByText('No children linked to your account yet.')
    ).toBeInTheDocument()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/specialists/me/children',
      expect.objectContaining({
        headers: { Authorization: 'Bearer test-only-token' },
      })
    )
  } else {
    expect(fetchMock).not.toHaveBeenCalled()
  }
})

test('returns to login after logout from a child account', async () => {
  const user = userEvent.setup()

  render(
    <App
      user={{
        id: 7,
        first_name: 'Demo',
        last_name: 'Child',
        role: 'child',
      }}
      token="test-only-token"
    />
  )

  await user.click(
    screen.getByRole('button', { name: /^log\s*out$/i })
  )

  expect(
    screen.getByRole('heading', { name: /^log in$/i })
  ).toBeInTheDocument()
  expect(screen.queryByText('My Dashboard')).not.toBeInTheDocument()
})
test('shows a read-only calendar for a linked child account', async () => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ events: [] }),
  })

  vi.stubGlobal('fetch', fetchMock)

  render(
    <App
      user={{
        id: 7,
        first_name: 'Demo',
        last_name: 'Child',
        role: 'child',
        childId: 1,
      }}
      token="test-only-token"
    />
  )

  expect(screen.getByText('My Calendar')).toBeInTheDocument()
  expect(screen.getByText('Weekly Schedule')).toBeInTheDocument()
  expect(screen.getByText('Upcoming Activities')).toBeInTheDocument()

  expect(
    await screen.findByText('No upcoming activities.')
  ).toBeInTheDocument()

  expect(
    await screen.findAllByRole('button', { name: /, 0 activities/ })
  ).toHaveLength(7)

  expect(
    screen.queryByRole('button', { name: /add event/i })
  ).not.toBeInTheDocument()

  expect(screen.getByText('No scheduled activities')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/events/upcoming?childId=1',
    expect.objectContaining({
      headers: { Authorization: 'Bearer test-only-token' },
    })
  )
})
test.each([
  ['without a linked profile', undefined],
  ['with a linked profile', 1],
])('hides document features from a child %s', async (_label, childId) => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ events: [] }),
  })

  vi.stubGlobal('fetch', fetchMock)

  const { container } = render(
    <App
      user={{
        id: 7,
        first_name: 'Demo',
        last_name: 'Child',
        role: 'child',
        childId,
      }}
      token="child-token"
    />
  )

  if (childId) {
    expect(
      await screen.findByText('No upcoming activities.')
    ).toBeInTheDocument()
  } else {
    expect(
      screen.getByText('No child profile linked to this account.')
    ).toBeInTheDocument()
  }

  expect(
    screen.queryByRole('button', { name: /^documents$/i })
  ).not.toBeInTheDocument()

  expect(
    screen.queryByRole('link', { name: /^documents$/i })
  ).not.toBeInTheDocument()

  expect(
    screen.queryByRole('heading', { name: /^documents$/i })
  ).not.toBeInTheDocument()

  expect(
    screen.queryByRole('form', { name: 'Upload a document' })
  ).not.toBeInTheDocument()

  expect(
    screen.queryByLabelText('Search documents')
  ).not.toBeInTheDocument()

  expect(
    screen.queryByRole('button', { name: /^view$/i })
  ).not.toBeInTheDocument()

  expect(
    screen.queryByRole('button', { name: /^download$/i })
  ).not.toBeInTheDocument()

  expect(container.querySelector('input[type="file"]')).toBeNull()

  const documentRequests = fetchMock.mock.calls.filter(([url]) =>
    /\/documents(?:[/?#]|$)/.test(String(url))
  )

  expect(documentRequests).toHaveLength(0)
})