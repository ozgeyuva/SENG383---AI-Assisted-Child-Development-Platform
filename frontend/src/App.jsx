import { useState } from 'react'
import ParentDashboard from './ParentDashboard'
import ChildForm from './ChildForm'
import ChildSelectionProvider from './ChildSelectionProvider'
import RegisterForm from './RegisterForm'
import LoginForm from './LoginForm'
import SpecialistDashboard from './SpecialistDashboard'
import ChildDashboard from './ChildDashboard'
import './App.css'

function ParentScreen({ user, token, onLogout }) {
  const [showChildForm, setShowChildForm] = useState(false)
  const [childrenVersion, setChildrenVersion] = useState(0)

  return (
    <ParentDashboard
      onLogout={onLogout}
      user={user}
      token={token}
      childrenVersion={childrenVersion}
      onAddChild={() => setShowChildForm(true)}
    >
      {showChildForm && (
        <ChildForm
          token={token}
          onClose={() => setShowChildForm(false)}
          onCreated={() => {
            setChildrenVersion(previous => previous + 1)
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

  const sessionKey = JSON.stringify([
    session.user.id,
    session.token,
  ])

  const supportedRole = ['parent', 'specialist', 'child']
    .includes(session.user.role)

  return (
    <>
      {!supportedRole && (
        <div className="session-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={handleLogout}
          >
            Logout
          </button>
        </div>
      )}

      {session.user.role === 'parent' ? (
        <ChildSelectionProvider key={sessionKey}>
          <ParentScreen
            onLogout={handleLogout}
            user={session.user}
            token={session.token}
          />
        </ChildSelectionProvider>
      ) : session.user.role === 'specialist' ? (
        <SpecialistDashboard
          key={sessionKey}
          onLogout={handleLogout}
          user={session.user}
          token={session.token}
        />
      ) : session.user.role === 'child' ? (
        <ChildDashboard
          onLogout={handleLogout}
          user={session.user}
          token={session.token}
        />
      ) : (
        <main className="dashboard">
          <p role="alert">
            This account role is not supported.
          </p>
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