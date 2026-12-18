import './Profiles.css'
import { useEffect, useState } from 'react'
import SpecialistLinkForm from './SpecialistLinkForm'
import ChildLoginCode from './ChildLoginCode'

function LinkedSpecialists({ childId, token, childName = 'your child' }) {
  const [specialists, setSpecialists] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [unlinkError, setUnlinkError] = useState('')
  const [unlinking, setUnlinking] = useState(false)
  const [version, setVersion] = useState(0)
  const [pending, setPending] = useState(null)
  const url = `/api/children/${childId}/specialists`

  function refreshList() {
    setLoading(true)
    setLoadError('')
    setVersion(previous => previous + 1)
  }

  useEffect(() => {
    const controller = new AbortController()

    async function loadSpecialists() {
      try {
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        })
        const data = await response.json()

        if (!response.ok || !Array.isArray(data.specialists)) {
          throw new Error(data.error || 'Could not load linked specialists.')
        }

        if (!controller.signal.aborted) {
          setSpecialists(data.specialists)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(error.message)
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    loadSpecialists()
    return () => controller.abort()
  }, [url, token, version])

  async function unlinkSpecialist(specialist) {
    setUnlinkError('')
    setUnlinking(true)

    try {
      const response = await fetch(`${url}/${specialist.specialist_id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmed: true }),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => null)
        throw new Error(data?.error || 'Could not unlink the specialist.')
      }

      setPending(null)
      refreshList()
    } catch (error) {
      setPending(null)
      setUnlinkError(error.message)
    } finally {
      setUnlinking(false)
    }
  }

  return (
    <div className="access-view">
      <h1>Linked Specialists</h1>
      <p>Manage the specialists linked to {childName} and choose their access.<br />
        People who are not linked cannot view your child’s information.</p>
      <div className="access-columns">
      <section className="profile-card" aria-label="Linked specialists">
        <div className="profile-line">
          <h2>Specialists linked to {childName}</h2>
          {!loading && !loadError && <small>{specialists.length} {specialists.length === 1 ? 'person' : 'people'}</small>}
        </div>

        {loading && <p role="status">Loading specialists...</p>}
        {unlinkError && <p role="alert">{unlinkError}</p>}
        {loadError && (
          <div>
            <p role="alert">{loadError}</p>
            <button type="button" onClick={refreshList}>Try Again</button>
          </div>
        )}

        {!loading && !loadError && (
          specialists.length === 0 ? (
            <p>No specialists linked yet.</p>
          ) : (
            <ul className="access-list">
              {specialists.map(person => {
                const name = person.first_name + ' ' + person.last_name
                const confirming = pending === person.specialist_id
                return (
                  <li key={person.specialist_id} className={confirming ? 'confirm-access' : ''}>
                    <div className="profile-line">
                      <span className="profile-avatar" aria-hidden="true">{person.first_name[0]}{person.last_name[0]}</span>
                      <div className="profile-person">
                        <strong>{name}</strong> <span>{person.specialist_type}</span>
                        <small>{person.email}</small>
                      </div>
                      {!confirming && (
                        <button disabled={unlinking} aria-label={'Unlink ' + name}
                          onClick={() => setPending(person.specialist_id)}>Remove</button>
                      )}
                    </div>
                    {confirming ? (
                      <div role="group" aria-label="Confirm removal">
                        <strong>Remove {name}’s access?</strong>
                        <p>{name} will no longer be able to view {childName}’s records or add new entries.</p>
                        <button disabled={unlinking} onClick={() => setPending(null)}>Cancel</button>
                        <button disabled={unlinking} onClick={() => unlinkSpecialist(person)}>Yes, remove</button>
                      </div>
                    ) : <div className="access-level">Access permission <span>View &amp; contribute</span></div>}
                  </li>
                )
              })}
            </ul>
          )
        )}
      </section>
      <div className="access-aside">
        <SpecialistLinkForm childId={childId} token={token} onLinked={refreshList} />
        <section className="profile-card">
          <h2>{childName}’s child account</h2>
          <p>{childName} can only see their own tasks and schedule. Specialist entries, documents, and statistics are hidden from the child account.</p>
          <strong>This privacy setting cannot be changed.</strong>
          <ChildLoginCode key={JSON.stringify([childId, token])} childId={childId} token={token} />
        </section>
      </div>
      </div>
    </div>
  )
}

export default LinkedSpecialists
