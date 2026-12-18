import { useEffect, useId, useState } from 'react'
import DocumentUpload from './DocumentUpload'
import DocumentDetails from './DocumentDetails'
import DocumentSharedWith from './DocumentSharedWith'
import uploadIcon from './assets/document-upload.svg'
import searchIcon from './assets/document-search.svg'
import './Documents.css'

const categories = ['Reports', 'Assessments', 'Health', 'Forms']

function formatDate(value) {
  const date = new Date(
    value.includes('T') ? value : `${value.replace(' ', 'T')}Z`
  )

  return Number.isNaN(date.getTime())
    ? 'Unknown date'
    : new Intl.DateTimeFormat('en', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(date)
}

export default function DocumentsPage({ childId, token, user }) {
  const pickerId = useId()
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [selectedId, setSelectedId] = useState(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadDocuments() {
      try {
        const response = await fetch(
          `/api/children/${childId}/documents`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
          }
        )

        const data = await response.json()

        if (!response.ok || !Array.isArray(data.documents)) {
          throw new Error(data.error || 'Could not load documents.')
        }

        if (!controller.signal.aborted) {
          setDocuments(data.documents)
          setError('')
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setDocuments([])
          setError(error.message || 'Could not load documents.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    loadDocuments()

    return () => controller.abort()
  }, [childId, token, version])

  function refreshDocuments() {
    setError('')
    setLoading(true)
    setVersion(previous => previous + 1)
  }

  function handleUploaded(document) {
    setSelectedId(document.id)
    setSearch('')
    setCategory('')
    refreshDocuments()
  }

  const query = search.trim().toLowerCase()

  const visibleDocuments = documents.filter(document => (
    (!category || document.category === category) &&
    document.original_name.toLowerCase().includes(query)
  ))

  const selectedDocument = loading || error
    ? null
    : visibleDocuments.find(document => document.id === selectedId)
      || visibleDocuments[0]
      || null

  return (
    <section className="documents-view" aria-labelledby="documents-title">
      <header className="documents-heading">
        <div>
          <h1 id="documents-title">Documents</h1>
          <p>Reports, assessments, and forms.</p>
        </div>

        <label className="documents-upload-trigger" htmlFor={pickerId}>
          <img src={uploadIcon} alt="" />
          Upload document
        </label>
      </header>

      <div className="documents-tools">
        <label className="documents-search">
          <img src={searchIcon} alt="" />
          <input
            type="search"
            aria-label="Search documents"
            placeholder="Search documents"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </label>

        <div className="documents-filters" aria-label="Document categories">
          <button
            type="button"
            aria-pressed={category === ''}
            onClick={() => setCategory('')}
          >
            All{!loading && !error ? ` · ${documents.length}` : ''}
          </button>

          {categories.map(item => (
            <button
              key={item}
              type="button"
              aria-pressed={category === item}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div className="documents-columns">
        <section className="documents-list-card" aria-label="Child documents">
          {loading ? (
            <p className="documents-message" role="status">
              Loading documents...
            </p>
          ) : error ? (
            <div className="documents-message">
              <p className="document-upload-error" role="alert">
                {error}
              </p>
              <button
                type="button"
                className="secondary-button"
                onClick={refreshDocuments}
              >
                Try Again
              </button>
            </div>
          ) : (
            <>
              <div className="documents-table-scroll">
                <table className="documents-table">
                  <thead>
                    <tr>
                      <th scope="col">Document</th>
                      <th scope="col">Type</th>
                      <th scope="col">Uploaded by</th>
                      <th scope="col">Date</th>
                      <th scope="col">Shared with</th>
                    </tr>
                  </thead>

                  <tbody>
                    {visibleDocuments.map(document => (
                      <tr
                        key={document.id}
                        className={
                          selectedDocument?.id === document.id
                            ? 'is-selected'
                            : ''
                        }
                      >
                        <td>
                          <div className="documents-file">
                            <span className="documents-file-format">
                              {document.mime_type === 'application/pdf'
                                ? 'PDF'
                                : document.mime_type === 'image/png'
                                  ? 'PNG'
                                  : 'JPG'}
                            </span>

                            <button
                              type="button"
                              className="document-select-button"
                              aria-pressed={
                                selectedDocument?.id === document.id
                              }
                              onClick={() => setSelectedId(document.id)}
                            >
                              {document.original_name}
                            </button>
                          </div>
                        </td>

                        <td>
                          <span
                            className="documents-category"
                            data-category={document.category}
                          >
                            {document.category}
                          </span>
                        </td>

                        <td>
                          {document.uploaded_by === user?.id
                            ? 'You'
                            : document.uploader_name}
                        </td>

                        <td>
                          <time
                            dateTime={
                              document.uploaded_at.replace(' ', 'T')
                            }
                          >
                            {formatDate(document.uploaded_at)}
                          </time>
                        </td>

                        <td className="documents-sharing-cell">
                          <DocumentSharedWith
                            recipients={document.shared_with}
                            isPrivate={document.is_private}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {visibleDocuments.length === 0 && (
                <p className="documents-message">
                  {documents.length === 0
                    ? 'No documents yet. Upload your first document.'
                    : 'No documents match your search or category.'}
                </p>
              )}
            </>
          )}

          <DocumentUpload
            pickerId={pickerId}
            childId={childId}
            token={token}
            onUploaded={handleUploaded}
          />
        </section>

        {selectedDocument ? (
          <DocumentDetails
            key={JSON.stringify([
              childId,
              token,
              selectedDocument.id,
            ])}
            document={selectedDocument}
            childId={childId}
            token={token}
            canManageSharing={user?.role === 'parent'}
            onSharingChanged={() => setVersion(previous => previous + 1)}
          />
        ) : (
          <aside
            className="document-details document-details-empty"
            aria-label="Selected document"
          >
            <p className="document-details-label">Selected document</p>
            <p>Select a document to view its details.</p>
          </aside>
        )}
      </div>
    </section>
  )
}
