import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AiSummary from '../src/AiSummary'
import AiSummarySources from '../src/AiSummarySources.jsx'

const weekStart = '2026-12-14'
const weekEnd = '2026-12-20'
const references = [
  { type: 'task', id: 21, date: weekStart, title: 'Read a book' },
  { type: 'event', id: 22, date: '2026-12-15', title: 'School visit' },
  { type: 'observation', id: 23, date: '2026-12-16', title: 'Reading observation' },
  { type: 'document', id: 24, date: '2026-12-17', title: 'Report document' },
]
const task = { id: 21, child_id: 10, title: 'Read a book', description: 'Read for fifteen minutes.', due_date: weekStart, status: 'Not Started', category: 'Academic' }
const event = { id: 22, child_id: 10, title: 'School visit', event_date: '2026-12-15', event_time: '14:30', category: 'School' }
const observation = { id: 23, child_id: 10, title: 'Reading observation', observation_date: '2026-12-16', observation_text: 'A reading activity was observed.', development_area: 'Academic', author_name: 'Demo Teacher' }
const document = { id: 24, child_id: 10, original_name: 'report.pdf', mime_type: 'application/pdf', category: 'Reports', uploader_name: 'Demo Parent' }
let fetchMock

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function renderSources(overrides = {}) {
  return render(<AiSummarySources sources={references} childId={10} token="current-token" weekStart={weekStart} weekEnd={weekEnd} {...overrides} />)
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

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

test('renders all four source types as local links without preloading private record content', () => {
  renderSources()
  const links = screen.getAllByRole('link')
  expect(links).toHaveLength(4)
  for (const link of links) expect(link.getAttribute('href')).toMatch(/^#ai-source-/)
  expect(screen.getAllByText('2026-12-14')).toHaveLength(1)
  expect(fetchMock).not.toHaveBeenCalled()
})

test('loads the exact task using the current token and avoids showing other returned tasks', async () => {
  fetchMock.mockResolvedValue(response({ tasks: [task, { ...task, id: 99, title: 'Another task', description: 'Other task details' }] }))
  renderSources()
  fireEvent.click(screen.getByRole('link', { name: 'Read a book' }))
  expect(await screen.findByText(task.description)).toBeInTheDocument()
  const panel = screen.getByRole('region', { name: 'Source record' })
  expect(panel).toHaveFocus()
  expect(within(panel).queryByText('Other task details')).not.toBeInTheDocument()
  expect(fetchMock.mock.calls[0][0]).toBe('/api/tasks?childId=10')
  expect(fetchMock.mock.calls[0][1]).toEqual(expect.objectContaining({
    headers: { Authorization: 'Bearer current-token' }, cache: 'no-store', signal: expect.any(AbortSignal),
  }))
})

test('opens events from the covered week rather than the current calendar week', async () => {
  fetchMock.mockResolvedValue(response({ events: [event] }))
  renderSources()
  fireEvent.click(screen.getByRole('link', { name: 'School visit' }))
  expect(await screen.findByText('14:30')).toBeInTheDocument()
  expect(fetchMock.mock.calls[0][0]).toBe('/api/events?childId=10&weekStart=2026-12-14')
})

test('opens an observation from the selected child and covered date range', async () => {
  fetchMock.mockResolvedValue(response({ observations: [observation] }))
  renderSources()
  fireEvent.click(screen.getByRole('link', { name: 'Reading observation' }))
  expect(await screen.findByText(observation.observation_text)).toBeInTheDocument()
  expect(screen.getByText('Demo Teacher')).toBeInTheDocument()
  expect(fetchMock.mock.calls[0][0]).toBe('/api/observations?childId=10&from=2026-12-14&to=2026-12-20')
})

test('reuses document details only after the current document list authorizes the record', async () => {
  fetchMock.mockResolvedValue(response({ documents: [document] }))
  renderSources()
  fireEvent.click(screen.getByRole('link', { name: 'Report document' }))
  expect(await screen.findByRole('heading', { name: 'report.pdf' })).toBeInTheDocument()
  const panel = screen.getByRole('region', { name: 'Source record' })
  expect(within(panel).getByRole('button', { name: 'View', exact: true })).toBeEnabled()
  expect(within(panel).getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  expect(fetchMock.mock.calls[0][0]).toBe('/api/children/10/documents')
})

test('document View checks authorization again and closes its blank tab on denial', async () => {
  const tab = { opener: {}, close: vi.fn() }
  vi.spyOn(window, 'open').mockReturnValue(tab)
  fetchMock.mockResolvedValueOnce(response({ documents: [document] }))
    .mockResolvedValueOnce(response({ error: 'Document is not accessible' }, 403))
  renderSources()
  fireEvent.click(screen.getByRole('link', { name: 'Report document' }))
  await screen.findByRole('heading', { name: 'report.pdf' })
  fireEvent.click(screen.getByRole('button', { name: 'View', exact: true }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Document is not accessible')
  expect(fetchMock.mock.calls[1][0]).toBe('/api/children/10/documents/24/view')
  expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer current-token')
  expect(tab.close).toHaveBeenCalledTimes(1)
  expect(tab.opener).toBeNull()
})

test('reopening a previously accessible source rechecks access and hides revoked content', async () => {
  fetchMock.mockResolvedValueOnce(response({ tasks: [task] })).mockResolvedValueOnce(response({}, 403))
  renderSources()
  const link = screen.getByRole('link', { name: 'Read a book' })
  fireEvent.click(link)
  await screen.findByText(task.description)
  fireEvent.click(link)
  expect(screen.queryByText(task.description)).not.toBeInTheDocument()
  expect(await screen.findByRole('alert')).toHaveTextContent('This source is no longer available or you do not have access to it.')
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('a task omitted by the specialist task API remains unavailable', async () => {
  fetchMock.mockResolvedValue(response({ tasks: [{ ...task, id: 99 }] }))
  renderSources({ token: 'specialist-token' })
  fireEvent.click(screen.getByRole('link', { name: 'Read a book' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This source is no longer available or you do not have access to it.')
  expect(screen.queryByText(task.description)).not.toBeInTheDocument()
})

test('does not show a record returned with another child ID', async () => {
  fetchMock.mockResolvedValue(response({ tasks: [{ ...task, child_id: 999 }] }))
  renderSources()
  fireEvent.click(screen.getByRole('link', { name: 'Read a book' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load this source. Please try again.')
  expect(screen.queryByText(task.description)).not.toBeInTheDocument()
})

test.each([401, 403, 404])('handles a %s source response without displaying cached source details', async status => {
  fetchMock.mockResolvedValue(response({ error: 'server message' }, status))
  renderSources()
  fireEvent.click(screen.getByRole('link', { name: 'Read a book' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(status === 401
    ? 'Your session has expired. Please log in again.'
    : 'This source is no longer available or you do not have access to it.')
  expect(screen.queryByText(task.description)).not.toBeInTheDocument()
})

test('retries a failed source read without regenerating the AI summary', async () => {
  fetchMock.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(response({ tasks: [task] }))
  renderSources()
  fireEvent.click(screen.getByRole('link', { name: 'Read a book' }))
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
  expect(await screen.findByText(task.description)).toBeInTheDocument()
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/tasks?childId=10', '/api/tasks?childId=10'])
})

test('ignores the old request when a different source is opened', async () => {
  const pending = deferred()
  fetchMock.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(response({ events: [event] }))
  renderSources()
  fireEvent.click(screen.getByRole('link', { name: 'Read a book' }))
  const oldSignal = fetchMock.mock.calls[0][1].signal
  fireEvent.click(screen.getByRole('link', { name: 'School visit' }))
  expect(oldSignal.aborted).toBe(true)
  await screen.findByText('14:30')
  await act(async () => pending.resolve(response({ tasks: [task] })))
  expect(screen.queryByText(task.description)).not.toBeInTheDocument()
  expect(screen.getByText('14:30')).toBeInTheDocument()
})

test('closing a source cancels its request and returns focus to its link', async () => {
  const pending = deferred()
  fetchMock.mockReturnValue(pending.promise)
  renderSources()
  const link = screen.getByRole('link', { name: 'Read a book' })
  fireEvent.click(link)
  fireEvent.click(screen.getByRole('button', { name: 'Close source' }))
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
  expect(link).toHaveFocus()
  await act(async () => pending.resolve(response({ tasks: [task] })))
  expect(screen.queryByRole('region', { name: 'Source record' })).not.toBeInTheDocument()
})

test.each(['child', 'token', 'week'])('clears source content when the %s changes', async change => {
  fetchMock.mockResolvedValue(response({ tasks: [task] }))
  const { rerender } = renderSources()
  fireEvent.click(screen.getByRole('link', { name: 'Read a book' }))
  await screen.findByText(task.description)
  rerender(<AiSummarySources sources={references} childId={change === 'child' ? 11 : 10}
    token={change === 'token' ? 'another-token' : 'current-token'}
    weekStart={change === 'week' ? '2026-12-21' : weekStart} weekEnd={change === 'week' ? '2026-12-27' : weekEnd} />)
  expect(screen.queryByText(task.description)).not.toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('does not follow provider-supplied URLs or interpret source titles as markup', () => {
  const title = '<script>alert(1)</script>'
  const { container } = renderSources({ sources: [{ ...references[0], title, url: 'javascript:alert(1)', href: 'https://example.test/' }] })
  const link = screen.getByRole('link', { name: title })
  expect(link.getAttribute('href')).toMatch(/^#ai-source-/)
  expect(container.querySelector('script')).toBeNull()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('omits malformed, unknown, duplicate and out-of-week source references', () => {
  renderSources({ sources: [
    references[0], references[0], null,
    { ...references[0], type: 'constructor' },
    { ...references[0], type: 'external' },
    { ...references[0], id: '../99' },
    { ...references[0], id: -1 },
    { ...references[0], id: Number.MAX_SAFE_INTEGER + 1 },
    { ...references[0], date: '2026-12-21' },
    { ...references[0], date: '2026-02-30' },
  ] })
  expect(screen.getAllByRole('link')).toHaveLength(1)
  expect(screen.getByText('Some source references are unavailable.')).toBeInTheDocument()
})

test.each([[], null])('handles missing source metadata safely: %j', sources => {
  renderSources({ sources })
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  expect(screen.getByText(sources ? 'No source references were returned.' : 'Some source references are unavailable.')).toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('does not offer links without an authenticated scope', () => {
  renderSources({ token: '' })
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('does not offer links for an invalid summary date range', () => {
  renderSources({ weekStart: '2026-12-15', weekEnd: null })
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('shows the AI label and covered dates beside the source links after summary generation', async () => {
  fetchMock.mockImplementation(url => Promise.resolve(url === '/api/ai/summaries'
    ? response({ child_id: 10, week_start: weekStart, week_end: weekEnd, status: 'ok', summary: {
      ai_generated: true, text: 'Weekly record overview.', sources: references, disclaimer: 'Review required.',
    } })
    : response({ tasks: [task] })))
  render(<AiSummary child={{ id: 10, first_name: 'Deniz', last_name: 'Demo' }} token="parent-token" />)
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: weekStart } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary' }))
  expect(await screen.findByText('AI-generated')).toBeInTheDocument()
  expect(screen.getByText('Covered week')).toBeInTheDocument()
  expect(screen.getByText('14 Dec 2026 – 20 Dec 2026')).toBeInTheDocument()
  expect(screen.getAllByRole('link')).toHaveLength(4)
  fireEvent.click(screen.getByRole('link', { name: 'Read a book' }))
  await screen.findByText(task.description)
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: '2026-12-21' } })
  expect(screen.queryByText(task.description)).not.toBeInTheDocument()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
})
