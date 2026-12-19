import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AiSuggestionCards from '../src/AiSuggestionCards.jsx'
import AiSummary from '../src/AiSummary.jsx'

const suggestions = [
  { id: 'study-1', category: 'Study habits', title: 'Start with a short review before homework.', explanation: 'A quick 5-minute review of the day’s lessons can improve understanding and retention.' },
  { id: 'social-2', category: 'Social skills', title: 'Encourage group activities to build collaboration.', explanation: 'Participating in team activities can help Theo develop communication skills and confidence.' },
]
let onApply
let onSave
let onDismiss
let fetchMock

function props(overrides = {}) {
  return { scopeKey: 'parent-7:child-10:2026-12-14', childName: 'Theo', suggestions, onApply, onSave, onDismiss, ...overrides }
}

function card(index = 0) {
  return within(screen.getByRole('article', { name: suggestions[index].title }))
}

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

beforeEach(() => {
  onApply = vi.fn()
  onSave = vi.fn()
  onDismiss = vi.fn()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

test('renders category, title, explanation and all three Figma action buttons', () => {
  render(<AiSuggestionCards {...props()} />)
  expect(screen.getByRole('heading', { name: 'AI Suggestions for Theo' })).toBeInTheDocument()
  expect(screen.getAllByRole('article')).toHaveLength(2)
  expect(card().getByText('AI · STUDY HABITS')).toBeInTheDocument()
  expect(card().getByText(suggestions[0].explanation)).toBeInTheDocument()
  for (const action of ['Apply', 'Save', 'Dismiss']) expect(card().getByRole('button', { name: action, exact: true })).toBeEnabled()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('Apply delegates to the review handler without creating a task', async () => {
  render(<AiSuggestionCards {...props()} />)
  await act(async () => { fireEvent.click(card().getByRole('button', { name: 'Apply', exact: true })) })
  expect(onApply).toHaveBeenCalledWith(suggestions[0], { signal: expect.any(AbortSignal) })
  expect(fetchMock).not.toHaveBeenCalled()
  expect(screen.queryByText(/Task assigned successfully/)).not.toBeInTheDocument()
  expect(onSave).not.toHaveBeenCalled()
  expect(onDismiss).not.toHaveBeenCalled()
})

test('waits for Save acknowledgement and disables just the pending card', async () => {
  const pending = deferred()
  onSave.mockReturnValue(pending.promise)
  render(<AiSuggestionCards {...props()} />)
  fireEvent.click(card().getByRole('button', { name: 'Save', exact: true }))
  expect(card().getAllByRole('button').every(button => button.disabled)).toBe(true)
  expect(card(1).getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
  expect(card().queryByText('Suggestion saved.')).not.toBeInTheDocument()
  await act(async () => pending.resolve(true))
  expect(card().getByRole('button', { name: 'Saved', exact: true })).toBeDisabled()
  expect(card().getByText('Suggestion saved.')).toBeInTheDocument()
})

test('does not remove a suggestion until Dismiss succeeds', async () => {
  const pending = deferred()
  onDismiss.mockReturnValue(pending.promise)
  render(<AiSuggestionCards {...props()} />)
  fireEvent.click(card().getByRole('button', { name: 'Dismiss', exact: true }))
  expect(screen.getAllByRole('article')).toHaveLength(2)
  await act(async () => pending.resolve(true))
  expect(screen.queryByRole('article', { name: suggestions[0].title })).not.toBeInTheDocument()
  expect(screen.getByRole('article', { name: suggestions[1].title })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Suggestion dismissed.')
})

test.each(['Apply', 'Save', 'Dismiss'])('shows a failed %s action and permits retry without claiming success', async action => {
  const handler = { Apply: onApply, Save: onSave, Dismiss: onDismiss }[action]
  handler.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce(true)
  render(<AiSuggestionCards {...props()} />)
  fireEvent.click(card().getByRole('button', { name: action, exact: true }))
  expect(await screen.findByRole('alert')).toHaveTextContent(`Could not ${action.toLowerCase()} this suggestion. Please try again.`)
  expect(screen.getByRole('article', { name: suggestions[0].title })).toBeInTheDocument()
  expect(card().queryByText('Suggestion saved.')).not.toBeInTheDocument()
  await act(async () => { fireEvent.click(card().getByRole('button', { name: action, exact: true })) })
  expect(handler).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('does not report success when the handler explicitly returns false', async () => {
  onSave.mockResolvedValue(false)
  render(<AiSuggestionCards {...props()} />)
  fireEvent.click(card().getByRole('button', { name: 'Save', exact: true }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this suggestion.')
  expect(card().queryByText('Suggestion saved.')).not.toBeInTheDocument()
})

test('prevents duplicate action submissions on a pending card', async () => {
  const pending = deferred()
  onSave.mockReturnValue(pending.promise)
  render(<AiSuggestionCards {...props()} />)
  const button = card().getByRole('button', { name: 'Save', exact: true })
  act(() => { fireEvent.click(button); fireEvent.click(button) })
  expect(onSave).toHaveBeenCalledTimes(1)
  await act(async () => pending.resolve(true))
})

test('missing integration handlers disable actions and never produce fake success', () => {
  render(<AiSuggestionCards {...props({ onApply: undefined, onSave: undefined, onDismiss: undefined })} />)
  expect(screen.getAllByRole('button').every(button => button.disabled)).toBe(true)
  for (const button of screen.getAllByRole('button')) fireEvent.click(button)
  expect(fetchMock).not.toHaveBeenCalled()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

test('unmount aborts a pending action and ignores its late completion', async () => {
  const pending = deferred()
  onSave.mockReturnValue(pending.promise)
  const { unmount } = render(<AiSuggestionCards {...props()} />)
  fireEvent.click(card().getByRole('button', { name: 'Save', exact: true }))
  const signal = onSave.mock.calls[0][1].signal
  unmount()
  expect(signal.aborted).toBe(true)
  await act(async () => pending.resolve(true))
})

test('scope changes clear local action state and abort a pending action', async () => {
  const pending = deferred()
  onSave.mockReturnValue(pending.promise)
  const { rerender } = render(<AiSuggestionCards {...props()} />)
  fireEvent.click(card().getByRole('button', { name: 'Save', exact: true }))
  const signal = onSave.mock.calls[0][1].signal
  rerender(<AiSuggestionCards {...props({ scopeKey: 'parent-8:child-20:2026-12-14' })} />)
  expect(signal.aborted).toBe(true)
  expect(card().getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
  await act(async () => pending.resolve(true))
  expect(card().queryByText('Suggestion saved.')).not.toBeInTheDocument()
})

test('rejects malformed and duplicate suggestion records', () => {
  render(<AiSuggestionCards {...props({ suggestions: [
    suggestions[0], suggestions[0], null, {},
    { ...suggestions[1], id: '../file' },
    { ...suggestions[1], id: -1 },
    { ...suggestions[1], title: '  ' },
    { ...suggestions[1], explanation: null },
  ] })} />)
  expect(screen.getAllByRole('article')).toHaveLength(1)
})

test('renders plain text and only passes known suggestion fields to action handlers', async () => {
  const title = '<script>alert(1)</script>'
  const item = { ...suggestions[0], title, url: 'javascript:alert(1)', storage_key: 'not-for-actions' }
  const { container } = render(<AiSuggestionCards {...props({ suggestions: [item] })} />)
  expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
  expect(container.querySelector('script')).toBeNull()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Apply', exact: true })) })
  expect(onApply.mock.calls[0][0]).toEqual({ ...suggestions[0], title })
})

test('shows a clear empty state without invented suggestion data', () => {
  render(<AiSuggestionCards {...props({ suggestions: [] })} />)
  expect(screen.getByText('No suggestions are available for this week.')).toBeInTheDocument()
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

function summaryResponse(audience, withSuggestions = true) {
  return {
    ok: true, status: 200,
    json: async () => ({
      child_id: 10, week_start: '2026-12-14', week_end: '2026-12-20', status: 'ok',
      summary: { ai_generated: true, audience, text: 'A weekly summary.', sources: [], ...(withSuggestions ? { suggestions } : {}) },
    }),
  }
}

async function generateSummary(audience = 'parent', withSuggestions = true, actions = {}) {
  fetchMock.mockResolvedValue(summaryResponse(audience, withSuggestions))
  const result = render(<AiSummary child={{ id: 10, first_name: 'Theo', last_name: 'Smith' }} token="current-token" {...actions} />)
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: '2026-12-14' } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary', exact: true }))
  await screen.findByText('AI-generated')
  return result
}

test('renders parent suggestion data from the summary response and passes action handlers', async () => {
  await generateSummary('parent', true, { onApplySuggestion: onApply })
  expect(screen.getByRole('heading', { name: 'AI Suggestions for Theo' })).toBeInTheDocument()
  await act(async () => { fireEvent.click(card().getByRole('button', { name: 'Apply', exact: true })) })
  expect(onApply).toHaveBeenCalledTimes(1)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('the current summary-only API does not cause invented suggestion cards', async () => {
  await generateSummary('parent', false)
  expect(screen.queryByRole('heading', { name: 'AI Suggestions for Theo' })).not.toBeInTheDocument()
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
})

test('parent-only suggestion actions are not offered for a specialist summary', async () => {
  await generateSummary('specialist')
  expect(screen.queryByRole('heading', { name: 'AI Suggestions for Theo' })).not.toBeInTheDocument()
})

test('changing the week clears generated suggestions and aborts their pending actions', async () => {
  const pending = deferred()
  onSave.mockReturnValue(pending.promise)
  await generateSummary('parent', true, { onSaveSuggestion: onSave })
  fireEvent.click(card().getByRole('button', { name: 'Save', exact: true }))
  const signal = onSave.mock.calls[0][1].signal
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: '2026-12-21' } })
  expect(signal.aborted).toBe(true)
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
  await act(async () => pending.resolve(true))
  expect(screen.queryByText('Suggestion saved.')).not.toBeInTheDocument()
})
