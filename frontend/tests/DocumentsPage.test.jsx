import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import DocumentsPage from '../src/DocumentsPage'

const documents = [
  {
    id: 25,
    child_id: 10,
    uploaded_by: 7,
    original_name: 'report.pdf',
    mime_type: 'application/pdf',
    category: 'Reports',
    uploaded_at: '2026-12-18 10:00:00',
    uploader_name: 'Demo Parent',
    uploader_role: 'parent',
  },
  {
    id: 26,
    child_id: 10,
    uploaded_by: 8,
    original_name: 'assessment.png',
    mime_type: 'image/png',
    category: 'Assessments',
    uploaded_at: '2026-12-18 11:00:00',
    uploader_name: 'Demo Specialist',
    uploader_role: 'specialist',
  },
]

let fetchMock

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function listResponse(items) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ documents: items }),
  }
}

function renderPage() {
  render(
    <DocumentsPage
      childId={10}
      token="parent-token"
      user={{ id: 7 }}
    />
  )
}

test('shows a loading state while documents are being fetched', () => {
  fetchMock.mockImplementation(() => new Promise(() => {}))

  renderPage()

  expect(screen.getByRole('status'))
    .toHaveTextContent('Loading documents...')

  expect(fetchMock).toHaveBeenCalledWith(
    '/api/children/10/documents',
    expect.objectContaining({
      headers: {
        Authorization: 'Bearer parent-token',
      },
      signal: expect.any(AbortSignal),
    })
  )
})

test('lists document names, file types, uploaders and dates', async () => {
  fetchMock.mockResolvedValue(listResponse(documents))

  renderPage()

  const table = await screen.findByRole('table')

  const reportRow = within(table)
    .getByRole('button', { name: 'report.pdf' })
    .closest('tr')

  expect(within(reportRow).getByText('PDF')).toBeInTheDocument()
  expect(within(reportRow).getByText('Reports')).toBeInTheDocument()
  expect(within(reportRow).getByText('You')).toBeInTheDocument()
  expect(within(reportRow).getByText('Dec 18, 2026'))
    .toBeInTheDocument()

  const assessmentRow = within(table)
    .getByRole('button', { name: 'assessment.png' })
    .closest('tr')

  expect(within(assessmentRow).getByText('PNG')).toBeInTheDocument()
  expect(within(assessmentRow).getByText('Demo Specialist'))
    .toBeInTheDocument()

  expect(screen.queryByText('Loading documents...')).toBeNull()
})

test('shows the empty state while keeping upload available', async () => {
  fetchMock.mockResolvedValue(listResponse([]))

  renderPage()

  expect(await screen.findByText(
    'No documents yet. Upload your first document.'
  )).toBeInTheDocument()

  expect(screen.getByLabelText('Document file')).toBeEnabled()
  expect(screen.getByRole('button', { name: 'All · 0' }))
    .toBeInTheDocument()
})

test('shows a loading error and allows retrying', async () => {
  fetchMock
    .mockRejectedValueOnce(new Error('Connection failed'))
    .mockResolvedValueOnce(listResponse(documents))

  renderPage()

  expect(await screen.findByRole('alert'))
    .toHaveTextContent('Connection failed')

  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))

  const table = await screen.findByRole('table')

  expect(within(table).getByRole('button', { name: 'report.pdf' }))
    .toBeInTheDocument()

  expect(screen.queryByRole('alert')).toBeNull()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('refreshes the list after a successful document upload', async () => {
  const uploaded = {
    ...documents[0],
    id: 27,
    original_name: 'new-report.pdf',
    uploaded_at: '2026-12-18 12:00:00',
  }

  fetchMock
    .mockResolvedValueOnce(listResponse(documents))
    .mockResolvedValueOnce({
      status: 201,
      json: async () => ({ document: uploaded }),
    })
    .mockResolvedValueOnce(listResponse([uploaded, ...documents]))

  renderPage()

  await screen.findByRole('table')

  fireEvent.change(screen.getByLabelText('Document file'), {
    target: {
      files: [
        new File(['%PDF-1.4 test'], 'new-report.pdf', {
          type: 'application/pdf',
        }),
      ],
    },
  })

  fireEvent.change(screen.getByLabelText('Category'), {
    target: { value: 'Reports' },
  })

  fireEvent.submit(
    screen.getByRole('form', { name: 'Upload a document' })
  )

  await screen.findByRole('button', { name: 'new-report.pdf' })

  const table = screen.getByRole('table')

  expect(within(table).getAllByRole('row')).toHaveLength(4)
  expect(fetchMock).toHaveBeenCalledTimes(3)

  const [url, options] = fetchMock.mock.calls[2]

  expect(url).toBe('/api/children/10/documents')
  expect(options.headers.Authorization).toBe('Bearer parent-token')
})
test('searches document names ignoring case and surrounding spaces', async () => {
  fetchMock.mockResolvedValue(listResponse(documents))

  renderPage()

  await screen.findByRole('table')

  fireEvent.change(screen.getByLabelText('Search documents'), {
    target: { value: '  REPORT.PDF  ' },
  })

  const table = screen.getByRole('table')

  expect(
    within(table).getByRole('button', { name: 'report.pdf' })
  ).toBeInTheDocument()

  expect(
    within(table).queryByRole('button', { name: 'assessment.png' })
  ).not.toBeInTheDocument()

  expect(within(table).getAllByRole('row')).toHaveLength(2)

  fireEvent.change(screen.getByLabelText('Search documents'), {
    target: { value: '' },
  })

  expect(
    within(table).getByRole('button', { name: 'assessment.png' })
  ).toBeInTheDocument()

  expect(within(table).getAllByRole('row')).toHaveLength(3)
})

