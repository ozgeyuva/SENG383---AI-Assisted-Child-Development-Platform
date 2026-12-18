import { useEffect, useState } from 'react'
import { profileAge } from './profileAge'
import logo from './assets/lumi-logo.png'
import ChildSchedule from './ChildSchedule'
import AssignedTasks from './AssignedTasks'
import TaskSidebar from './TaskSidebar'
import Observations from './Observations'
import DocumentsPage from './DocumentsPage'
import './Profiles.css'
import './Tasks.css'

function SpecialistDashboard({ user, token, onLogout }) {
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ')
  const [children, setChildren] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [selectedChildId, setSelectedChildId] = useState(null)
  const [view, setView] = useState('children')
  const [newEntry, setNewEntry] = useState(false)
  const [taskNavigationVersion, setTaskNavigationVersion] = useState(0)
  const [taskPage, setTaskPage] = useState('Assigned Tasks')
  const [query, setQuery] = useState('')
  const [area, setArea] = useState('')
  const [notesChildId, setNotesChildId] = useState(null)
  const [documentsChildId, setDocumentsChildId] = useState(null)

  const documentsChild = children.find(
    child => child.id === documentsChildId
  )

  const hasAreas = children.some(child => child.development_area)
  const areaOf = child => (
    hasAreas ? child.development_area : child.specialist_type
  )

  const areas = [...new Set(children.map(areaOf).filter(Boolean))]

  const visible = children.filter(child =>
    `${child.first_name} ${child.last_name}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()) &&
    (!area || areaOf(child) === area)
  )

  useEffect(() => {
    const controller = new AbortController()

    async function loadChildren() {
      try {
        const response = await fetch('/api/specialists/me/children', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        })

        const data = await response.json().catch(() => null)

        if (!response.ok || !Array.isArray(data?.children)) {
          throw new Error(data?.error || 'Could not load linked children.')
        }

        if (!controller.signal.aborted) {
          setChildren(data.children)
        }
      } catch {
        if (!controller.signal.aborted) {
          setError('Could not load linked children. Please try again.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    loadChildren()
    return () => controller.abort()
  }, [token, attempt])

  function retry() {
    setError('')
    setLoading(true)
    setAttempt(previous => previous + 1)
  }

  if (view === 'tasks') {
    return (
      <main className="srs-task-shell">
        <TaskSidebar
          specialist
          user={user}
          active={taskPage}
          onLogout={onLogout}
          onNavigate={{
            'My Children': () => setView('children'),
            'Assigned Tasks': () => {
              setNewEntry(false)
              setSelectedChildId(null)
              setTaskNavigationVersion(value => value + 1)
            },
            'New Entry': () => {
              setNewEntry(true)
              setSelectedChildId(null)
              setTaskNavigationVersion(value => value + 1)
            },
          }}
        />

        <div className="srs-task-content">
          <AssignedTasks
            key={JSON.stringify([
              selectedChildId,
              newEntry,
              token,
              taskNavigationVersion,
            ])}
            children={children}
            token={token}
            user={user}
            initialChildId={selectedChildId}
            newEntry={newEntry}
            onPageChange={setTaskPage}
          />
        </div>
      </main>
    )
  }

  return (
    <main className="support-view">
      <aside>
        <img src={logo} alt="Lumi" />

        <div className="support-account">
          <strong>Specialist workspace</strong>
          <small>Specialist Dashboard</small>
        </div>

        <a
          href="#linked-children"
          onClick={() => setView('children')}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            aria-hidden="true"
          >
            <circle cx="9" cy="7" r="4" />
            <path d="M2 21v-2a7 7 0 0 1 14 0v2M16 4a4 4 0 0 1 0 7m1 2q5 1 5 8" />
          </svg>
          My Children
        </a>

        <button
          type="button"
          className="srs-specialist-nav"
          onClick={() => {
            setView('tasks')
            setNewEntry(false)
          }}
        >
          Assigned Tasks
        </button>

        <button
          type="button"
          className="srs-specialist-nav"
          disabled={!children.length}
          onClick={() => {
            setView('tasks')
            setNewEntry(true)
          }}
        >
          + New Entry
        </button>

        <footer>
          <h2>Welcome, {fullName}!</h2>
          <small>{user.email}</small>
          <button type="button" onClick={onLogout}>Logout</button>
        </footer>
      </aside>

      <div className="support-content">
        {view === 'documents' ? (
          <>
            <div className="profile-line">
              <p>
                {documentsChild
                  ? `${documentsChild.first_name} ${documentsChild.last_name}`
                  : 'Child documents'}
              </p>

              <button
                type="button"
                className="secondary-button"
                onClick={() => setView('children')}
              >
                Back to My Children
              </button>
            </div>

            {documentsChild ? (
              <DocumentsPage
                key={JSON.stringify([documentsChild.id, token])}
                childId={documentsChild.id}
                token={token}
                user={user}
              />
            ) : (
              <p role="alert">This child is no longer available.</p>
            )}
          </>
        ) : (
          <>
            <strong>SPECIALIST</strong>
            <h1>My Children</h1>
            <p>View the children you support, all in one place.</p>

            <div className="support-tools">
              <input
                type="search"
                aria-label="Search children by name"
                placeholder="Search children by name"
                value={query}
                onChange={event => setQuery(event.target.value)}
              />

              <select
                aria-label="Development area or specialist type"
                value={area}
                onChange={event => setArea(event.target.value)}
              >
                <option value="">
                  {hasAreas
                    ? 'All development areas'
                    : 'All specialist types'}
                </option>

                {areas.map(value => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </div>

            <section
              id="linked-children"
              className="profile-card"
              aria-label="Linked Children"
            >
              <div className="profile-line">
                <h2>My Children</h2>
                <span>
                  {visible.length} {visible.length === 1 ? 'child' : 'children'}
                </span>
              </div>

              {loading && (
                <p role="status">Loading linked children...</p>
              )}

              {error && (
                <div>
                  <p className="form-error" role="alert">{error}</p>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={retry}
                  >
                    Try Again
                  </button>
                </div>
              )}

              {!loading && !error && (
                children.length === 0 ? (
                  <p>No children linked to your account yet.</p>
                ) : (
                  <>
                    <div className="support-row support-head">
                      <span>Child</span>
                      <span>Age / Grade</span>
                      <span>
                        {hasAreas ? 'Development area' : 'Specialist type'}
                      </span>
                      <span>Last entry</span>
                    </div>

                    <ul className="support-list">
                      {visible.map(child => (
                        <li key={child.id}>
                          <div className="support-row">
                            <strong>
                              <span className="profile-avatar" aria-hidden="true">
                                {child.first_name[0]}{child.last_name[0]}
                              </span>
                              {child.first_name} {child.last_name}
                            </strong>

                            <span>
                              {profileAge(child)} · Grade {child.grade}
                            </span>

                            <span
                              data-label={
                                hasAreas
                                  ? 'Development area'
                                  : 'Specialist type'
                              }
                            >
                              {areaOf(child) || '—'}
                            </span>

                            <span>{child.last_entry_date || '—'}</span>
                          </div>

                          <div className="support-actions">
                            {hasAreas && <small>{child.specialist_type}</small>}

                            <details>
                              <summary>
                                Add an event for {child.first_name}
                              </summary>
                              <ChildSchedule childId={child.id} token={token} />
                            </details>

                            <button
                              type="button"
                              className="secondary-button"
                              aria-label={
                                `Open tasks for ${child.first_name} ${child.last_name}`
                              }
                              aria-pressed={child.id === selectedChildId}
                              onClick={() => {
                                setSelectedChildId(child.id)
                                setNewEntry(true)
                                setView('tasks')
                              }}
                            >
                              Open Tasks
                            </button>

                            <button
                              type="button"
                              className="secondary-button"
                              aria-label={
                                `Observations for ${child.first_name} ${child.last_name}`
                              }
                              aria-expanded={notesChildId === child.id}
                              onClick={() => {
                                setNotesChildId(current =>
                                  current === child.id ? null : child.id
                                )
                              }}
                            >
                              Observations
                            </button>

                            <button
                              type="button"
                              className="secondary-button"
                              aria-label={
                                `Documents for ${child.first_name} ${child.last_name}`
                              }
                              onClick={() => {
                                setDocumentsChildId(child.id)
                                setView('documents')
                              }}
                            >
                              Documents
                            </button>
                          </div>

                          {notesChildId === child.id && (
                            <Observations
                              childId={child.id}
                              childName={child.first_name}
                              token={token}
                              canCreate
                            />
                          )}
                        </li>
                      ))}
                    </ul>

                    <small>
                      Showing {visible.length} of {children.length} children
                    </small>
                  </>
                )
              )}
            </section>
          </>
        )}
      </div>
    </main>
  )
}

export default SpecialistDashboard