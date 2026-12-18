import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import DocumentPermissions from '../src/DocumentPermissions'
import DocumentDetails from '../src/DocumentDetails'
import DocumentsPage from '../src/DocumentsPage'

const endpoint = '/api/children/10/documents/25/permissions'
let fetchMock
let onSharingChanged

function initialSharing(documentId = 25) {
  return {
    document_id: documentId,
    sharing_mode: 'selected',
    specialist_ids: [8, 9],
    specialists: [
      { id: 8, first_name: 'Zoe', last_name: 'Allen', specialist_type: 'Teacher', required: true, can_view: true },
      { id: 9, first_name: 'Michelle', last_name: 'Kay', specialist_type: 'Teacher', required: false, can_view: true },
      { id: 10, first_name: 'Charles', last_name: 'Dean', specialist_type: 'Coach', required: false, can_view: false },
    ],
  }
}

function updatedSharing(ids) {
  const data = initialSharing()
  data.specialists = data.specialists.map(item => ({
    ...item,
    can_view: item.required || ids.includes(item.id),
  }))
  data.specialist_ids = data.specialists.filter(item => item.can_view).map(item => item.id)
  return data
}

function response(data, ok = true) {
  return { ok, status: ok ? 200 : 403, json: async () => data }
}

function renderPermissions() {
  return render(
    <DocumentPermissions childId={10} documentId={25} token="parent-token"
      onSharingChanged={onSharingChanged} />
  )
}

beforeEach(() => {
  fetchMock = vi.fn()
  onSharingChanged = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('loads recipients with authorization and locks parent and uploader access', async () => {
  let finishLoad
  fetchMock.mockImplementation(() => new Promise(resolve => { finishLoad = resolve }))
  renderPermissions()
  expect(screen.getByRole('status')).toHaveTextContent('Loading permissions...')

  await act(async () => { finishLoad(response(initialSharing())) })

  expect(screen.getByRole('checkbox', { name: 'You (parent) · always' })).toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'You (parent) · always' })).toBeDisabled()
  expect(screen.getByRole('checkbox', { name: 'Zoe Allen · uploaded by' })).toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'Zoe Allen · uploaded by' })).toBeDisabled()
  expect(screen.getByRole('checkbox', { name: 'Michelle Kay · Teacher' })).toBeChecked()
  expect(screen.getByRole('checkbox', { name: 'Michelle Kay · Teacher' })).toBeEnabled()
  expect(screen.getByRole('checkbox', { name: 'Charles Dean · Coach' })).not.toBeChecked()
  expect(fetchMock).toHaveBeenCalledWith(endpoint, expect.objectContaining({
    headers: { Authorization: 'Bearer parent-token' },
    cache: 'no-store',
    signal: expect.any(AbortSignal),
  }))
})

test('removes a recipient through PUT and refreshes sharing after success', async () => {
  fetchMock.mockResolvedValueOnce(response(initialSharing()))
    .mockResolvedValueOnce(response(updatedSharing([8])))
  const user = userEvent.setup()
  renderPermissions()
  const checkbox = await screen.findByRole('checkbox', { name: 'Michelle Kay · Teacher' })
  await user.click(checkbox)
  await waitFor(() => expect(checkbox).not.toBeChecked())
  const [url, options] = fetchMock.mock.calls[1]
  expect(url).toBe(endpoint)
  expect(options.method).toBe('PUT')
  expect(options.headers).toEqual({
    'Content-Type': 'application/json', Authorization: 'Bearer parent-token',
  })
  expect(JSON.parse(options.body)).toEqual({ specialist_ids: [8] })
  expect(onSharingChanged).toHaveBeenCalledTimes(1)
  expect(await screen.findByRole('status')).toHaveTextContent('Permissions updated.')
})

test('grants access to an unchecked linked specialist', async () => {
  fetchMock.mockResolvedValueOnce(response(initialSharing()))
    .mockResolvedValueOnce(response(updatedSharing([8, 9, 10])))
  const user = userEvent.setup()
  renderPermissions()
  const checkbox = await screen.findByRole('checkbox', { name: 'Charles Dean · Coach' })
  await user.click(checkbox)
  await waitFor(() => expect(checkbox).toBeChecked())
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ specialist_ids: [8, 9, 10] })
})

test('prevents duplicate changes and disables all recipient controls while saving', async () => {
  let finishSave
  fetchMock.mockResolvedValueOnce(response(initialSharing()))
    .mockImplementationOnce(() => new Promise(resolve => { finishSave = resolve }))
  renderPermissions()
  const checkbox = await screen.findByRole('checkbox', { name: 'Michelle Kay · Teacher' })
  act(() => {
    fireEvent.click(checkbox)
    fireEvent.click(checkbox)
  })
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('checkbox', { name: 'Charles Dean · Coach' })).toBeDisabled()
  expect(checkbox).toBeDisabled()
  expect(screen.getByRole('status')).toHaveTextContent('Saving permissions...')
  await act(async () => { finishSave(response(updatedSharing([8]))) })
  expect(checkbox).toBeEnabled()
  expect(checkbox).not.toBeChecked()
  expect(onSharingChanged).toHaveBeenCalledTimes(1)
})

