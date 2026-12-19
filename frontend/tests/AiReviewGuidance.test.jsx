import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AiSummary from '../src/AiSummary.jsx'

const child = { id: 10, first_name: 'Deniz', last_name: 'Demo' }
const weekStart = '2026-12-14'
let fetchMock

function summary(audience = 'parent', disclaimer = 'Review with an adult.') {
  return {
    child_id: 10, week_start: weekStart, week_end: '2026-12-20', status: 'ok',
    summary: { ai_generated: true, audience, text: 'Reading practice was recorded this week.', disclaimer, sources: [] },
  }
}

function response(data = summary(), status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data }
}

function generate() {
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: weekStart } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary', exact: true }))
}

function assertGuidance(scope = screen) {
  const notice = scope.getByRole('region', { name: 'For information only' })
  expect(notice).toHaveTextContent('Human review is required.')
  expect(notice).toHaveTextContent('AI summaries may contain mistakes.')
  expect(notice).toHaveTextContent('Review the source records before using this summary.')
  expect(notice).toHaveTextContent('does not provide diagnoses, treatment recommendations or autonomous decisions')
  expect(notice).toHaveTextContent('Decisions remain with the parent or a qualified specialist.')
  return notice
}

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

test('explains the review requirement before generation without making a provider request', () => {
  render(<AiSummary child={child} token="parent-token" />)
  const notice = assertGuidance()
  expect(screen.getByRole('form', { name: 'Generate a weekly AI summary' }))
    .toHaveAttribute('aria-describedby', notice.id)
  expect(fetchMock).not.toHaveBeenCalled()
})

test.each(['parent', 'specialist'])('places review guidance before the generated text for a %s summary', async audience => {
  fetchMock.mockResolvedValue(response(summary(audience)))
  render(<AiSummary child={child} token={`${audience}-token`} />)
  generate()
  const output = await screen.findByText('Reading practice was recorded this week.')
  const notice = assertGuidance()
  expect(notice.compareDocumentPosition(output) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getAllByRole('region', { name: 'For information only' })).toHaveLength(1)
  expect(screen.getByRole('status')).toHaveAttribute('aria-describedby', notice.id)
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${audience}-token`)
})

test.each([undefined, '   '])('retains its own guidance when the API disclaimer is missing or blank: %j', async disclaimer => {
  const data = summary()
  data.summary.disclaimer = disclaimer
  fetchMock.mockResolvedValue(response(data))
  render(<AiSummary child={child} token="parent-token" />)
  generate()
  await screen.findByText('AI-generated')
  assertGuidance()
})

test('keeps guidance visible while generation is pending', async () => {
  let finish
  fetchMock.mockImplementation(() => new Promise(resolve => { finish = resolve }))
  render(<AiSummary child={child} token="parent-token" />)
  generate()
  expect(screen.getByRole('button', { name: 'Generating...' })).toBeDisabled()
  assertGuidance()
  await act(async () => finish(response()))
  assertGuidance()
})

test.each(['no_records', 'failed'])('retains guidance in the %s state without presenting a generated decision', async status => {
  fetchMock.mockResolvedValue(response({
    child_id: 10, week_start: weekStart, week_end: '2026-12-20', status, summary: null,
    error: 'The AI summary could not be generated. Please try again.',
  }, status === 'failed' ? 502 : 200))
  render(<AiSummary child={child} token="parent-token" />)
  generate()
  if (status === 'failed') await screen.findByRole('alert')
  else await screen.findByText('There are no records for this week yet.')
  assertGuidance()
  expect(screen.queryByText('AI-generated')).not.toBeInTheDocument()
})

test('generating and reading the summary does not trigger an automatic task or record mutation', async () => {
  fetchMock.mockResolvedValue(response())
  render(<AiSummary child={child} token="parent-token" />)
  generate()
  await screen.findByText('AI-generated')
  assertGuidance()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock.mock.calls[0][0]).toBe('/api/ai/summaries')
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ child_id: 10, week_start: weekStart })
  expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['Generate Summary'])
})

test('switching children clears the old output while keeping the review requirement', async () => {
  fetchMock.mockResolvedValue(response())
  const { rerender } = render(<AiSummary child={child} token="parent-token" />)
  generate()
  await screen.findByText('AI-generated')
  rerender(<AiSummary child={{ ...child, id: 11, first_name: 'Ece' }} token="parent-token" />)
  expect(screen.queryByText('Reading practice was recorded this week.')).not.toBeInTheDocument()
  assertGuidance()
})

test('separate summary cards associate their own forms with distinct guidance regions', () => {
  render(<>
    <AiSummary child={child} token="parent-token" />
    <AiSummary child={{ ...child, id: 11, first_name: 'Ece' }} token="parent-token" />
  </>)
  const cards = screen.getAllByRole('region', { name: 'AI Summary' })
  const ids = cards.map(card => {
    const scope = within(card)
    const notice = assertGuidance(scope)
    expect(scope.getByRole('form')).toHaveAttribute('aria-describedby', notice.id)
    return notice.id
  })
  expect(new Set(ids).size).toBe(2)
})
