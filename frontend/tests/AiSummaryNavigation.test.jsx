import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import ParentDashboard from '../src/ParentDashboard'
import SpecialistDashboard from '../src/SpecialistDashboard'

const state = vi.hoisted(() => ({ child: null }))
vi.mock('../src/ChildSelectionContext', () => ({ useChildSelection: () => ({ selectedChild: state.child }) }))
vi.mock('../src/ChildSelector', () => ({ default: () => <div>Child picker</div> }))
vi.mock('../src/Observations', () => ({ default: () => <div>Observations panel</div> }))
vi.mock('../src/ChildSchedule', () => ({ default: () => <div>Schedule panel</div> }))
vi.mock('../src/ChildTasksPage', () => ({ default: () => <div>Parent task panel</div> }))
vi.mock('../src/LinkedSpecialists', () => ({ default: () => <div>Access panel</div> }))
vi.mock('../src/DocumentsPage', () => ({ default: () => <div>Documents panel</div> }))
vi.mock('../src/AssignedTasks', () => ({ default: () => <div>Assigned tasks panel</div> }))

const child = { id: 10, first_name: 'Deniz', last_name: 'Demo', grade: '4', date_of_birth: '2017-05-10', specialist_type: 'Teacher' }
const otherChild = { ...child, id: 11, first_name: 'Ece' }
const user = { id: 7, first_name: 'Demo', last_name: 'User', email: 'demo@example.test' }
let fetchMock

function summary(childId = 10, text = 'Authorized weekly summary.') {
  return {
    ok: true, status: 200,
    json: async () => ({
      child_id: childId, week_start: '2026-12-14', week_end: '2026-12-20', status: 'ok',
      summary: { ai_generated: true, audience: 'parent', text, disclaimer: 'Review required.', sources: [] },
    }),
  }
}

function generate() {
  fireEvent.change(screen.getByLabelText('Week starting'), { target: { value: '2026-12-14' } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate Summary' }))
}

beforeEach(() => {
  state.child = child
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

test('the parent generates a summary for the selected child inside Expert Inputs', async () => {
  fetchMock.mockResolvedValue(summary())
  render(<ParentDashboard user={{ ...user, role: 'parent' }} token="parent-token" />)
  expect(fetchMock).not.toHaveBeenCalled()
  const navigation = screen.getByRole('navigation', { name: 'Parent actions' })
  const labels = Array.from(navigation.querySelectorAll('a,button'), element => element.textContent)
  fireEvent.click(within(navigation).getByRole('link', { name: 'Expert Inputs' }))
  expect(screen.getByText('Observations panel')).toBeInTheDocument()
  generate()
  expect(await screen.findByText('Authorized weekly summary.')).toBeInTheDocument()
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).child_id).toBe(10)
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer parent-token')
  expect(Array.from(navigation.querySelectorAll('a,button'), element => element.textContent)).toEqual(labels)
})

test('the parent changing their selected child clears the generated summary', async () => {
  fetchMock.mockResolvedValue(summary())
  const { rerender } = render(<ParentDashboard user={user} token="parent-token" />)
  fireEvent.click(screen.getByRole('link', { name: 'Expert Inputs' }))
  generate()
  await screen.findByText('Authorized weekly summary.')
  state.child = otherChild
  rerender(<ParentDashboard user={user} token="parent-token" />)
  expect(screen.queryByText('Authorized weekly summary.')).not.toBeInTheDocument()
  expect(screen.getByText('Ece Demo')).toBeInTheDocument()
})

test('the specialist chooses a linked child and retains the same sidebar across summary and tasks', async () => {
  fetchMock.mockImplementation(url => Promise.resolve(url === '/api/specialists/me/children'
    ? { ok: true, json: async () => ({ children: [child, otherChild] }) }
    : summary(11, 'Summary for Ece.')))
  render(<SpecialistDashboard user={{ ...user, role: 'specialist' }} token="specialist-token" />)
  const open = await screen.findByRole('button', { name: 'AI summary for Deniz Demo' })
  const navigation = screen.getByRole('navigation', { name: 'Specialist navigation' })
  const labels = Array.from(navigation.querySelectorAll('a,button'), element => element.textContent)
  fireEvent.click(open)
  fireEvent.change(screen.getByLabelText('Child for AI summary'), { target: { value: '11' } })
  generate()
  expect(await screen.findByText('Summary for Ece.')).toBeInTheDocument()
  const request = fetchMock.mock.calls.find(([url]) => url === '/api/ai/summaries')
  expect(JSON.parse(request[1].body).child_id).toBe(11)
  expect(request[1].headers.Authorization).toBe('Bearer specialist-token')
  expect(Array.from(navigation.querySelectorAll('a,button'), element => element.textContent)).toEqual(labels)
  fireEvent.click(within(navigation).getByRole('button', { name: 'Assigned Tasks' }))
  expect(screen.getByText('Assigned tasks panel')).toBeInTheDocument()
  expect(Array.from(navigation.querySelectorAll('a,button'), element => element.textContent)).toEqual(labels)
  fireEvent.click(within(navigation).getByRole('link', { name: 'My Children' }))
  expect(await screen.findByRole('button', { name: 'AI summary for Deniz Demo' })).toBeInTheDocument()
})
