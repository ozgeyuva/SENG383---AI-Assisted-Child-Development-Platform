import { useState } from 'react'
import ParentDashboard from './ParentDashboard'
import ChildForm from './ChildForm'
import ChildTasksPage from './ChildTasksPage'
import ChildSelectionProvider from './ChildSelectionProvider'
import './App.css'
import RegisterForm from './RegisterForm'
import LoginForm from './LoginForm'
import SpecialistDashboard from './SpecialistDashboard'
import ChildDashboard from './ChildDashboard'

function ParentScreen({ user, token, onLogout }) {
  const [showChildForm, setShowChildForm] = useState(false)
  const [page, setPage] = useState('dashboard')
  const [childrenVersion, setChildrenVersion] = useState(0)

  if (page === 'tasks') {
    return (
      <>
      <div className="session-actions"><button className="secondary-button" onClick={onLogout}>Logout</button></div>
      <ChildTasksPage
        token={token}
        onBack={() => setPage('dashboard')}
      />
      </>
    )
  }

  return (
      <ParentDashboard
        onLogout={onLogout}
        user={user}
        token={token}
        childrenVersion={childrenVersion}
        onAddChild={() => setShowChildForm(true)}
        onOpenTasks={() => {
          setShowChildForm(false)
          setPage('tasks')
        }}
      >
      {showChildForm && (
        <ChildForm
          token={token}
          onClose={() => setShowChildForm(false)}
          onCreated={() => {
            setChildrenVersion((previous) => previous + 1)
          }}
        />
      )}
      </ParentDashboard>
  )
}

function SessionApp({ user = null, token = null }) {
  const [session, setSession] = useState(() => 
    user && token ? { user, token } : null
  )
  const [authPage, setAuthPage] = useState('login')

  function handleLogout() {
    setSession(null)
    setAuthPage('login')
  }

  if (!session) {
    if (authPage === 'register') {
      return (
        <RegisterForm onLogin={() => setAuthPage('login')} />
      )
    }
    return (
      <LoginForm
        onLogin={setSession}
        onRegister={() => setAuthPage('register')}
      />
    )
  }

  const sessionKey = JSON.stringify([session.user.id, session.token])

  return (
    <>
    {session.user.role !== 'parent' && session.user.role !== 'child' && session.user.role !== 'specialist' && <div className="session-actions">
      <button
        type="button"
        className="secondary-button"
        onClick={handleLogout}
      >
        Logout
      </button>
    </div>}

    {session.user.role === 'parent' ? (
      <ChildSelectionProvider key={sessionKey}>
        <ParentScreen onLogout={handleLogout} user={session.user} token={session.token} />
      </ChildSelectionProvider>
    ) : session.user.role === 'specialist' ? (
      <SpecialistDashboard
        onLogout={handleLogout}
        key={sessionKey}
        user={session.user}
        token={session.token}
      />
    ) : session.user.role === 'child' ? (
      <ChildDashboard onLogout={handleLogout} user={session.user} token={session.token} />
    ) : (
      <main className="dashboard">
        <p role="alert">This account role is not supported.</p>
      </main>
    )}
  </>
  )
}

function App({ user = null, token = null }) {
  const accountKey = JSON.stringify([user?.id ?? null, token])

  return (
    <SessionApp
      key={accountKey}
      user={user}
      token={token}
    />
  )
}

export default App
