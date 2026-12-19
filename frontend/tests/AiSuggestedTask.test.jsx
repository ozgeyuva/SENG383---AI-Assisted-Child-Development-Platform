import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AiSummary from '../src/AiSummary.jsx'
import TaskForm from '../src/TaskForm.jsx'

const child = { id: 10, first_name: 'Deniz', last_name: 'Demo' }
const first = { id: 'reading-1', category: 'Academic', title: 'Read for fifteen minutes', explanation: 'Read a short story and talk about it.' }
const second = { id: 'social-2', category: 'Social', title: 'Share a group activity', explanation: 'Describe an activity with a friend.' }
let suggestions
let audience
let categoryFailure
let taskFailure
let fetchMock

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function taskPosts() {
  return fetchMock.mock.calls.filter(([url, options]) => url === '/api/tasks' && options?.method === 'POST')
}

function defaultFetch(url, options) {
  if (url === '/api/ai/summaries') return Promise.resolve(response({
    child_id: 10, week_start: '2026-12-14', week_end: '2026-12-20', status: 'ok',
    summary: { ai_generated: true, audience, text: 'Weekly record summary.', sources: [], suggestions },
  }))
  if (url === '/api/tasks/categories') return Promise.resolve(categoryFailure
    ? response({ error: 'Could not load categories.' }, 503)
    : response({ categories: ['Academic', 'Social'] }))
  if (url === '/api/tasks') return Promise.resolve(taskFailure
    ? response({ error: 'Child profile is not accessible' }, 403)
    : response({ task: { id: 501, ...JSON.parse(options.body), status: 'Not Started' } }, 201))
  return Promise.reject(new Error('Unexpected request'))
}

async function showSuggestions() {
  const mounted = render(<AiSummary child={child} token="parent-token" />)
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: '2026-12-14' } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary', exact: true }))
  await screen.findByText('AI-generated')
  return mounted
}

function clickApply(suggestion = first) {
  const button = within(screen.getByRole('article', { name: suggestion.title })).getByRole('button', { name: 'Apply', exact: true })
  button.focus()
  fireEvent.click(button)
  return button
}

async function openReview(suggestion = first) {
  clickApply(suggestion)
  const region = await screen.findByRole('region', { name: 'Review suggested task' })
  const form = within(region)
  await form.findByRole('option', { name: 'Academic', exact: true })
  return form
}

function date(form, value = '2026-12-21') {
  fireEvent.change(form.getByLabelText('Due date'), { target: { value } })
}

