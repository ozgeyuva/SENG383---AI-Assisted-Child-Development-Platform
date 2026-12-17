import { useChildSelection } from './ChildSelectionContext'
import { useState } from 'react'
import ChildSelector from './ChildSelector'
import logo from './assets/lumi-logo.png'
import LinkedSpecialists from './LinkedSpecialists'
import ChildSchedule from './ChildSchedule'
import Observations from './Observations'

function MenuIcon({ path }) {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}

export default function ParentDashboard({ user, token, childrenVersion, onAddChild, onOpenTasks, onLogout, children }) {
  const { selectedChild } = useChildSelection()
  const [section, setSection] = useState('program')
  const showAccess = section === 'access' && selectedChild && token
  const showInputs = section === 'inputs' && selectedChild && token
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ')
  return (
    <main className="program-shell">
      <aside className="program-side">
        <img src={logo} alt="Lumi" />
        <ChildSelector key={childrenVersion} token={token} />
        <nav aria-label="Parent actions">
          <a href="#program" onClick={() => setSection('program')}>
            <MenuIcon path="M3 10l9-7 9 7v11H3ZM9 21v-7h6v7" />
            Dashboard
          </a>
          <a href="#schedule" onClick={() => setSection('program')} className={!showAccess && !showInputs && selectedChild ? 'active' : ''}>
            <MenuIcon path="M3 5h18v16H3zM7 3v4m10-4v4M3 10h18" />
            Programs
          </a>
          <button aria-label="Open Child’s Tasks" onClick={onOpenTasks} disabled={!selectedChild}>
            <MenuIcon path="M3 3h18v18H3zM7 12l3 3 7-7" />
            Tasks
          </button>
          {selectedChild && <a href="#expert-inputs" className={showInputs ? 'active' : ''} onClick={event => { event.preventDefault(); setSection('inputs'); window.scrollTo(0, 0) }}>
            <MenuIcon path="M4 4h16v12H8l-4 4ZM8 9h8M8 12h5" />
            Expert Inputs
          </a>}
          {selectedChild && <a href="#specialists" className={showAccess ? "active" : ""} onClick={event => { event.preventDefault(); setSection('access'); window.scrollTo(0, 0) }}>
            <MenuIcon path="M9 14l6-6m-4 0 3-3a4 4 0 0 1 6 6l-3 3m-4 2-3 3a4 4 0 0 1-6-6l3-3" />
            Access Permission
          </a>}
          <button onClick={() => { setSection('program'); onAddChild() }}>
            <MenuIcon path="M12 4v16M4 12h16" />
            Add My Children
          </button>
        </nav>
        <div className="program-account">
          <b>{name}</b>
          <span>{user.email}</span>
          <button onClick={onLogout}>Logout</button>
        </div>
      </aside>
      <div id="program">
        <div hidden={!!(showAccess || showInputs)}>
        <header className="program-heading">
          <small>Parent Dashboard</small>
          <h1>{selectedChild ? selectedChild.first_name + '’s Program' : 'Welcome, ' + name + '!'}</h1>
          <p>{selectedChild ? 'View weekly activities and upcoming events in one place.' : 'Choose a child or add a profile to see their schedule.'}</p>
        </header>
        {children}
        <div id="schedule">
          {selectedChild && token ? (
            <ChildSchedule key={selectedChild.id} childId={selectedChild.id} token={token} />
          ) : (
            <section className="program-surface">
              <h2>My Children</h2>
              <p>Select a child to view programs, open tasks and manage specialist access.</p>
              <button className="secondary-button" onClick={onAddChild}>Create a profile</button>
            </section>
          )}
        </div>
        </div>
        {showInputs && (
          <section id="expert-inputs">
            <Observations key={selectedChild.id} childId={selectedChild.id} childName={selectedChild.first_name} token={token} />
          </section>
        )}
        {showAccess && (
          <section id="specialists">
            <LinkedSpecialists childName={selectedChild.first_name} key={selectedChild.id} childId={selectedChild.id} token={token} />
          </section>
        )}
      </div>
    </main>
  )
}