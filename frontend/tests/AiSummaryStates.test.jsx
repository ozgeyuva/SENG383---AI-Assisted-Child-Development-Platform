import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AiSummary from '../src/AiSummary.jsx'

const child = { id: 10, first_name: 'Deniz', last_name: 'Demo' }
const week = '2026-12-14'
const failure = 'The AI summary could not be generated. Please try again.'
let fetchMock

function data(text = 'A reading activity was recorded.', start = week) {
  return {
    child_id: 10, week_start: start,
    week_end: start === week ? '2026-12-20' : '2026-12-27',
    status: 'ok',
    summary: { ai_generated: true, text, sources: [], disclaimer: 'Review required.' },
  }
}

function response(body = data(), status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

function start() {
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: week } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary', exact: true }))
}

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('a no-records response replaces the old summary and its source links', async () => {
  const first = data()
  first.summary.sources = [{ type: 'task', id: 21, title: 'Reading task', date: week }]
  const empty = { ...data('', '2026-12-21'), status: 'no_records', summary: null }
  fetchMock.mockResolvedValueOnce(response(first)).mockResolvedValueOnce(response(empty))
  render(<AiSummary child={child} token="parent-token" />)
  start()
  await screen.findByRole('link', { name: 'Reading task' })
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: '2026-12-21' } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary', exact: true }))
  expect(await screen.findByText('There are no records for this week yet.')).toBeInTheDocument()
  expect(screen.queryByText('AI-generated')).not.toBeInTheDocument()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try Again' })).not.toBeInTheDocument()
})

test.each(['parent', 'specialist'])('retry preserves the child, week and current %s session', async role => {
  fetchMock.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(response())
  render(<AiSummary child={child} token={`${role}-token`} />)
  start()
  expect(await screen.findByRole('alert')).toHaveTextContent(failure)
  expect(screen.getByLabelText('Week starting')).toHaveValue(week)
  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
  expect(await screen.findByText('AI-generated')).toBeInTheDocument()
  const requests = fetchMock.mock.calls
  expect(requests).toHaveLength(2)
  for (const [url, options] of requests) {
    expect(url).toBe('/api/ai/summaries')
    expect(options.headers.Authorization).toBe(`Bearer ${role}-token`)
    expect(JSON.parse(options.body)).toEqual({ child_id: 10, week_start: week })
  }
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test.each(['', '   '])('an empty server error still displays a failure message and retry: %j', async error => {
  fetchMock.mockResolvedValue(response({ status: 'failed', error }, 502))
  render(<AiSummary child={child} token="parent-token" />)
  start()
  expect(await screen.findByRole('alert')).toHaveTextContent(failure)
  expect(screen.getByRole('button', { name: 'Try Again' })).toBeEnabled()
})

test.each([408, 429])('permits an explicit retry after HTTP %s without retrying automatically', async status => {
  fetchMock.mockResolvedValue(response({ error: 'Please try again later.' }, status))
  render(<AiSummary child={child} token="parent-token" />)
  start()
  expect(await screen.findByRole('alert')).toHaveTextContent('Please try again later.')
  expect(screen.getByRole('button', { name: 'Try Again' })).toBeEnabled()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('a stalled fetch stops loading after 20 seconds and offers retry', async () => {
  vi.useFakeTimers()
  const pending = deferred()
  fetchMock.mockReturnValue(pending.promise)
  render(<AiSummary child={child} token="parent-token" />)
  start()
  const signal = fetchMock.mock.calls[0][1].signal
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
  expect(signal.aborted).toBe(true)
  expect(screen.getByRole('alert')).toHaveTextContent(failure)
  expect(screen.getByRole('button', { name: 'Try Again' })).toBeEnabled()
  expect(screen.getByRole('form')).toHaveAttribute('aria-busy', 'false')
  expect(screen.getByLabelText('Week starting')).toHaveValue(week)
  await act(async () => pending.resolve(response()))
  expect(screen.queryByText('AI-generated')).not.toBeInTheDocument()
})

test('the timeout also covers an unfinished response body', async () => {
  vi.useFakeTimers()
  const body = deferred()
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: () => body.promise })
  render(<AiSummary child={child} token="parent-token" />)
  start()
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
  expect(screen.getByRole('alert')).toHaveTextContent(failure)
  expect(screen.getByRole('button', { name: 'Try Again' })).toBeEnabled()
  await act(async () => body.resolve(data()))
  expect(screen.queryByText('AI-generated')).not.toBeInTheDocument()
})

test('a late timed-out response cannot replace the result of a successful retry', async () => {
  vi.useFakeTimers()
  const old = deferred()
  fetchMock.mockReturnValueOnce(old.promise).mockResolvedValueOnce(response(data('Fresh retry result.')))
  render(<AiSummary child={child} token="parent-token" />)
  start()
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try Again' })) })
  expect(screen.getByText('Fresh retry result.')).toBeInTheDocument()
  await act(async () => old.resolve(response(data('Old timed-out result.'))))
  expect(screen.queryByText('Old timed-out result.')).not.toBeInTheDocument()
  expect(screen.getByText('Fresh retry result.')).toBeInTheDocument()
  expect(vi.getTimerCount()).toBe(0)
})

test('an old request finishing cannot cancel the independent timeout of a retry', async () => {
  vi.useFakeTimers()
  const old = deferred()
  const retry = deferred()
  fetchMock.mockReturnValueOnce(old.promise).mockReturnValueOnce(retry.promise)
  render(<AiSummary child={child} token="parent-token" />)
  start()
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); old.resolve(response()) })
  expect(screen.getByRole('button', { name: 'Generating...' })).toBeDisabled()
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
  expect(screen.getByRole('alert')).toHaveTextContent(failure)
  expect(fetchMock.mock.calls[1][1].signal.aborted).toBe(true)
  await act(async () => retry.resolve(response()))
})

test('changing the week cancels the timeout without showing a generation error', async () => {
  vi.useFakeTimers()
  const pending = deferred()
  fetchMock.mockReturnValue(pending.promise)
  render(<AiSummary child={child} token="parent-token" />)
  start()
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: '2026-12-21' } })
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Generate Summary', exact: true })).toBeEnabled()
  expect(vi.getTimerCount()).toBe(0)
  await act(async () => pending.resolve(response()))
})

test('unmount clears the active timeout and aborts the request', async () => {
  vi.useFakeTimers()
  const pending = deferred()
  fetchMock.mockReturnValue(pending.promise)
  const { unmount } = render(<AiSummary child={child} token="parent-token" />)
  start()
  const signal = fetchMock.mock.calls[0][1].signal
  unmount()
  expect(signal.aborted).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
  await act(async () => pending.resolve(response()))
})