beforeEach(() => {
  suggestions = [first, second]
  audience = 'parent'
  categoryFailure = false
  taskFailure = false
  fetchMock = vi.fn(defaultFetch)
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

test('Apply opens the existing form with editable title and explanation without creating a task', async () => {
  await showSuggestions()
  const form = await openReview()
  expect(form.getByLabelText('Title')).toHaveValue(first.title)
  expect(form.getByLabelText('Description')).toHaveValue(first.explanation)
  expect(form.getByLabelText('Category')).toHaveValue('Academic')
  expect(form.getByLabelText('Due date')).toHaveValue('')
  expect(screen.getByRole('heading', { name: 'Review suggested task' })).toHaveFocus()
  expect(taskPosts()).toHaveLength(0)
  expect(fetchMock.mock.calls.filter(([url]) => url === '/api/tasks/categories')).toHaveLength(1)
})

test('only explicit confirmation creates the edited task for the current child and session', async () => {
  await showSuggestions()
  const form = await openReview()
  fireEvent.change(form.getByLabelText('Title'), { target: { value: ' Reviewed title ' } })
  fireEvent.change(form.getByLabelText('Description'), { target: { value: ' Parent-reviewed instructions. ' } })
  date(form)
  expect(taskPosts()).toHaveLength(0)
  fireEvent.click(form.getByRole('button', { name: 'Confirm and assign task' }))
  expect(await screen.findByText('Task assigned successfully. Status: Not Started.')).toBeInTheDocument()
  expect(taskPosts()).toHaveLength(1)
  const [, options] = taskPosts()[0]
  expect(options.headers.Authorization).toBe('Bearer parent-token')
  expect(JSON.parse(options.body)).toEqual({
    child_id: 10, title: 'Reviewed title', description: 'Parent-reviewed instructions.', category: 'Academic', due_date: '2026-12-21',
  })
  expect(screen.queryByRole('region', { name: 'Review suggested task' })).not.toBeInTheDocument()
})

test('confirmation still requires a valid due date', async () => {
  await showSuggestions()
  const form = await openReview()
  fireEvent.click(form.getByRole('button', { name: 'Confirm and assign task' }))
  expect(await form.findByRole('alert')).toHaveTextContent('Due date is required.')
  expect(form.getByLabelText('Due date')).toHaveFocus()
  expect(taskPosts()).toHaveLength(0)
})

test('an AI display category not present in task categories must be selected by the parent', async () => {
  suggestions = [{ ...first, category: 'Study habits' }]
  await showSuggestions()
  const form = await openReview()
  expect(form.getByLabelText('Category')).toHaveValue('')
  date(form)
  fireEvent.click(form.getByRole('button', { name: 'Confirm and assign task' }))
  expect(await form.findByRole('alert')).toHaveTextContent('Category is required.')
  expect(taskPosts()).toHaveLength(0)
  fireEvent.change(form.getByLabelText('Category'), { target: { value: 'Academic' } })
  fireEvent.click(form.getByRole('button', { name: 'Confirm and assign task' }))
  await screen.findByText('Task assigned successfully. Status: Not Started.')
  expect(JSON.parse(taskPosts()[0][1].body).category).toBe('Academic')
})

test('Cancel closes an unsubmitted draft and returns focus without creating a task', async () => {
  await showSuggestions()
  const form = await openReview()
  fireEvent.click(form.getByRole('button', { name: 'Cancel', exact: true }))
  expect(screen.queryByRole('region', { name: 'Review suggested task' })).not.toBeInTheDocument()
  expect(within(screen.getByRole('article', { name: first.title })).getByRole('button', { name: 'Apply', exact: true })).toHaveFocus()
  expect(taskPosts()).toHaveLength(0)
})

test('category loading errors block confirmation and permit a category retry', async () => {
  categoryFailure = true
  await showSuggestions()
  clickApply()
  const form = within(await screen.findByRole('region', { name: 'Review suggested task' }))
  expect(await form.findByRole('alert')).toHaveTextContent('Could not load categories.')
  expect(form.getByRole('button', { name: 'Confirm and assign task' })).toBeDisabled()
  expect(taskPosts()).toHaveLength(0)
  categoryFailure = false
  fireEvent.click(form.getByRole('button', { name: 'Retry Categories' }))
  await form.findByRole('option', { name: 'Academic', exact: true })
  date(form)
  fireEvent.click(form.getByRole('button', { name: 'Confirm and assign task' }))
  await screen.findByText('Task assigned successfully. Status: Not Started.')
})

test('an authorization failure keeps the reviewed values and does not claim task creation', async () => {
  taskFailure = true
  await showSuggestions()
  const form = await openReview()
  date(form)
  fireEvent.click(form.getByRole('button', { name: 'Confirm and assign task' }))
  expect(await form.findByRole('alert')).toHaveTextContent('Child profile is not accessible')
  expect(form.getByLabelText('Title')).toHaveValue(first.title)
  expect(form.getByLabelText('Due date')).toHaveValue('2026-12-21')
  expect(screen.queryByText('Task assigned successfully. Status: Not Started.')).not.toBeInTheDocument()
})

test('duplicate confirmations create one request and disable Cancel while it is pending', async () => {
  let finish
  fetchMock.mockImplementation((url, options) => url === '/api/tasks'
    ? new Promise(resolve => { finish = resolve }) : defaultFetch(url, options))
  await showSuggestions()
  const form = await openReview()
  date(form)
  const button = form.getByRole('button', { name: 'Confirm and assign task' })
  act(() => { fireEvent.click(button); fireEvent.click(button) })
  expect(taskPosts()).toHaveLength(1)
  expect(form.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled()
  await act(async () => finish(response({ task: { id: 501, child_id: 10 } }, 201)))
  expect(screen.getByText('Task assigned successfully. Status: Not Started.')).toBeInTheDocument()
})

test.each(['child', 'token', 'week'])('a %s change clears an unsubmitted draft', async change => {
  const mounted = await showSuggestions()
  await openReview()
  if (change === 'week') fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: '2026-12-21' } })
  else mounted.rerender(<AiSummary child={change === 'child' ? { ...child, id: 11, first_name: 'Ece' } : child} token={change === 'token' ? 'new-token' : 'parent-token'} />)
  expect(screen.queryByRole('region', { name: 'Review suggested task' })).not.toBeInTheDocument()
  expect(taskPosts()).toHaveLength(0)
})

