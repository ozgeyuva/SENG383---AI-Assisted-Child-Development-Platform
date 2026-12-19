import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import SpecialistDashboard from './SpecialistDashboard'

// Test dashboard navigation and child/token wiring independently of calendar APIs.
vi.mock('./ChildSchedule', () => ({
  default: ({ childId, token }) => (
    <section aria-label={`Calendar for child ${childId}`} data-token={token} />
  ),
}))

vi.mock('./AssignedTasks', () => ({
  default: ({ newEntry }) => (
    <h1>{newEntry ? 'New Entry' : 'Assigned Tasks'}</h1>
  ),
}))

const specialist = {
  id: 8,
  first_name: 'Demo',
  last_name: 'Specialist',
  email: 'specialist@example.test',
  role: 'specialist',
}

const children = [
  { id: 10, first_name: 'Deniz', last_name: 'Demo', grade: '4', specialist_type: 'Teacher' },
  { id: 11, first_name: 'Ece', last_name: 'Demo', grade: '3', specialist_type: 'Teacher' },
]

let fetchMock

beforeEach(() => {
  fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ children }),
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderDashboard() {
  render(<SpecialistDashboard user={specialist} token="specialist-token" />)
}

test('opens My Calendar with linked children and the specialist token', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByRole('button', { name: 'Documents for Deniz Demo' })

  const navigation = screen.getByRole('navigation', { name: 'Specialist navigation' })
  await user.click(within(navigation).getByRole('button', { name: 'My Calendar', exact: true }))

  expect(screen.getByRole('heading', { name: 'My Calendar', exact: true })).toBeInTheDocument()

  const picker = screen.getByRole('combobox', { name: 'Select a child for calendar' })
  expect(picker).toHaveValue('10')
  expect(within(picker).getAllByRole('option').map(option => option.textContent))
    .toEqual(['Deniz Demo', 'Ece Demo'])

  expect(screen.getByRole('region', { name: 'Calendar for child 10' }))
    .toHaveAttribute('data-token', 'specialist-token')

  expect(within(navigation).getByRole('button', { name: 'My Calendar', exact: true }))
    .toHaveAttribute('aria-current', 'page')
  expect(within(navigation).getByRole('link', { name: 'My Children', exact: true }))
    .not.toHaveAttribute('aria-current')
})

test('keeps one sidebar and remembers the calendar child across task navigation', async () => {
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByRole('button', { name: 'Documents for Deniz Demo' })

  const navigation = screen.getByRole('navigation', { name: 'Specialist navigation' })
  const sidebar = navigation.closest('aside')
  const labels = () => Array.from(navigation.querySelectorAll('a, button'), item => item.textContent.trim())
  const expectedLabels = ['My Children', 'My Calendar', 'Assigned Tasks', 'New Entry', 'Statistics']

  expect(labels()).toEqual(expectedLabels)
  await user.click(within(navigation).getByRole('button', { name: 'My Calendar', exact: true }))
  await user.selectOptions(screen.getByLabelText('Select a child for calendar'), '11')

  expect(screen.getByRole('region', { name: 'Calendar for child 11' }))
    .toHaveAttribute('data-token', 'specialist-token')
  expect(screen.queryByRole('region', { name: 'Calendar for child 10' })).not.toBeInTheDocument()

  await user.click(within(navigation).getByRole('button', { name: 'Assigned Tasks', exact: true }))
  expect(screen.getByRole('heading', { name: 'Assigned Tasks', exact: true })).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Specialist navigation' }).closest('aside')).toBe(sidebar)
  expect(labels()).toEqual(expectedLabels)

  await user.click(within(navigation).getByRole('button', { name: 'New Entry', exact: true }))
  expect(screen.getByRole('heading', { name: 'New Entry', exact: true })).toBeInTheDocument()
  expect(labels()).toEqual(expectedLabels)

  await user.click(within(navigation).getByRole('button', { name: 'My Calendar', exact: true }))
  expect(screen.getByLabelText('Select a child for calendar')).toHaveValue('11')
  expect(screen.getByRole('navigation', { name: 'Specialist navigation' }).closest('aside')).toBe(sidebar)

  await user.click(within(navigation).getByRole('link', { name: 'My Children', exact: true }))
  expect(await screen.findByRole('button', { name: 'Documents for Deniz Demo' })).toBeInTheDocument()
  expect(labels()).toEqual(expectedLabels)
})

test('shows an empty calendar state when no children are linked', async () => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ children: [] }) })
  const user = userEvent.setup()
  renderDashboard()
  await screen.findByText('No children linked to your account yet.')

  const navigation = screen.getByRole('navigation', { name: 'Specialist navigation' })
  await user.click(within(navigation).getByRole('button', { name: 'My Calendar', exact: true }))

  expect(screen.getByRole('heading', { name: 'My Calendar', exact: true })).toBeInTheDocument()
  expect(screen.getByText('No children linked to your account yet.')).toBeInTheDocument()
  expect(screen.queryByLabelText('Select a child for calendar')).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: /Calendar for child/ })).not.toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
