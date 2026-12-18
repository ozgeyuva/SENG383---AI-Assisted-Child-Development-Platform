import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import SpecialistDashboard from './SpecialistDashboard'

// Calendar behaviour is covered separately.
vi.mock('./ChildSchedule', () => ({
  default: () => null,
}))

const specialist = {
  id: 8,
  first_name: 'Demo',
  last_name: 'Specialist',
  email: 'specialist@example.test',
  role: 'specialist',
}

const children = [
  {
    id: 10,
    first_name: 'Deniz',
    last_name: 'Demo',
    grade: '4',
    specialist_type: 'Teacher',
  },
  {
    id: 11,
    first_name: 'Ece',
    last_name: 'Demo',
    grade: '3',
    specialist_type: 'Teacher',
  },
]

const documents = {
  10: [{
    id: 25,
    child_id: 10,
    uploaded_by: 7,
    original_name: 'deniz-report.pdf',
    mime_type: 'application/pdf',
    category: 'Reports',
    uploaded_at: '2026-12-18 10:00:00',
    uploader_name: 'Demo Parent',
  }],
  11: [{
    id: 26,
    child_id: 11,
    uploaded_by: 7,
    original_name: 'ece-report.pdf',
    mime_type: 'application/pdf',
    category: 'Reports',
    uploaded_at: '2026-12-18 11:00:00',
    uploader_name: 'Demo Parent',
  }],
}

let fetchMock

function response(data) {
  return {
    ok: true,
    status: 200,
    json: async () => data,
  }
}

beforeEach(() => {
  fetchMock = vi.fn(async url => {
    if (url === '/api/specialists/me/children') {
      return response({ children })
    }

    if (url === '/api/children/10/documents') {
      return response({ documents: documents[10] })
    }

    if (url === '/api/children/11/documents') {
      return response({ documents: documents[11] })
    }

    throw new Error(`Unexpected request: ${url}`)
  })

  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderDashboard() {
  render(
    <SpecialistDashboard
      user={specialist}
      token="specialist-token"
    />
  )
}

test('opens the selected child documents and resets search when switching children',
  async () => {
    const user = userEvent.setup()
    renderDashboard()

    await user.click(await screen.findByRole('button', {
      name: 'Documents for Deniz Demo',
    }))

    const firstTable = await screen.findByRole('table')

    expect(
      within(firstTable).getByRole('button', {
        name: 'deniz-report.pdf',
        exact: true,
      })
    ).toBeInTheDocument()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/children/10/documents',
      expect.objectContaining({
        headers: {
          Authorization: 'Bearer specialist-token',
        },
      })
    )

    const details = screen.getByRole('complementary', {
      name: 'Selected document',
    })

    expect(
      within(details).getByRole('button', { name: 'View', exact: true })
    ).toBeEnabled()

    expect(
      within(details).getByRole('button', { name: 'Download', exact: true })
    ).toBeEnabled()

    await user.type(
      screen.getByLabelText('Search documents'),
      'deniz'
    )

    await user.click(screen.getByRole('button', {
      name: 'Back to My Children',
    }))

    await user.click(await screen.findByRole('button', {
      name: 'Documents for Ece Demo',
    }))

    const secondTable = await screen.findByRole('table')

    expect(screen.getByLabelText('Search documents')).toHaveValue('')

    expect(
      within(secondTable).getByRole('button', {
        name: 'ece-report.pdf',
        exact: true,
      })
    ).toBeInTheDocument()

    expect(screen.queryByText('deniz-report.pdf'))
      .not.toBeInTheDocument()

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/children/11/documents',
      expect.objectContaining({
        headers: {
          Authorization: 'Bearer specialist-token',
        },
      })
    )
  }
)

test('does not offer document access when no children are linked', async () => {
  fetchMock.mockResolvedValue(response({ children: [] }))

  renderDashboard()

  expect(await screen.findByText(
    'No children linked to your account yet.'
  )).toBeInTheDocument()

  expect(
    screen.queryByRole('button', { name: /^Documents for / })
  ).not.toBeInTheDocument()

  const documentRequests = fetchMock.mock.calls.filter(([url]) =>
    /\/documents(?:\/|$)/.test(url)
  )

  expect(documentRequests).toHaveLength(0)
})

test('shows an access error when a specialist download is rejected', async () => {
  const user = userEvent.setup()

  const defaultImplementation = fetchMock.getMockImplementation()

  fetchMock.mockImplementation(async (url, options) => {
    if (url === '/api/children/10/documents/25/download') {
      return {
        ok: false,
        status: 403,
        json: async () => ({
          error: 'Document is not accessible',
        }),
      }
    }

    return defaultImplementation(url, options)
  })

  renderDashboard()

  await user.click(await screen.findByRole('button', {
    name: 'Documents for Deniz Demo',
  }))

  await screen.findByRole('table')

  await user.click(screen.getByRole('button', {
    name: 'Download',
    exact: true,
  }))

  expect(await screen.findByRole('alert'))
    .toHaveTextContent('Document is not accessible')

  expect(fetchMock).toHaveBeenCalledWith(
    '/api/children/10/documents/25/download',
    expect.objectContaining({
      headers: {
        Authorization: 'Bearer specialist-token',
      },
    })
  )

  expect(screen.getByRole('button', {
    name: 'Download',
    exact: true,
  })).toBeEnabled()
})