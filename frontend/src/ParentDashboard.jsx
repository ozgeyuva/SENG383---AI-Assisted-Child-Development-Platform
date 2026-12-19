import { useState } from 'react'
import { useChildSelection } from './ChildSelectionContext'
import ChildSelector from './ChildSelector'
import logo from './assets/lumi-logo.png'
import LinkedSpecialists from './LinkedSpecialists'
import ChildSchedule from './ChildSchedule'
import DocumentsPage from './DocumentsPage'
import ChildTasksPage from './ChildTasksPage'
import Observations from './Observations'
import AiSummary from './AiSummary'
import StatisticsPage from './StatisticsPage'
import './ParentLayout.css'

function MenuIcon({ path }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  )
}

export default function ParentDashboard({
  user,
  token,
  childrenVersion,
  onAddChild,
  onLogout,
  children,
}) {
  const { selectedChild } = useChildSelection()
  const [view, setView] = useState('program')

  const showAccess = view === 'access' && selectedChild && token
  const showDocuments = view === 'documents' && selectedChild && token
  const showTasks = view === 'tasks'
  const showStatistics = view === 'statistics'
  const showInputs = view === 'inputs' && selectedChild && token
  const showProgram = !showAccess && !showDocuments && !showTasks && !showInputs && !showStatistics

  const name = [user.first_name, user.last_name]
    .filter(Boolean)
    .join(' ')

  function navigate(nextView) {
    setView(nextView)
    window.scrollTo(0, 0)
  }

  return (
    <main className={'program-shell parent-shell' + (showStatistics ? ' statistics-layout' : '')}>
      <aside className="program-side">
        <img src={logo} alt="Lumi" />

        <ChildSelector
          key={childrenVersion}
          token={token}
        />

        <nav aria-label="Parent actions">
          <a href="#program" onClick={() => navigate('program')}>
            <MenuIcon path="M3 10l9-7 9 7v11H3ZM9 21v-7h6v7" />
            Dashboard
          </a>

          <a
            href="#schedule"
            onClick={() => navigate('program')}
            className={showProgram && selectedChild ? 'active' : ''}
          >
            <MenuIcon path="M3 5h18v16H3zM7 3v4m10-4v4M3 10h18" />
            Programs
          </a>

          <button
            type="button"
            aria-label="Open Child’s Tasks"
            aria-current={showTasks ? 'page' : undefined}
            className={showTasks ? 'active' : ''}
            onClick={() => navigate('tasks')}
            disabled={!selectedChild}
          >
            <MenuIcon path="M3 3h18v18H3zM7 12l3 3 7-7" />
            Tasks
          </button>

          <button
            type="button"
            aria-current={showDocuments ? 'page' : undefined}
            className={showDocuments ? 'active' : ''}
            onClick={() => navigate('documents')}
            disabled={!selectedChild}
          >
            <MenuIcon path="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6" />
            Documents
          </button>

          <button type="button" aria-current={showStatistics ? 'page' : undefined}
            className={showStatistics ? 'active' : ''} onClick={() => navigate('statistics')} disabled={!selectedChild}>
            <MenuIcon path="M4 20V9h4v11m2 0V4h4v16m2 0V7h4v13" />Statistics
          </button>

          {selectedChild && (
            <a
              href="#expert-inputs"
              className={showInputs ? 'active' : ''}
              aria-current={showInputs ? 'page' : undefined}
              onClick={event => {
                event.preventDefault()
                navigate('inputs')
              }}
            >
              <MenuIcon path="M4 4h16v12H8l-4 4ZM8 9h8M8 12h5" />
              Expert Inputs
            </a>
          )}

          {selectedChild && (
            <a
              href="#specialists"
              className={showAccess ? 'active' : ''}
              aria-current={showAccess ? 'page' : undefined}
              onClick={event => {
                event.preventDefault()
                navigate('access')
              }}
            >
              <MenuIcon path="M9 14l6-6m-4 0 3-3a4 4 0 0 1 6 6l-3 3m-4 2-3 3a4 4 0 0 1-6-6l3-3" />
              Access Permission
            </a>
          )}

          <button
            type="button"
            onClick={() => {
              navigate('program')
              onAddChild()
            }}
          >
            <MenuIcon path="M12 4v16M4 12h16" />
            Add My Children
          </button>
        </nav>

        <div className="program-account">
          <b>{name}</b>
          <span>{user.email}</span>
          <button type="button" onClick={onLogout}>
            Logout
          </button>
        </div>
      </aside>

      <div id="program">
        {showStatistics && <StatisticsPage child={selectedChild} token={token} />}
        {showTasks && (
          <ChildTasksPage
            token={token}
            onBack={() => navigate('program')}
          />
        )}

        {showDocuments && (
          <DocumentsPage
            key={JSON.stringify([selectedChild.id, token])}
            childId={selectedChild.id}
            token={token}
            user={user}
          />
        )}

        {showInputs && (
          <section id="expert-inputs" className="ai-summary-layout">
            <div>
              <Observations
                key={JSON.stringify([selectedChild.id, token])}
                childId={selectedChild.id}
                childName={selectedChild.first_name}
                token={token}
              />
            </div>
            <AiSummary child={selectedChild} token={token} />
          </section>
        )}

        {showProgram && (
  <div>
          <header className="program-heading">
            <small>Parent Dashboard</small>
            <h1>
              {selectedChild
                ? `${selectedChild.first_name}’s Program`
                : `Welcome, ${name}!`}
            </h1>
            <p>
              {selectedChild
                ? 'View weekly activities and upcoming events in one place.'
                : 'Choose a child or add a profile to see their schedule.'}
            </p>
          </header>

          {children}

          <div id="schedule">
            {selectedChild && token ? (
              <ChildSchedule
                key={JSON.stringify([selectedChild.id, token])}
                childId={selectedChild.id}
                token={token}
              />
            ) : (
              <section className="program-surface">
                <h2>My Children</h2>
                <p>
                  Select a child to view programs, open tasks
                  and manage specialist access.
                </p>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={onAddChild}
                >
                  Create a profile
                </button>
              </section>
            )}
          </div>
        </div>
        )}
        {showAccess && (
          <section id="specialists">
            <LinkedSpecialists
              key={JSON.stringify([selectedChild.id, token])}
              childName={selectedChild.first_name}
              childId={selectedChild.id}
              token={token}
            />
          </section>
        )}
      </div>
    </main>
  )
}
