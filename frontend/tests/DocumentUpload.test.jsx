import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import DocumentUpload from '../src/DocumentUpload'

let fetchMock
let onUploaded

beforeEach(() => {
  fetchMock = vi.fn()
  onUploaded = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderUpload() {
  render(
    <DocumentUpload
      childId={10}
      token="parent-token"
      onUploaded={onUploaded}
    />
  )
}

function chooseFile(file = new File(
  ['%PDF-1.4 test'],
  'report.pdf',
  { type: 'application/pdf' }
)) {
  fireEvent.change(screen.getByLabelText('Document file'), {
    target: { files: [file] },
  })

  return file
}

function chooseCategory() {
  fireEvent.change(screen.getByLabelText('Category'), {
    target: { value: 'Reports' },
  })
}

async function submit() {
  await act(async () => {
    fireEvent.submit(
      screen.getByRole('form', { name: 'Upload a document' })
    )
  })
}

test('uploads the file and category with the current session token', async () => {
  const document = {
    id: 25,
    original_name: 'report.pdf',
    category: 'Reports',
  }

  fetchMock.mockResolvedValue({
    status: 201,
    json: async () => ({ document }),
  })

  renderUpload()
  chooseFile()
  chooseCategory()
  await submit()

  expect(fetchMock).toHaveBeenCalledTimes(1)

  const [url, options] = fetchMock.mock.calls[0]

  expect(url).toBe('/api/children/10/documents')
  expect(options.method).toBe('POST')
  expect(options.headers).toEqual({
    Authorization: 'Bearer parent-token',
  })

  expect(options.body).toBeInstanceOf(FormData)
  expect(options.body.get('category')).toBe('Reports')
  expect(options.body.get('file').name).toBe('report.pdf')
  expect(options.body.get('file').type).toBe('application/pdf')

  expect(onUploaded).toHaveBeenCalledWith(document)
  expect(screen.getByRole('status').textContent)
    .toBe('Document uploaded successfully.')
  expect(screen.queryByLabelText('Category')).toBeNull()
})

test('requires a category before sending the file', async () => {
  renderUpload()
  chooseFile()
  await submit()

  expect(fetchMock).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent)
    .toBe('Please select a file and a category.')
})

test('rejects an unsupported file before sending a request', () => {
  renderUpload()

  chooseFile(new File(
    ['text'],
    'notes.txt',
    { type: 'text/plain' }
  ))

  expect(screen.getByRole('alert').textContent)
    .toBe('Only PDF, JPG and PNG files are allowed.')
  expect(fetchMock).not.toHaveBeenCalled()
  expect(screen.queryByLabelText('Category')).toBeNull()
})

test('rejects a file larger than 10 MB before sending a request', () => {
  renderUpload()

  const file = new File(
    ['%PDF-1.4'],
    'large.pdf',
    { type: 'application/pdf' }
  )

  Object.defineProperty(file, 'size', {
    value: 10 * 1024 * 1024 + 1,
  })

  chooseFile(file)

  expect(screen.getByRole('alert').textContent)
    .toBe('File must be at most 10 MB.')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('preserves the selection when the server rejects the upload', async () => {
  fetchMock.mockResolvedValue({
    status: 403,
    json: async () => ({
      error: 'Child profile is not accessible',
    }),
  })

  renderUpload()
  chooseFile()
  chooseCategory()
  await submit()

  expect(screen.getByRole('alert').textContent)
    .toBe('Child profile is not accessible')
  expect(screen.getByText('report.pdf')).toBeTruthy()
  expect(screen.getByLabelText('Category').value).toBe('Reports')
  expect(onUploaded).not.toHaveBeenCalled()
  expect(screen.queryByRole('status')).toBeNull()
})

test('allows retrying the same file after a connection failure', async () => {
  const document = { id: 25, original_name: 'report.pdf' }

  fetchMock
    .mockRejectedValueOnce(new Error('Connection failed'))
    .mockResolvedValueOnce({
      status: 201,
      json: async () => ({ document }),
    })

  renderUpload()
  chooseFile()
  chooseCategory()
  await submit()

  expect(screen.getByRole('alert').textContent)
    .toBe('Could not reach the server. Please try again.')

  await submit()

  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(onUploaded).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('status').textContent)
    .toBe('Document uploaded successfully.')
})

test('prevents duplicate submissions while the upload is pending', async () => {
  let finishUpload

  fetchMock.mockImplementation(() => new Promise(resolve => {
    finishUpload = resolve
  }))

  renderUpload()
  chooseFile()
  chooseCategory()

  const form = screen.getByRole('form', {
    name: 'Upload a document',
  })

  await act(async () => {
    fireEvent.submit(form)
    fireEvent.submit(form)
  })

  expect(fetchMock).toHaveBeenCalledTimes(1)

  expect(
    screen.getByRole('button', { name: 'Uploading...' })
  ).toBeDisabled()

  await act(async () => {
    finishUpload({
      status: 201,
      json: async () => ({
        document: { id: 25, original_name: 'report.pdf' },
      }),
    })
  })

  expect(onUploaded).toHaveBeenCalledTimes(1)
})