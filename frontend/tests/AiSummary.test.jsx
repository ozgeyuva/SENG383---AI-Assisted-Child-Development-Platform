import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AiSummary from '../src/AiSummary'
import sparkIcon from '../src/assets/ai-summary-spark.svg'

const child = { id: 10, first_name: 'Deniz', last_name: 'Demo' }
const otherChild = { id: 11, first_name: 'Ece', last_name: 'Demo' }
const week = '2026-12-14'
const failure = 'The AI summary could not be generated. Please try again.'
let fetchMock

function summaryData(overrides = {}) {
  return {
    child_id: 10,
    week_start: week,
    week_end: '2026-12-20',
    status: 'ok',
    summary: {
      ai_generated: true,
      audience: 'parent',
      provider: 'mock',
      text: 'Reading practice was recorded this week.',
      disclaimer: 'Please review with an adult.',
      sources: [],
    },
    ...overrides,
  }
}

function respond(data = summaryData(), status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data }
}

function selectWeek(value = week) {
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value } })
}

function submit() {
  fireEvent.submit(screen.getByRole('form', { name: 'Generate a weekly AI summary' }))
}

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('waits for an explicit generation request and uses the local Figma asset', () => {
  const { container } = render(<AiSummary child={child} token="parent-token" />)
  expect(fetchMock).not.toHaveBeenCalled()
  expect(screen.getByText('Deniz Demo')).toBeInTheDocument()
  expect(container.querySelector('img')).toHaveAttribute('src', sparkIcon)
  expect(container.querySelector('img')).toHaveAttribute('width', '24')
  expect(screen.getByText(/Human review is required/)).toBeInTheDocument()
})

test('sends the selected week, child and session token and displays the response', async () => {
  fetchMock.mockResolvedValue(respond())
  render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()

  expect(await screen.findByText('Reading practice was recorded this week.')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const [url, options] = fetchMock.mock.calls[0]
  expect(url).toBe('/api/ai/summaries')
  expect(options.method).toBe('POST')
  expect(options.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer parent-token' })
  expect(JSON.parse(options.body)).toEqual({ child_id: 10, week_start: week })
  expect(options.cache).toBe('no-store')
  expect(screen.getByText('AI-generated')).toBeInTheDocument()
  expect(screen.getByText('Please review with an adult.')).toBeInTheDocument()
  expect(screen.getByText('14 Dec 2026 – 20 Dec 2026')).toBeInTheDocument()
})

test('rejects a non-Monday before contacting the API', () => {
  render(<AiSummary child={child} token="parent-token" />)
  selectWeek('2026-12-15')
  submit()
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a Monday for the start of the week.')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('does not send a request without a selected child', () => {
  render(<AiSummary child={null} token="parent-token" />)
  expect(screen.getByRole('button', { name: 'Generate Summary' })).toBeDisabled()
  submit()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('does not send a request without a session token', () => {
  render(<AiSummary child={child} token={null} />)
  expect(screen.getByRole('button', { name: 'Generate Summary' })).toBeDisabled()
  submit()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('shows the no-records state without a generated result', async () => {
  fetchMock.mockResolvedValue(respond(summaryData({ status: 'no_records', summary: null })))
  render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()
  expect(await screen.findByText('There are no records for this week yet.')).toBeInTheDocument()
  expect(screen.queryByText('AI-generated')).not.toBeInTheDocument()
})

test('shows access denied and does not offer an automatic provider retry', async () => {
  fetchMock.mockResolvedValue(respond({ error: 'Child profile is not accessible.' }, 403))
  render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()
  expect(await screen.findByRole('alert')).toHaveTextContent('Child profile is not accessible.')
  expect(screen.queryByRole('button', { name: 'Try Again' })).not.toBeInTheDocument()
  expect(screen.queryByText('AI-generated')).not.toBeInTheDocument()
})

test('can retry after a provider failure using the same child and week', async () => {
  fetchMock.mockResolvedValueOnce(respond({ status: 'failed', error: failure }, 502))
    .mockResolvedValueOnce(respond())
  render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()
  expect(await screen.findByRole('alert')).toHaveTextContent(failure)
  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
  expect(await screen.findByText('AI-generated')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[0][1].body)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('recovers from a network error without losing the selected week', async () => {
  fetchMock.mockRejectedValueOnce(new Error('Connection failed')).mockResolvedValueOnce(respond())
  render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()
  expect(await screen.findByRole('alert')).toHaveTextContent(failure)
  expect(screen.getByLabelText('Week starting')).toHaveValue(week)
  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
  expect(await screen.findByText('AI-generated')).toBeInTheDocument()
})

test('prevents duplicate submits and disables the pending generation button', async () => {
  const pending = deferred()
  fetchMock.mockReturnValue(pending.promise)
  render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  act(() => { submit(); submit() })
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Generating...' })).toBeDisabled()
  await act(async () => pending.resolve(respond()))
  expect(screen.getByText('AI-generated')).toBeInTheDocument()
})

test('clears an existing result immediately when the week changes', async () => {
  fetchMock.mockResolvedValue(respond())
  render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()
  await screen.findByText('AI-generated')
  selectWeek('2026-12-21')
  expect(screen.queryByText('Reading practice was recorded this week.')).not.toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('aborts an old week request and ignores its result even if fetch resolves later', async () => {
  const pending = deferred()
  fetchMock.mockReturnValue(pending.promise)
  render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()
  const signal = fetchMock.mock.calls[0][1].signal
  selectWeek('2026-12-21')
  expect(signal.aborted).toBe(true)
  await act(async () => pending.resolve(respond()))
  expect(screen.queryByText('AI-generated')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Generate Summary' })).toBeEnabled()
})

test.each(['child', 'token'])('clears a summary when the %s changes', async scope => {
  fetchMock.mockResolvedValue(respond())
  const { rerender } = render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()
  await screen.findByText('AI-generated')
  rerender(<AiSummary child={scope === 'child' ? otherChild : child} token={scope === 'token' ? 'other-token' : 'parent-token'} />)
  expect(screen.queryByText('AI-generated')).not.toBeInTheDocument()
})

test('aborts an outstanding request on unmount', async () => {
  const pending = deferred()
  fetchMock.mockReturnValue(pending.promise)
  const { unmount } = render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()
  const signal = fetchMock.mock.calls[0][1].signal
  unmount()
  expect(signal.aborted).toBe(true)
  await act(async () => pending.resolve(respond()))
})

test.each([
  ['a different child', { child_id: 11 }],
  ['a different week', { week_start: '2026-12-21', week_end: '2026-12-27' }],
  ['an invalid result', { summary: { ai_generated: true, text: '' } }],
])('does not display %s returned by the API', async (_label, overrides) => {
  fetchMock.mockResolvedValue(respond(summaryData(overrides)))
  render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()
  expect(await screen.findByRole('alert')).toHaveTextContent(failure)
  expect(screen.queryByText('AI-generated')).not.toBeInTheDocument()
})

test('renders model output as text instead of HTML', async () => {
  const text = '<img src=x onerror=alert(1)> Review the recorded activity.'
  const data = summaryData()
  data.summary.text = text
  fetchMock.mockResolvedValue(respond(data))
  const { container } = render(<AiSummary child={child} token="parent-token" />)
  selectWeek()
  submit()
  expect(await screen.findByText(text)).toBeInTheDocument()
  expect(container.querySelector('.ai-summary-result img')).toBeNull()
})
