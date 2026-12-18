import lockIcon from '../src/assets/document-lock.svg'
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import DocumentSharedWith from '../src/DocumentSharedWith'
import DocumentsPage from '../src/DocumentsPage'

const zoe = { id: 8, first_name: 'Zoe', last_name: 'Allen', specialist_type: 'Teacher' }
const emmy = { id: 9, first_name: 'Emmy', last_name: 'Avery', specialist_type: 'Psychologist' }
const document = {
  id: 25, child_id: 10, uploaded_by: 7, original_name: 'report.pdf',
  mime_type: 'application/pdf', category: 'Reports', uploaded_at: '2026-12-18 10:00:00',
  uploader_name: 'Demo Parent', uploader_role: 'parent', sharing_mode: 'selected',
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function response(data, ok = true) {
  return { ok, status: ok ? 200 : 403, json: async () => data }
}

function permissionResponse(doc, people = [zoe]) {
  return {
    document_id: doc.id,
    sharing_mode: 'selected',
    specialist_ids: doc.shared_with.map(person => person.id),
    specialists: people.map(person => ({
      ...person,
      required: doc.uploaded_by === person.id,
      can_view: doc.shared_with.some(recipient => recipient.id === person.id),
    })),
  }
}

function renderPage() {
  return render(<DocumentsPage childId={10} token="parent-token" user={{ id: 7, role: 'parent' }} />)
}

test('shows Private with the local lock asset when the API reports no specialist access', () => {
  const { container } = render(<DocumentSharedWith recipients={[]} isPrivate />)
  expect(screen.getByText('Private')).toBeInTheDocument()
  expect(screen.queryByRole('list')).not.toBeInTheDocument()
  expect(container.querySelector('img')).toHaveAttribute('src', lockIcon)
})

test('shows recipient initials with accessible full names and specialist types', () => {
  render(<DocumentSharedWith recipients={[zoe, emmy]} isPrivate={false} />)
  const list = screen.getByRole('list', { name: 'Shared with specialists' })
  expect(within(list).getAllByRole('listitem')).toHaveLength(2)
  expect(within(list).getByRole('img', { name: 'Zoe Allen · Teacher' }))
    .toHaveAttribute('title', 'Zoe Allen · Teacher')
  expect(within(list).getByText('ZA')).toBeInTheDocument()
  expect(within(list).getByText('EA')).toBeInTheDocument()
  expect(screen.queryByText('Private')).not.toBeInTheDocument()
})

test('does not label a linked uploader recipient as Private', () => {
  render(<DocumentSharedWith recipients={[zoe]} isPrivate={false} />)
  expect(screen.getByRole('img', { name: 'Zoe Allen · Teacher' })).toBeInTheDocument()
  expect(screen.queryByText('Private')).not.toBeInTheDocument()
})

test.each([
  ['missing metadata', undefined, undefined],
  ['invalid recipient data', 'broken', false],
  ['contradictory private state', [zoe], true],
  ['contradictory shared state', [], false],
])('does not incorrectly report Private for %s', (_name, recipients, isPrivate) => {
  render(<DocumentSharedWith recipients={recipients} isPrivate={isPrivate} />)
  expect(screen.getByText('Sharing unavailable')).toBeInTheDocument()
  expect(screen.queryByText('Private')).not.toBeInTheDocument()
  expect(screen.queryByRole('list')).not.toBeInTheDocument()
})

test('handles malformed individual recipients without rendering misleading badges', () => {
  render(<DocumentSharedWith recipients={[{ id: 8, first_name: 'Zoe' }]} isPrivate={false} />)
  expect(screen.getByText('Sharing unavailable')).toBeInTheDocument()
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
})

test('adds the Shared with column and displays each row own sharing state', async () => {
  const docs = [
    { ...document, original_name: 'private.pdf', shared_with: [], is_private: true },
    { ...document, id: 26, original_name: 'shared.pdf', shared_with: [zoe, emmy], is_private: false },
  ]
  vi.stubGlobal('fetch', vi.fn(async url => {
    if (url === '/api/children/10/documents') return response({ documents: docs })
    const match = url.match(/\/documents\/(\d+)\/permissions$/)
    if (match) return response(permissionResponse(docs.find(doc => doc.id === Number(match[1])), [zoe, emmy]))
    throw new Error(`Unexpected request: ${url}`)
  }))
  renderPage()
  const table = await screen.findByRole('table')
  expect(within(table).getByRole('columnheader', { name: 'Shared with' })).toBeInTheDocument()
  expect(within(table).getAllByRole('columnheader')).toHaveLength(5)
  const privateRow = within(table).getByRole('button', { name: 'private.pdf', exact: true }).closest('tr')
  const sharedRow = within(table).getByRole('button', { name: 'shared.pdf', exact: true }).closest('tr')
  expect(within(privateRow).getByText('Private')).toBeInTheDocument()
  expect(within(privateRow).queryByRole('list')).not.toBeInTheDocument()
  expect(within(sharedRow).getByRole('img', { name: 'Zoe Allen · Teacher' })).toBeInTheDocument()
  expect(within(sharedRow).getByRole('img', { name: 'Emmy Avery · Psychologist' })).toBeInTheDocument()
  expect(within(sharedRow).queryByText('Private')).not.toBeInTheDocument()
})

test('updates the sharing column after removing and restoring a recipient', async () => {
  let current = { ...document, shared_with: [zoe], is_private: false }
  const fetchMock = vi.fn(async (url, options) => {
    if (url === '/api/children/10/documents') return response({ documents: [{ ...current }] })
    if (url === '/api/children/10/documents/25/permissions') {
      if (options?.method === 'PUT') {
        const ids = JSON.parse(options.body).specialist_ids
        current = { ...current, shared_with: ids.includes(zoe.id) ? [zoe] : [], is_private: !ids.includes(zoe.id) }
      }
      return response(permissionResponse(current))
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  const user = userEvent.setup()
  renderPage()
  const checkbox = await screen.findByRole('checkbox', { name: 'Zoe Allen · Teacher' })
  const row = screen.getByRole('table').querySelector('tbody tr')
  expect(within(row).getByRole('img', { name: 'Zoe Allen · Teacher' })).toBeInTheDocument()
  await user.click(checkbox)
  expect(await within(row).findByText('Private')).toBeInTheDocument()
  expect(within(row).queryByRole('img', { name: 'Zoe Allen · Teacher' })).not.toBeInTheDocument()
  await user.click(checkbox)
  expect(await within(row).findByRole('img', { name: 'Zoe Allen · Teacher' })).toBeInTheDocument()
  expect(within(row).queryByText('Private')).not.toBeInTheDocument()
  expect(fetchMock.mock.calls.filter(([url]) => url === '/api/children/10/documents')).toHaveLength(3)
})

test('keeps existing sharing badges when the permission save fails', async () => {
  const doc = { ...document, shared_with: [zoe], is_private: false }
  const fetchMock = vi.fn(async (url, options) => {
    if (url === '/api/children/10/documents') return response({ documents: [doc] })
    if (options?.method === 'PUT') return response({ error: 'Could not save permissions' }, false)
    return response(permissionResponse(doc))
  })
  vi.stubGlobal('fetch', fetchMock)
  const user = userEvent.setup()
  renderPage()
  await user.click(await screen.findByRole('checkbox', { name: 'Zoe Allen · Teacher' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save permissions')
  const table = screen.getByRole('table')
  expect(within(table).getByRole('img', { name: 'Zoe Allen · Teacher' })).toBeInTheDocument()
  expect(within(table).queryByText('Private')).not.toBeInTheDocument()
  expect(fetchMock.mock.calls.filter(([url]) => url === '/api/children/10/documents')).toHaveLength(1)
})

test('does not restore removed recipients when the document list is reopened', async () => {
  let people = [zoe]
  const fetchMock = vi.fn(async url => {
    const doc = { ...document, shared_with: people, is_private: people.length === 0 }
    if (url === '/api/children/10/documents') return response({ documents: [doc] })
    return response(permissionResponse(doc, people))
  })
  vi.stubGlobal('fetch', fetchMock)
  const { unmount } = renderPage()
  expect(await within(await screen.findByRole('table')).findByRole('img', { name: 'Zoe Allen · Teacher' })).toBeInTheDocument()
  unmount()
  people = []
  renderPage()
  const table = await screen.findByRole('table')
  expect(within(table).getByText('Private')).toBeInTheDocument()
  expect(within(table).queryByRole('img', { name: 'Zoe Allen · Teacher' })).not.toBeInTheDocument()
})