test('preserves saved selections after a failed PUT and allows retrying', async () => {
  fetchMock.mockResolvedValueOnce(response(initialSharing()))
    .mockResolvedValueOnce(response({ error: 'Document is not accessible' }, false))
    .mockResolvedValueOnce(response(updatedSharing([8])))
  const user = userEvent.setup()
  renderPermissions()
  const checkbox = await screen.findByRole('checkbox', { name: 'Michelle Kay · Teacher' })
  await user.click(checkbox)
  expect(await screen.findByRole('alert')).toHaveTextContent('Document is not accessible')
  expect(checkbox).toBeChecked()
  expect(checkbox).toBeEnabled()
  expect(onSharingChanged).not.toHaveBeenCalled()
  await user.click(checkbox)
  await waitFor(() => expect(checkbox).not.toBeChecked())
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(onSharingChanged).toHaveBeenCalledTimes(1)
})

test('shows a loading error and reloads permissions when retrying', async () => {
  fetchMock.mockRejectedValueOnce(new Error('Connection failed'))
    .mockResolvedValueOnce(response(initialSharing()))
  const user = userEvent.setup()
  renderPermissions()
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection failed')
  await user.click(screen.getByRole('button', { name: 'Retry permissions' }))
  expect(await screen.findByRole('checkbox', { name: 'Michelle Kay · Teacher' })).toBeChecked()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('shows only the locked parent when no specialists are linked', async () => {
  fetchMock.mockResolvedValue(response({
    document_id: 25, sharing_mode: 'selected', specialist_ids: [], specialists: [],
  }))
  renderPermissions()
  expect(await screen.findByText('No specialists linked to this child.')).toBeInTheDocument()
  expect(screen.getAllByRole('checkbox')).toHaveLength(1)
  expect(screen.getByRole('checkbox')).toBeChecked()
  expect(screen.getByRole('checkbox')).toBeDisabled()
})

test('rejects permission data belonging to a different document', async () => {
  fetchMock.mockResolvedValue(response(initialSharing(99)))
  renderPermissions()
  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid sharing response.')
  expect(screen.queryByRole('checkbox', { name: 'Michelle Kay · Teacher' })).not.toBeInTheDocument()
})

test('aborts an unfinished GET when the permission panel unmounts', async () => {
  let signal
  fetchMock.mockImplementation((_url, options) => {
    signal = options.signal
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    })
  })
  const { unmount } = renderPermissions()
  expect(signal.aborted).toBe(false)
  await act(async () => { unmount() })
  expect(signal.aborted).toBe(true)
  expect(onSharingChanged).not.toHaveBeenCalled()
})

test('does not restore stale recipients when switching documents during a GET', async () => {
  let finishOldLoad
  fetchMock.mockImplementationOnce(() => new Promise(resolve => { finishOldLoad = resolve }))
    .mockResolvedValueOnce(response({
      document_id: 26,
      sharing_mode: 'selected',
      specialist_ids: [],
      specialists: [{ id: 12, first_name: 'New', last_name: 'Specialist', specialist_type: 'Teacher', required: false, can_view: false }],
    }))
  const { rerender } = renderPermissions()
  rerender(<DocumentPermissions childId={10} documentId={26} token="parent-token" />)
  expect(await screen.findByRole('checkbox', { name: 'New Specialist · Teacher' })).not.toBeChecked()
  await act(async () => { finishOldLoad(response(initialSharing())) })
  expect(screen.queryByRole('checkbox', { name: 'Zoe Allen · uploaded by' })).not.toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'New Specialist · Teacher' })).toBeInTheDocument()
})

test('does not load or render editable permissions in specialist details', () => {
  render(<DocumentDetails
    document={{ id: 25, original_name: 'report.pdf', uploader_name: 'Zoe Allen', category: 'Reports', mime_type: 'application/pdf' }}
    childId={10} token="specialist-token" canManageSharing={false} />)
  expect(screen.queryByRole('region', { name: 'Document permissions' })).not.toBeInTheDocument()
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('refreshes parent document metadata after saving without closing the selected panel', async () => {
  let saved = false
  const document = {
    id: 25, child_id: 10, uploaded_by: 8, original_name: 'report.pdf',
    mime_type: 'application/pdf', category: 'Reports', uploaded_at: '2026-12-18 10:00:00',
    uploader_name: 'Zoe Allen', uploader_role: 'specialist',
  }
  fetchMock.mockImplementation(async (url, options) => {
    if (url === '/api/children/10/documents') {
      return response({ documents: [{ ...document, shared_with: saved ? [{ id: 8 }] : [{ id: 8 }, { id: 9 }] }] })
    }
    if (url === endpoint && options?.method === 'PUT') {
      saved = true
      return response(updatedSharing([8]))
    }
    if (url === endpoint) return response(initialSharing())
    throw new Error(`Unexpected request: ${url}`)
  })
  const user = userEvent.setup()
  render(<DocumentsPage childId={10} token="parent-token" user={{ id: 7, role: 'parent' }} />)
  const checkbox = await screen.findByRole('checkbox', { name: 'Michelle Kay · Teacher' })
  const panel = screen.getByRole('complementary', { name: 'Selected document' })
  await user.click(checkbox)
  await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url === '/api/children/10/documents')).toHaveLength(2))
  expect(screen.getByRole('complementary', { name: 'Selected document' })).toBe(panel)
  expect(screen.getByRole('checkbox', { name: 'Michelle Kay · Teacher' })).not.toBeChecked()
  expect(fetchMock.mock.calls.filter(([url, options]) => url === endpoint && options?.method !== 'PUT')).toHaveLength(1)
})
