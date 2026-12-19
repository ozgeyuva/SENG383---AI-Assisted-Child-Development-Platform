import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AiPersistedSuggestions from '../src/AiPersistedSuggestions.jsx'
import AiSummary from '../src/AiSummary.jsx'
import { dismissalKey, persistDismissal, readDismissals } from '../src/aiDismissalStore'

const suggestions = [
  { id: 'read-1', category: 'Academic', title: 'Read together', explanation: 'Read for five minutes.' },
  { id: 'group-2', category: 'Social', title: 'Group activity', explanation: 'Share a group activity.' },
]
const weekStart = '2026-12-14'
const weekEnd = '2026-12-20'
const key = dismissalKey(7, 10, weekStart, weekEnd)
let fetchMock

function props(overrides = {}) {
  return { parentId: 7, childId: 10, weekStart, weekEnd, scopeKey: 'session-1:child-10', suggestions, childName: 'Deniz', ...overrides }
}

function dismiss(index = 0) {
  const card = within(screen.getByRole('article', { name: suggestions[index].title }))
  fireEvent.click(card.getByRole('button', { name: 'Dismiss', exact: true }))
}

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

beforeEach(() => {
  window.localStorage.clear()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

test('Dismiss persists only scoped IDs and removes just the selected card', async () => {
  render(<AiPersistedSuggestions {...props()} />)
  dismiss()
  expect(await screen.findByText('Suggestion dismissed.')).toBeInTheDocument()
  expect(screen.queryByRole('article', { name: suggestions[0].title })).not.toBeInTheDocument()
  expect(screen.getByRole('article', { name: suggestions[1].title })).toBeInTheDocument()
  expect(JSON.parse(window.localStorage.getItem(key))).toEqual({ version: 1, ids: ['read-1'] })
  expect(window.localStorage.getItem(key)).not.toContain(suggestions[0].title)
  expect(window.localStorage.getItem(key)).not.toContain(suggestions[0].explanation)
  expect(window.localStorage.getItem(key)).not.toContain('session-1')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('a remount restores the dismissed filter before showing suggestions', async () => {
  const mounted = render(<AiPersistedSuggestions {...props()} />)
  dismiss()
  await screen.findByText('Suggestion dismissed.')
  mounted.unmount()
  render(<AiPersistedSuggestions {...props({ scopeKey: 'new-session-same-parent' })} />)
  expect(screen.queryByRole('article', { name: suggestions[0].title })).not.toBeInTheDocument()
  expect(screen.getAllByRole('article')).toHaveLength(1)
})

test.each(['parent', 'child', 'week'])('dismissal does not affect another %s scope', change => {
  persistDismissal(key, 'read-1')
  const changed = change === 'parent' ? { parentId: 8 }
    : change === 'child' ? { childId: 11 }
      : { weekStart: '2026-12-21', weekEnd: '2026-12-27' }
  render(<AiPersistedSuggestions {...props(changed)} />)
  expect(screen.getAllByRole('article')).toHaveLength(2)
})

test('AiSummary uses the selected child owner and restores IDs after a new login token', async () => {
  const child = { id: 10, parent_id: 7, first_name: 'Deniz', last_name: 'Demo' }
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({
    child_id: 10, week_start: weekStart, week_end: weekEnd, status: 'ok',
    summary: { ai_generated: true, audience: 'parent', text: 'Weekly summary.', sources: [], suggestions },
  }) })
  async function generate() {
    fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: weekStart } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate Summary', exact: true }))
    await screen.findByText('AI-generated')
  }
  const mounted = render(<AiSummary child={child} token="first-token" />)
  await generate()
  dismiss()
  await screen.findByText('Suggestion dismissed.')
    expect(fetchMock).toHaveBeenLastCalledWith(
    '/api/ai/suggestions/dismiss',
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({
        Authorization: 'Bearer first-token'
      }),
      body: JSON.stringify({
        child_id: 10,
        week_start: weekStart,
        suggestion_id: suggestions[0].id
      })
    })
  )
  mounted.unmount()
  render(<AiSummary child={child} token="renewed-token" />)
  await generate()
  expect(screen.queryByRole('article', { name: suggestions[0].title })).not.toBeInTheDocument()
  expect(screen.getByRole('article', { name: suggestions[1].title })).toBeInTheDocument()
  expect(window.localStorage.getItem(key)).not.toContain('token')
})

test('a storage write failure keeps the card and offers another Dismiss attempt', async () => {
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded') })
  render(<AiPersistedSuggestions {...props()} />)
  dismiss()
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not dismiss this suggestion.')
  expect(screen.getByRole('article', { name: suggestions[0].title })).toBeInTheDocument()
  expect(screen.queryByText('Suggestion dismissed.')).not.toBeInTheDocument()
  write.mockRestore()
  dismiss()
  expect(await screen.findByText('Suggestion dismissed.')).toBeInTheDocument()
})

test('a silently dropped write is not reported as persistent success', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {})
  render(<AiPersistedSuggestions {...props()} />)
  dismiss()
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not dismiss this suggestion.')
  expect(screen.getByRole('article', { name: suggestions[0].title })).toBeInTheDocument()
})

test('a storage read failure is visible and can be retried without clearing preferences', () => {
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Storage blocked') })
  render(<AiPersistedSuggestions {...props()} />)
  expect(screen.getByRole('alert')).toHaveTextContent('Could not restore your dismissed suggestions.')
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
  read.mockRestore()
  fireEvent.click(screen.getByRole('button', { name: 'Try Again', exact: true }))
  expect(screen.getAllByRole('article')).toHaveLength(2)
})

