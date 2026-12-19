import { useEffect, useId, useState } from 'react'
import { profileAge } from './profileAge'
import logo from './assets/lumi-logo.png'
import ChildSchedule from './ChildSchedule'
import AssignedTasks from './AssignedTasks'
import TaskIcon from './TaskIcon'
import Observations from './Observations'
import DocumentsPage from './DocumentsPage'
import AiSummary from './AiSummary'
import StatisticsPage from './StatisticsPage'
import './Profiles.css'
import './Tasks.css'
import './SpecialistLayout.css'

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
  const [calendarChildId, setCalendarChildId] = useState(null)
  const [summaryChildId, setSummaryChildId] = useState(null)
  const [statisticsChildId, setStatisticsChildId] = useState(null)
  const statisticsChild = children.find(child => child.id === statisticsChildId) || children[0] || null
  const summaryPickerId = useId()
  const summaryChild = children.find(child => child.id === summaryChildId) || null
  const calendarPickerId = useId()
  const calendarChild = children.find(child => child.id === calendarChildId)
    || children[0]
    || null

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

  return (
    <main className={'support-view srs-task-shell specialist-shell' + (view === 'statistics' ? ' statistics-layout' : '')}>
      <aside>
        <img src={logo} alt="Lumi" />

        <div className="support-account">
          <strong>Specialist workspace</strong>
          <small>Specialist Dashboard</small>
        </div>

        <nav aria-label="Specialist navigation">
          <a
            href="#linked-children"
            className={['children', 'documents', 'summary'].includes(view) ? 'active' : ''}
            aria-current={['children', 'documents', 'summary'].includes(view) ? 'page' : undefined}
            onClick={event => {
              event.preventDefault()
              setView('children')
            }}
          >
            <TaskIcon name="people" />
            My Children
          </a>

          <button
            type="button"
            className={view === 'calendar' ? 'active' : ''}
            aria-current={view === 'calendar' ? 'page' : undefined}
            disabled={loading || !!error}
            onClick={() => setView('calendar')}
          >
            <TaskIcon name="calendar" />
            My Calendar
          </button>

          <button
            type="button"
            className={view === 'tasks' && taskPage !== 'New Entry' ? 'active' : ''}
            aria-current={view === 'tasks' && taskPage !== 'New Entry' ? 'page' : undefined}
            onClick={() => {
              setNewEntry(false)
              setSelectedChildId(null)
              setTaskPage('Assigned Tasks')
              setTaskNavigationVersion(value => value + 1)
              setView('tasks')
            }}
          >
            <TaskIcon name="tasks" />
            Assigned Tasks
          </button>

          <button
            type="button"
            disabled={!children.length}
            className={view === 'tasks' && taskPage === 'New Entry' ? 'active' : ''}
            aria-current={view === 'tasks' && taskPage === 'New Entry' ? 'page' : undefined}
            onClick={() => {
              setNewEntry(true)
              setSelectedChildId(null)
              setTaskPage('New Entry')
              setTaskNavigationVersion(value => value + 1)
              setView('tasks')
            }}
          >
            <TaskIcon name="plus" />
            New Entry
          </button>
          <button type="button" disabled={loading || !!error || !children.length}
            className={view === 'statistics' ? 'active' : ''} aria-current={view === 'statistics' ? 'page' : undefined}
            onClick={() => setView('statistics')}><TaskIcon name="chart" />Statistics</button>
        </nav>

        <footer>
          <h2>Welcome, {fullName}!</h2>
          <small>{user.email}</small>
          <button type="button" onClick={onLogout}>Logout</button>
        </footer>
      </aside>

      <div className="support-content">
        {view === 'statistics' ? (
          <StatisticsPage child={statisticsChild} token={token} childPicker={
            <label className="statistics-child-picker">Child for statistics
              <select aria-label="Child for statistics" value={statisticsChild?.id ?? ''} onChange={event => setStatisticsChildId(Number(event.target.value))}>
                {!children.length && <option value="">No linked children</option>}
                {children.map(child => <option key={child.id} value={child.id}>{child.first_name} {child.last_name}</option>)}
              </select>
            </label>
          } />
        ) : view === 'tasks' ? (
          <div className="specialist-task-content">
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
        ) : view === 'summary' ? (
          <section className="specialist-summary-view" aria-labelledby="specialist-summary-title">
            <header>
              <strong>SPECIALIST</strong>
              <h1 id="specialist-summary-title">Weekly AI Summary</h1>
              <p>Summarize the records you can access for a linked child.</p>
            </header>
            <div className="specialist-summary-picker">
              <label htmlFor={summaryPickerId}>Child for AI summary</label>
              <select
                id={summaryPickerId}
                value={summaryChild ? String(summaryChild.id) : ''}
                onChange={event => setSummaryChildId(Number(event.target.value))}
              >
                <option value="" disabled>Select a child</option>
                {children.map(child => (
                  <option key={child.id} value={String(child.id)}>
                    {child.first_name} {child.last_name}
                  </option>
                ))}
              </select>
            </div>
            {summaryChild ? (
              <AiSummary child={summaryChild} token={token} />
            ) : (
              <p role="alert">This child is no longer available.</p>
            )}
            <button type="button" className="secondary-button" onClick={() => setView('children')}>
              Back to My Children
            </button>
          </section>
        ) : view === 'calendar' ? (
          <section className="specialist-calendar" aria-labelledby="specialist-calendar-title">
            <header className="specialist-calendar-heading">
              <strong>SPECIALIST</strong>
              <h1 id="specialist-calendar-title">My Calendar</h1>
              <p>View and manage activities for the children linked to your account.</p>
            </header>

            {calendarChild ? (
              <>
                <div className="specialist-calendar-picker">
                  <label htmlFor={calendarPickerId}>Select a child for calendar</label>
                  <select
                    id={calendarPickerId}
                    value={String(calendarChild.id)}
                    onChange={event => setCalendarChildId(Number(event.target.value))}
                  >
                    {children.map(child => (
                      <option key={child.id} value={String(child.id)}>
                        {child.first_name} {child.last_name}
                      </option>
                    ))}
                  </select>
                </div>

                <ChildSchedule
                  key={JSON.stringify([calendarChild.id, token])}
                  childId={calendarChild.id}
                  token={token}
                />
              </>
            ) : (
              <p>No children linked to your account yet.</p>
            )}
          </section>
        ) : view === 'documents' ? (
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

                            <button
                              type="button"
                              className="secondary-button"
                              aria-label={`AI summary for ${child.first_name} ${child.last_name}`}
                              onClick={() => {
                                setSummaryChildId(child.id)
                                setView('summary')
                              }}
                            >
                              AI Summary
                            </button>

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
                                setTaskPage('New Entry')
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
