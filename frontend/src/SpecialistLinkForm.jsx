import { useState } from 'react'

function SpecialistLinkForm({ childId, token, onLinked }) {
  const [email, setEmail] = useState('')
  const [specialistType, setSpecialistType] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return

    setError('')
    setSuccess('')
    setSaving(true)

    try {
      const response = await fetch(`/api/children/${childId}/specialists`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email: email.trim(),
          specialist_type: specialistType.trim(),
        }),
      })

      const data = await response.json().catch(() => null)

      if (response.status !== 201) {
        setError(data?.error || 'Could not link the specialist. Please try again.')
        return
      }

      setSuccess('Specialist linked successfully.')
      setEmail('')
      setSpecialistType('')
      onLinked?.()
    } catch {
      setError('Could not reach the server. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="child-form profile-card link-profile" onSubmit={handleSubmit}>
      <h2>Link a specialist</h2>
      <p>Specialists must register with Lumi before you can link their account.</p>

      <fieldset disabled={saving}>
        <label>
          Specialist email
          <input
            type="email"
            aria-invalid={!!error}
            aria-describedby={error ? "link-error" : undefined}
            value={email}
            onChange={(event) => { setEmail(event.target.value); setError(''); setSuccess('') }}
            required
          />
        </label>
        {error && <p id="link-error" role="alert">{error}</p>}

        <label>
          Specialist type
          <input
            type="text" list="specialist-types"
            value={specialistType}
            onChange={(event) => setSpecialistType(event.target.value)}
            placeholder="e.g. Teacher"
            required
          />
        </label>
        <datalist id="specialist-types">
          {['Doctor', 'Teacher', 'Psychiatrist', 'Special Education', 'Coach'].map(type => <option key={type}>{type}</option>)}
        </datalist>
        <label>Access permission
          <select disabled><option>View &amp; contribute</option></select>
        </label>
      </fieldset>

      <button type="submit" className="primary-button" disabled={saving || !email.trim() || !specialistType.trim()}>
        {saving ? 'Linking...' : 'Link Specialist'}
      </button>


      {success && <p className="form-success" role="status">{success}</p>}
    </form>
  )
}

export default SpecialistLinkForm