test('malformed preferences are not silently discarded', () => {
  window.localStorage.setItem(key, '{broken')
  render(<AiPersistedSuggestions {...props()} />)
  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(window.localStorage.getItem(key)).toBe('{broken')
  window.localStorage.setItem(key, JSON.stringify({ version: 1, ids: ['read-1'] }))
  fireEvent.click(screen.getByRole('button', { name: 'Try Again', exact: true }))
  expect(screen.queryByRole('article', { name: suggestions[0].title })).not.toBeInTheDocument()
})

test('a failed supplied backend callback does not remove the card or write a local dismissal', async () => {
  const onDismiss = vi.fn().mockRejectedValue(new Error('Forbidden'))
  render(<AiPersistedSuggestions {...props({ onDismiss })} />)
  dismiss()
  await screen.findByRole('alert')
  expect(window.localStorage.getItem(key)).toBeNull()
  expect(screen.getByRole('article', { name: suggestions[0].title })).toBeInTheDocument()
})

test('scope changes abort pending callbacks before any late preference write', async () => {
  const pending = deferred()
  const onDismiss = vi.fn().mockReturnValue(pending.promise)
  const mounted = render(<AiPersistedSuggestions {...props({ onDismiss })} />)
  dismiss()
  const signal = onDismiss.mock.calls[0][1].signal
  mounted.rerender(<AiPersistedSuggestions {...props({ parentId: 8, scopeKey: 'new-parent', onDismiss })} />)
  expect(signal.aborted).toBe(true)
  await act(async () => pending.resolve(true))
  expect(window.localStorage.getItem(key)).toBeNull()
  expect(screen.getAllByRole('article')).toHaveLength(2)
})

test('a supplied backend callback is acknowledged before local persistence', async () => {
  const pending = deferred()
  const onDismiss = vi.fn().mockReturnValue(pending.promise)
  render(<AiPersistedSuggestions {...props({ onDismiss })} />)
  dismiss()
  expect(window.localStorage.getItem(key)).toBeNull()
  expect(screen.getAllByRole('article')).toHaveLength(2)
  await act(async () => pending.resolve(true))
  expect(readDismissals(key)).toEqual(['read-1'])
  expect(screen.getAllByRole('article')).toHaveLength(1)
})

test('duplicate Dismiss clicks run one pending callback', async () => {
  const pending = deferred()
  const onDismiss = vi.fn().mockReturnValue(pending.promise)
  render(<AiPersistedSuggestions {...props({ onDismiss })} />)
  const button = within(screen.getByRole('article', { name: suggestions[0].title })).getByRole('button', { name: 'Dismiss', exact: true })
  act(() => { fireEvent.click(button); fireEvent.click(button) })
  expect(onDismiss).toHaveBeenCalledTimes(1)
  await act(async () => pending.resolve(true))
})

test('storage events apply dismissals from another tab', () => {
  render(<AiPersistedSuggestions {...props()} />)
  act(() => {
    window.localStorage.setItem(key, JSON.stringify({ version: 1, ids: ['read-1'] }))
    window.dispatchEvent(new StorageEvent('storage', { key }))
  })
  expect(screen.queryByRole('article', { name: suggestions[0].title })).not.toBeInTheDocument()
})

test('storage events for another parent do not affect this list', () => {
  render(<AiPersistedSuggestions {...props()} />)
  act(() => {
    const other = dismissalKey(8, 10, weekStart, weekEnd)
    window.localStorage.setItem(other, JSON.stringify({ version: 1, ids: ['read-1'] }))
    window.dispatchEvent(new StorageEvent('storage', { key: other }))
  })
  expect(screen.getAllByRole('article')).toHaveLength(2)
})

test('two lists in the same tab stay synchronized for the same scope', async () => {
  const mounted = render(<><AiPersistedSuggestions {...props()} /><AiPersistedSuggestions {...props()} /></>)
  const firstList = mounted.container.querySelector('.ai-persisted-suggestions')
  fireEvent.click(within(firstList).getAllByRole('button', { name: 'Dismiss', exact: true })[0])
  await screen.findByText('Suggestion dismissed.')
  expect(screen.queryAllByRole('article', { name: suggestions[0].title })).toHaveLength(0)
})

test('without a stable parent scope local Dismiss remains unavailable', () => {
  const read = vi.spyOn(Storage.prototype, 'getItem')
  render(<AiPersistedSuggestions {...props({ parentId: undefined })} />)
  expect(screen.getAllByRole('button', { name: 'Dismiss', exact: true }).every(button => button.disabled)).toBe(true)
  expect(read).not.toHaveBeenCalled()
})

test('writes merge with fresh stored IDs rather than replacing another dismissal', () => {
  persistDismissal(key, 'read-1')
  persistDismissal(key, 'group-2')
  persistDismissal(key, 'read-1')
  expect(readDismissals(key)).toEqual(['read-1', 'group-2'])
})

test('numeric suggestion IDs use a stable serialized identity', async () => {
  render(<AiPersistedSuggestions {...props({ suggestions: [{ ...suggestions[0], id: 21 }] })} />)
  dismiss()
  await screen.findByText('Suggestion dismissed.')
  expect(readDismissals(key)).toEqual(['21'])
})
