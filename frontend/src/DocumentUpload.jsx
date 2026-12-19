import uploadIcon from './assets/document-upload.svg'
import { useId, useRef, useState } from 'react'
import './Documents.css'

const MAX_SIZE = 10 * 1024 * 1024

const fileTypes = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
}

function DocumentUpload({ childId, token, onUploaded, pickerId }) {
  const generatedId = useId()
  const inputId = pickerId || generatedId
  const inputRef = useRef(null)
  const submitting = useRef(false)

  const [file, setFile] = useState(null)
  const [category, setCategory] = useState('')
  const [saving, setSaving] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function chooseFile(files) {
    if (submitting.current) return

    setError('')
    setSuccess('')
    setFile(null)
    setCategory('')

    if (!files || files.length === 0) return

    if (files.length !== 1) {
      setError('Please select one file at a time.')
      return
    }

    const selected = files[0]
    const extension = selected.name.split('.').pop().toLowerCase()
    const expectedType = fileTypes[extension]

    if (!expectedType || (
      selected.type && selected.type !== expectedType
    )) {
      setError('Only PDF, JPG and PNG files are allowed.')
      return
    }

    if (selected.size === 0) {
      setError('Please select a nonempty file.')
      return
    }

    if (selected.size > MAX_SIZE) {
      setError('File must be at most 10 MB.')
      return
    }

    setFile(selected)
  }

  async function handleSubmit(event) {
    event.preventDefault()

    if (submitting.current) return

    setError('')
    setSuccess('')

    if (!childId || !token) {
      setError('Please sign in and select a child first.')
      return
    }

    if (!file || !category) {
      setError('Please select a file and a category.')
      return
    }

    submitting.current = true
    setSaving(true)

    const body = new FormData()
    body.append('category', category)
    body.append('file', file)

    let uploadedDocument

    try {
      const response = await fetch(
        `/api/children/${childId}/documents`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body,
        }
      )

      const data = await response.json().catch(() => null)

      if (response.status !== 201 || !data?.document) {
        setError(
          data?.error || 'Could not upload the document. Please try again.'
        )
        return
      }

      uploadedDocument = data.document
      setFile(null)
      setCategory('')
      setSuccess('Document uploaded successfully.')

      if (inputRef.current) {
        inputRef.current.value = ''
      }
    } catch {
      setError('Could not reach the server. Please try again.')
    } finally {
      submitting.current = false
      setSaving(false)
    }

    if (uploadedDocument) {
      onUploaded?.(uploadedDocument)
    }
  }

  return (
    <form
      className="document-upload"
      onSubmit={handleSubmit}
      aria-label="Upload a document"
      aria-busy={saving}
    >
      <div
        className={`document-dropzone${dragging ? ' is-dragging' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          if (!saving) setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setDragging(false)
          }
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          chooseFile(event.dataTransfer.files)
        }}
      >
        <input
          ref={inputRef}
          id={inputId}
          className="document-file-input"
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          aria-label="Document file"
          disabled={saving}
          onChange={(event) => {
            chooseFile(event.target.files)
            event.target.value = ''
          }}
        />
<div className="document-drop-instructions">
  <img src={uploadIcon} alt="" />
  <span>Drag a file here or</span>
          <label htmlFor={inputId}>browse your computer</label>
        </div>

        <p>PDF, JPG or PNG · Maximum 10 MB</p>
      </div>

      {file && (
        <fieldset className="document-upload-selection" disabled={saving}>
          <legend>Selected document</legend>

          <p className="document-selected-name">{file.name}</p>

          <label htmlFor={`${inputId}-category`}>Category</label>
          <select
            id={`${inputId}-category`}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            required
          >
            <option value="">Choose a category</option>
            <option value="Reports">Reports</option>
            <option value="Assessments">Assessments</option>
            <option value="Health">Health</option>
            <option value="Forms">Forms</option>
          </select>

          <div className="document-upload-actions">
            <button type="submit" className="document-upload-submit">
              {saving ? 'Uploading...' : 'Upload document'}
            </button>

            <button
              type="button"
              className="document-upload-cancel"
              onClick={() => {
                setFile(null)
                setCategory('')
                setError('')
              }}
            >
              Cancel
            </button>
          </div>
        </fieldset>
      )}

      {error && (
        <p className="document-upload-error" role="alert">{error}</p>
      )}

      {success && (
        <p className="document-upload-success" role="status">{success}</p>
      )}
    </form>
  )
}

export default DocumentUpload