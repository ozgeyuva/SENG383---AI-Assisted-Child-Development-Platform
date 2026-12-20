import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AiSummaryFeedback from '../src/AiSummaryFeedback.jsx'
import AiSummary from '../src/AiSummary.jsx'

let fetchMock
const child = { id: 10, first_name: 'Deniz' }
const week = '2026-12-14'
const failure = 'Could not save your feedback. Please try again.'
const reply = (rating = 'helpful', status = 200, id = 41) => ({
  ok: status >= 200 && status < 300, status,
  json: async () => ({ feedback: { summary_id: id, rating } }),
})
function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
function summary(id = 41, audience = 'parent') {
  return { child_id: 10, week_start: week, week_end: '2026-12-20', status: 'ok',
    summary: { id, audience, ai_generated: true, text: 'Synthetic reading summary.', sources: [] } }
}
function api(data) {
  return { ok: true, status: 200, json: async () => data }
}
function generate() {
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: week } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary' }))
}
function controls() {
  render(<AiSummaryFeedback summaryId={41} token="test-session" />)
}
beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('offers accessible Helpful/Incorrect controls without sending feedback automatically', () => {
  controls()
  expect(screen.getByRole('group', { name: 'AI summary feedback' })).toHaveAttribute('aria-busy', 'false')
  expect(screen.getByRole('button', { name: 'Helpful' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByRole('button', { name: 'Incorrect' })).toHaveAttribute('aria-pressed', 'false')
  expect(fetchMock).not.toHaveBeenCalled()
})
test.each(['helpful', 'incorrect'])('submits %s using the authenticated summary ID and marks only the confirmed choice', async rating => {
  fetchMock.mockResolvedValue(reply(rating))
  controls()
  const name = rating === 'helpful' ? 'Helpful' : 'Incorrect'
  fireEvent.click(screen.getByRole('button', { name }))
  expect(await screen.findByText('Feedback saved. Thank you.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
  const [url, options] = fetchMock.mock.calls[0]
  expect(url).toBe('/api/ai/summaries/41/feedback')
  expect(options.method).toBe('POST')
  expect(options.headers.Authorization).toBe('Bearer test-session')
  expect(JSON.parse(options.body)).toEqual({ rating })
  expect(options.cache).toBe('no-store')
})
test('disables both controls while sending and prevents duplicate submissions', async () => {
  const pending = deferred()
  fetchMock.mockReturnValue(pending.promise)
  controls()
  fireEvent.click(screen.getByRole('button', { name: 'Helpful' }))
  fireEvent.click(screen.getByRole('button', { name: 'Incorrect' }))
  expect(screen.getByText('Saving feedback...')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Helpful' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Incorrect' })).toBeDisabled()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('Feedback saved. Thank you.')).not.toBeInTheDocument()
  await act(async () => pending.resolve(reply()))
  expect(screen.getByRole('button', { name: 'Incorrect' })).toBeEnabled()
})
test('allows a confirmed choice to be changed', async () => {
  fetchMock.mockResolvedValueOnce(reply()).mockResolvedValueOnce(reply('incorrect'))
  controls()
  fireEvent.click(screen.getByRole('button', { name: 'Helpful' }))
  await screen.findByText('Feedback saved. Thank you.')
  fireEvent.click(screen.getByRole('button', { name: 'Incorrect' }))
  await screen.findByText('Feedback saved. Thank you.')
  expect(screen.getByRole('button', { name: 'Helpful' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByRole('button', { name: 'Incorrect' })).toHaveAttribute('aria-pressed', 'true')
})
test('server failure permits retrying the attempted choice without claiming success', async () => {
  fetchMock.mockResolvedValueOnce(reply('incorrect', 503)).mockResolvedValueOnce(reply('incorrect'))
  controls()
  fireEvent.click(screen.getByRole('button', { name: 'Incorrect' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(failure)
  expect(screen.getByRole('button', { name: 'Incorrect' })).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
  await screen.findByText('Feedback saved. Thank you.')
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ rating: 'incorrect' })
})
test('a failed change preserves the last confirmed choice', async () => {
  fetchMock.mockResolvedValueOnce(reply()).mockRejectedValueOnce(new Error('offline'))
  controls()
  fireEvent.click(screen.getByRole('button', { name: 'Helpful' }))
  await screen.findByText('Feedback saved. Thank you.')
  fireEvent.click(screen.getByRole('button', { name: 'Incorrect' }))
  await screen.findByRole('alert')
  expect(screen.getByRole('button', { name: 'Helpful' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Incorrect' })).toHaveAttribute('aria-pressed', 'false')
})
test.each([401, 403])('explains an authorization failure %s without offering a network retry', async status => {
  fetchMock.mockResolvedValue(reply('helpful', status))
  controls()
  fireEvent.click(screen.getByRole('button', { name: 'Helpful' }))
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent(status === 401 ? /session has expired/ : /no longer accessible/)
  expect(screen.queryByRole('button', { name: 'Try Again' })).not.toBeInTheDocument()
})
test.each([
  { ok: true, status: 200, json: async () => { throw new Error('HTML'); } },
  reply('helpful', 200, 99), reply('incorrect'),
])('does not claim success for a malformed or mismatched response', async response => {
  fetchMock.mockResolvedValue(response)
  controls()
  fireEvent.click(screen.getByRole('button', { name: 'Helpful' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(failure)
})
test('times out, aborts and ignores a late success before allowing retry', async () => {
  vi.useFakeTimers()
  const pending = deferred()
  fetchMock.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(reply())
  controls()
  fireEvent.click(screen.getByRole('button', { name: 'Helpful' }))
  await act(async () => vi.advanceTimersByTimeAsync(20_000))
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
  expect(screen.getByRole('alert')).toHaveTextContent(failure)
  await act(async () => pending.resolve(reply()))
  expect(screen.queryByText('Feedback saved. Thank you.')).not.toBeInTheDocument()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try Again' })))
  expect(screen.getByText('Feedback saved. Thank you.')).toBeInTheDocument()
})
test('cancels an in-flight request on unmount', async () => {
  const pending = deferred()
  fetchMock.mockReturnValue(pending.promise)
  const view = render(<AiSummaryFeedback summaryId={41} token="test-session" />)
  fireEvent.click(screen.getByRole('button', { name: 'Helpful' }))
  const signal = fetchMock.mock.calls[0][1].signal
  view.unmount()
  expect(signal.aborted).toBe(true)
  await act(async () => pending.resolve(reply()))
})
test.each(['parent', 'specialist'])('%s sees feedback only after a successful summary generation', async audience => {
  fetchMock.mockResolvedValue(api(summary(41, audience)))
  render(<AiSummary child={child} token="session" />)
  expect(screen.queryByRole('group', { name: 'AI summary feedback' })).not.toBeInTheDocument()
  generate()
  expect(await screen.findByRole('group', { name: 'AI summary feedback' })).toBeInTheDocument()
})
test('loading, empty weeks and failures do not offer feedback targets', async () => {
  const pending = deferred()
  fetchMock.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({}) })
  render(<AiSummary child={child} token="session" />)
  generate()
  expect(screen.queryByRole('button', { name: 'Helpful' })).not.toBeInTheDocument()
  await act(async () => pending.resolve(api({ ...summary(), status: 'no_records', summary: null })))
  expect(screen.getByText('There are no records for this week yet.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Helpful' })).not.toBeInTheDocument()
  generate()
  await screen.findByRole('alert')
  expect(screen.queryByRole('button', { name: 'Helpful' })).not.toBeInTheDocument()
})
test('regenerating clears the prior vote and sends future feedback to the new summary', async () => {
  fetchMock.mockResolvedValueOnce(api(summary())).mockResolvedValueOnce(reply())
    .mockResolvedValueOnce(api(summary(42))).mockResolvedValueOnce(reply('incorrect', 200, 42))
  render(<AiSummary child={child} token="session" />)
  generate()
  fireEvent.click(await screen.findByRole('button', { name: 'Helpful' }))
  await screen.findByText('Feedback saved. Thank you.')
  generate()
  expect(await screen.findByRole('button', { name: 'Helpful' })).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(screen.getByRole('button', { name: 'Incorrect' }))
  await screen.findByText('Feedback saved. Thank you.')
  expect(fetchMock.mock.calls[3][0]).toBe('/api/ai/summaries/42/feedback')
})
test.each(['child', 'session', 'week'])('changing %s aborts old feedback and clears its selection', async changed => {
  const pending = deferred()
  fetchMock.mockResolvedValueOnce(api(summary())).mockReturnValueOnce(pending.promise)
  const view = render(<AiSummary child={child} token="session" />)
  generate()
  fireEvent.click(await screen.findByRole('button', { name: 'Helpful' }))
  const signal = fetchMock.mock.calls[1][1].signal
  if (changed === 'week') fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: '2026-12-21' } })
  else view.rerender(<AiSummary child={changed === 'child' ? { id: 11, first_name: 'Other' } : child} token={changed === 'session' ? 'new-session' : 'session'} />)
  expect(signal.aborted).toBe(true)
  await act(async () => pending.resolve(reply()))
  expect(screen.queryByText('Feedback saved. Thank you.')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Helpful' })).not.toBeInTheDocument()
})
