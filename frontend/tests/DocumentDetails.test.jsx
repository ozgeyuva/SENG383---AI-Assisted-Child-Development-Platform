import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import DocumentDetails from '../src/DocumentDetails'

const NativeURL = globalThis.URL

const document = {
  id: 25,
  original_name: 'report.pdf',
  uploader_name: 'Demo Parent',
  mime_type: 'application/pdf',
  category: 'Reports',
}

let fetchMock
let createObjectURL
let revokeObjectURL
let previewWindow
let openMock
let downloads

beforeEach(() => {
  vi.useFakeTimers()

  fetchMock = vi.fn()
  createObjectURL = vi.fn(() => 'blob:document-test')
  revokeObjectURL = vi.fn()
  downloads = []

  previewWindow = {
    opener: {},
    closed: false,
    location: {
      replace: vi.fn(),
    },
    close: vi.fn(),
  }

  openMock = vi.fn(() => previewWindow)

  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('open', openMock)

  class TestURL extends NativeURL {
    static createObjectURL = createObjectURL
    static revokeObjectURL = revokeObjectURL
  }

  vi.stubGlobal('URL', TestURL)

  vi.spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function () {
      downloads.push({
        href: this.href,
        filename: this.download,
      })
    })
})

afterEach(() => {
  cleanup()
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderDetails() {
  return render(
    <DocumentDetails
      document={document}
      childId={10}
      token="parent-token"
    />
  )
}

async function clickButton(name) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name, exact: true }))
  })
}

test('views the exact returned file using the session token', async () => {
  const file = new Blob(['%PDF-1.4 test'], {
    type: 'application/pdf',
  })

  fetchMock.mockResolvedValue({
    ok: true,
    blob: async () => file,
  })

  renderDetails()
  await clickButton('View')

  expect(fetchMock).toHaveBeenCalledWith(
    '/api/children/10/documents/25/view',
    expect.objectContaining({
      headers: {
        Authorization: 'Bearer parent-token',
      },
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    })
  )

  expect(createObjectURL).toHaveBeenCalledWith(file)
  expect(previewWindow.opener).toBeNull()
  expect(previewWindow.location.replace)
    .toHaveBeenCalledWith('blob:document-test')

  vi.advanceTimersByTime(60_000)

  expect(revokeObjectURL).toHaveBeenCalledWith('blob:document-test')
})

test('downloads the returned file with its original name', async () => {
  const file = new Blob(['%PDF-1.4 test'], {
    type: 'application/pdf',
  })

  fetchMock.mockResolvedValue({
    ok: true,
    blob: async () => file,
  })

  renderDetails()
  await clickButton('Download')

  expect(fetchMock).toHaveBeenCalledWith(
    '/api/children/10/documents/25/download',
    expect.objectContaining({
      headers: {
        Authorization: 'Bearer parent-token',
      },
    })
  )

  expect(createObjectURL).toHaveBeenCalledWith(file)
  expect(downloads).toEqual([
    {
      href: 'blob:document-test',
      filename: 'report.pdf',
    },
  ])
  expect(openMock).not.toHaveBeenCalled()
})

test('does not open a file when the server rejects access', async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    status: 403,
    json: async () => ({
      error: 'Document is not accessible',
    }),
  })

  renderDetails()
  await clickButton('View')

  expect(screen.getByRole('alert').textContent)
    .toBe('Document is not accessible')

  expect(previewWindow.close).toHaveBeenCalled()
  expect(previewWindow.location.replace).not.toHaveBeenCalled()
  expect(createObjectURL).not.toHaveBeenCalled()
  expect(downloads).toEqual([])
})

test('shows feedback when the browser blocks the preview tab', async () => {
  openMock.mockReturnValue(null)

  renderDetails()
  await clickButton('View')

  expect(screen.getByRole('alert').textContent)
    .toBe('Please allow pop-ups to view the document.')

  expect(fetchMock).not.toHaveBeenCalled()
})

test('aborts a pending request when the details panel closes', async () => {
  let requestSignal

  fetchMock.mockImplementation((_url, options) => {
    requestSignal = options.signal

    return new Promise((_resolve, reject) => {
      requestSignal.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'))
      }, { once: true })
    })
  })

  const { unmount } = renderDetails()

  await clickButton('View')

  expect(requestSignal.aborted).toBe(false)

  await act(async () => {
    unmount()
  })

  expect(requestSignal.aborted).toBe(true)
  expect(previewWindow.close).toHaveBeenCalled()
  expect(createObjectURL).not.toHaveBeenCalled()
})