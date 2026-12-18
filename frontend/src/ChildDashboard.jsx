import logo from './assets/lumi-logo.png'
import ChildSchedule from './ChildSchedule'
import { useState } from 'react'
import ChildMyTasks from './ChildMyTasks'
import TaskIcon from './TaskIcon'

export default function ChildDashboard({ user, token, onLogout }) {
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ')
  const [view, setView] = useState('program')
  return (
    <main className={'program-child' + (view === 'tasks' ? ' child-tasks-screen' : '')}>
      <header>
        <img src={logo} alt="Lumi" />
        {view === 'program' && <span>My Dashboard</span>}
        <nav className="child-task-navigation" aria-label="Child navigation">
          <button disabled={!user.childId} aria-pressed={view === 'tasks'} onClick={() => setView('tasks')}><TaskIcon name="check" size={18} />My Tasks</button>
          <button aria-pressed={view === 'program'} onClick={() => setView('program')}><TaskIcon name="calendar" size={18} />My Program</button>
        </nav>
        <div className="child-task-account"><span>{user.first_name?.[0]}{user.last_name?.[0]}</span><button onClick={onLogout}>Logout</button></div>
      </header>
      {view === 'tasks' && user.childId ? <ChildMyTasks key={JSON.stringify([user.id, token])} user={user} token={token} /> : <div>
        <h1>Welcome, {fullName}!</h1>
        {user.childId ? (
          <>
            <h2>My Calendar</h2>
            <p>Choose a day to see your activities.</p>
            <ChildSchedule key={user.childId} childId={user.childId} token={token} readOnly />
          </>
        ) : <p>No child profile linked to this account.</p>}
      </div>}
    </main>
  )
}