test('shows no matching results without displaying stale document actions', async () => {
  fetchMock.mockResolvedValue(listResponse(documents))

  renderPage()

  await screen.findByRole('table')

  fireEvent.change(screen.getByLabelText('Search documents'), {
    target: { value: 'nonexistent-document' },
  })

  expect(
    screen.getByText('No documents match your search or category.')
  ).toBeInTheDocument()

  expect(
    within(screen.getByRole('table')).getAllByRole('row')
  ).toHaveLength(1)

  expect(
    screen.queryByRole('button', { name: 'View', exact: true })
  ).not.toBeInTheDocument()

  expect(
    screen.queryByRole('button', { name: 'Download', exact: true })
  ).not.toBeInTheDocument()

  expect(
    screen.queryByText('No documents yet. Upload your first document.')
  ).not.toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('Search documents'), {
    target: { value: '' },
  })

  expect(
    screen.queryByText('No documents match your search or category.')
  ).not.toBeInTheDocument()

  expect(
    within(screen.getByRole('table')).getAllByRole('row')
  ).toHaveLength(3)
})
test.each([
  'Reports',
  'Assessments',
  'Health',
  'Forms',
])('filters documents by the %s category', async category => {
  const categoryDocuments = [
    'Reports',
    'Assessments',
    'Health',
    'Forms',
  ].map((item, index) => ({
    ...documents[0],
    id: 100 + index,
    category: item,
    original_name: `${item.toLowerCase()}.pdf`,
  }))

  fetchMock.mockResolvedValue(listResponse(categoryDocuments))

  renderPage()
  await screen.findByRole('table')

  const filter = screen.getByRole('button', {
    name: category,
    exact: true,
  })

  fireEvent.click(filter)

  expect(filter).toHaveAttribute('aria-pressed', 'true')

  const table = screen.getByRole('table')

  expect(within(table).getAllByRole('row')).toHaveLength(2)

  expect(
    within(table).getByRole('button', {
      name: `${category.toLowerCase()}.pdf`,
      exact: true,
    })
  ).toBeInTheDocument()

  for (const document of categoryDocuments) {
    if (document.category !== category) {
      expect(
        within(table).queryByRole('button', {
          name: document.original_name,
          exact: true,
        })
      ).not.toBeInTheDocument()
    }
  }
})

test('combines category and search and preserves search when selecting All', async () => {
  fetchMock.mockResolvedValue(listResponse(documents))

  renderPage()
  await screen.findByRole('table')

  const search = screen.getByLabelText('Search documents')

  fireEvent.change(search, {
    target: { value: 'report' },
  })

  fireEvent.click(screen.getByRole('button', {
    name: 'Assessments',
    exact: true,
  }))

  expect(
    screen.getByText('No documents match your search or category.')
  ).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', {
    name: 'All · 2',
    exact: true,
  }))

  expect(search).toHaveValue('report')

  const table = screen.getByRole('table')

  expect(
    within(table).getByRole('button', { name: 'report.pdf' })
  ).toBeInTheDocument()

  expect(
    within(table).queryByRole('button', { name: 'assessment.png' })
  ).not.toBeInTheDocument()

  fireEvent.change(search, {
    target: { value: '' },
  })

  expect(within(table).getAllByRole('row')).toHaveLength(3)

  expect(
    screen.getByRole('button', { name: 'All · 2', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
})

test('keeps upload available when a category has no documents', async () => {
  fetchMock.mockResolvedValue(listResponse(documents))

  renderPage()
  await screen.findByRole('table')

  fireEvent.click(screen.getByRole('button', {
    name: 'Health',
    exact: true,
  }))

  expect(
    screen.getByText('No documents match your search or category.')
  ).toBeInTheDocument()

  expect(screen.getByLabelText('Document file')).toBeEnabled()

  expect(
    screen.queryByRole('button', { name: 'View', exact: true })
  ).not.toBeInTheDocument()

  expect(
    screen.queryByRole('button', { name: 'Download', exact: true })
  ).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', {
    name: 'All · 2',
    exact: true,
  }))

  expect(
    within(screen.getByRole('table')).getAllByRole('row')
  ).toHaveLength(3)
})