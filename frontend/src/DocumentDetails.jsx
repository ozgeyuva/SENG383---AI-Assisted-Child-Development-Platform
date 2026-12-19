import { useEffect, useRef, useState } from 'react'
import DocumentPermissions from './DocumentPermissions'

export default function DocumentDetails({
  document,
  childId,
  token,
  canManageSharing = false,
  onSharingChanged,
}) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const requestRef = useRef(null)

  useEffect(() => {
    return () => requestRef.current?.abort()
  }, [])

  async function openDocument(action) {
    if (requestRef.current) return

    let previewWindow = null

    if (action === 'view') {
      previewWindow = window.open('about:blank', '_blank')

      if (!previewWindow) {
        setError('Please allow pop-ups to view the document.')
        return
      }

      previewWindow.opener = null
    }

    const controller = new AbortController()
    requestRef.current = controller
    setBusy(action)
    setError('')

    try {
      const response = await fetch(
        `/api/children/${childId}/documents/${document.id}/${action}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
          cache: 'no-store',
        }
      )

      if (!response.ok) {
        const data = await response.json().catch(() => null)
        throw new Error(data?.error || 'Could not open the document.')
      }

      const blob = await response.blob()

      if (controller.signal.aborted) return

      const url = URL.createObjectURL(blob)

      // Keep the URL available while the browser starts reading the file.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)

      if (action === 'view') {
        if (!previewWindow.closed) {
          previewWindow.location.replace(url)
        }
      } else {
        const link = window.document.createElement('a')
        link.href = url
        link.download = document.original_name
        window.document.body.appendChild(link)
        link.click()
        link.remove()
      }
    } catch (error) {
      previewWindow?.close()

      if (!controller.signal.aborted) {
        setError(error.message || 'Could not reach the server.')
      }
    } finally {
      requestRef.current = null

      if (!controller.signal.aborted) {
        setBusy('')
      }
    }
  }

  return (
    <aside className="document-details" aria-label="Selected document">
      <p className="document-details-label">Selected document</p>

      <h2>{document.original_name}</h2>

      <p className="document-details-meta">
        Uploaded by {document.uploader_name || 'Unknown uploader'}
      </p>

      <div className="document-details-actions">
        <button
          type="button"
          disabled={!!busy}
          onClick={() => openDocument('view')}
        >
          {busy === 'view' ? 'Opening...' : 'View'}
        </button>

        <button
          type="button"
          disabled={!!busy}
          onClick={() => openDocument('download')}
        >
          {busy === 'download' ? 'Downloading...' : 'Download'}
        </button>
      </div>

      {error && (
        <p className="document-upload-error" role="alert">
          {error}
        </p>
      )}

      <dl className="document-details-info">
        <div>
          <dt>Category</dt>
          <dd>{document.category}</dd>
        </div>
        <div>
          <dt>File type</dt>
          <dd>{document.mime_type}</dd>
        </div>
      </dl>

      {canManageSharing ? (
        <DocumentPermissions
          key={JSON.stringify([childId, document.id, token])}
          childId={childId}
          documentId={document.id}
          token={token}
          onSharingChanged={onSharingChanged}
        />
      ) : (
        <section className="document-access-note">
          <h3>Document sharing</h3>
          <p>
            Sharing is managed by the parent. Children cannot view documents.
          </p>
        </section>
      )}
    </aside>
  )
}