test('closing the draft aborts its category request and ignores a late category response', async () => {
  let finish
  fetchMock.mockImplementation((url, options) => url === '/api/tasks/categories'
    ? new Promise(resolve => { finish = resolve }) : defaultFetch(url, options))
  await showSuggestions()
  clickApply()
  const form = within(await screen.findByRole('region', { name: 'Review suggested task' }))
  const signal = fetchMock.mock.calls.find(([url]) => url === '/api/tasks/categories')[1].signal
  fireEvent.click(form.getByRole('button', { name: 'Cancel', exact: true }))
  expect(signal.aborted).toBe(true)
  await act(async () => finish(response({ categories: ['Academic'] })))
  expect(screen.queryByRole('region', { name: 'Review suggested task' })).not.toBeInTheDocument()
  expect(taskPosts()).toHaveLength(0)
})

test('reopening a cancelled suggestion starts with a fresh draft', async () => {
  await showSuggestions()
  let form = await openReview()
  fireEvent.change(form.getByLabelText('Title'), { target: { value: 'Unsaved edits' } })
  fireEvent.click(form.getByRole('button', { name: 'Cancel', exact: true }))
  form = await openReview()
  expect(form.getByLabelText('Title')).toHaveValue(first.title)
})

test('other Apply buttons stay disabled until the current draft is closed', async () => {
  await showSuggestions()
  const form = await openReview()
  expect(within(screen.getByRole('article', { name: second.title })).getByRole('button', { name: 'Apply', exact: true })).toBeDisabled()
  fireEvent.click(form.getByRole('button', { name: 'Cancel', exact: true }))
  const next = await openReview(second)
  expect(next.getByLabelText('Title')).toHaveValue(second.title)
})

test('suggestion metadata cannot override the selected child or due date', async () => {
  suggestions = [{ ...first, child_id: 999, due_date: '2099-01-01', task: { child_id: 999 } }]
  await showSuggestions()
  const form = await openReview()
  expect(form.getByLabelText('Due date')).toHaveValue('')
  date(form)
  fireEvent.click(form.getByRole('button', { name: 'Confirm and assign task' }))
  await screen.findByText('Task assigned successfully. Status: Not Started.')
  expect(JSON.parse(taskPosts()[0][1].body)).toEqual({
    child_id: 10, title: first.title, description: first.explanation, category: 'Academic', due_date: '2026-12-21',
  })
})

test('a late task response is not displayed after switching children', async () => {
  let finish
  fetchMock.mockImplementation((url, options) => url === '/api/tasks'
    ? new Promise(resolve => { finish = resolve }) : defaultFetch(url, options))
  const mounted = await showSuggestions()
  const form = await openReview()
  date(form)
  fireEvent.click(form.getByRole('button', { name: 'Confirm and assign task' }))
  const signal = taskPosts()[0][1].signal
  mounted.rerender(<AiSummary child={{ ...child, id: 11, first_name: 'Ece' }} token="parent-token" />)
  expect(signal.aborted).toBe(true)
  await act(async () => finish(response({ task: { id: 501, child_id: 10 } }, 201)))
  expect(screen.queryByText('Task assigned successfully. Status: Not Started.')).not.toBeInTheDocument()
})

test('a specialist summary does not offer the parent Apply review flow', async () => {
  audience = 'specialist'
  await showSuggestions()
  expect(screen.queryByRole('button', { name: 'Apply', exact: true })).not.toBeInTheDocument()
  expect(taskPosts()).toHaveLength(0)
})

test('ordinary task forms still start empty with their existing submit label', async () => {
  render(<TaskForm childId={10} token="parent-token" />)
  await screen.findByRole('option', { name: 'Academic', exact: true })
  expect(screen.getByLabelText('Title')).toHaveValue('')
  expect(screen.getByLabelText('Description')).toHaveValue('')
  expect(screen.getByRole('button', { name: 'Assign Task', exact: true })).toBeEnabled()
  expect(screen.queryByRole('button', { name: 'Cancel', exact: true })).not.toBeInTheDocument()
})

test('an oversized AI title requires editing before confirmation', async () => {
  suggestions = [{ ...first, title: 'x'.repeat(121) }]
  await showSuggestions()
  const form = await openReview(suggestions[0])
  date(form)
  fireEvent.click(form.getByRole('button', { name: 'Confirm and assign task' }))
  expect(await form.findByRole('alert')).toHaveTextContent('Title must be at most 120 characters.')
  expect(taskPosts()).toHaveLength(0)
})
