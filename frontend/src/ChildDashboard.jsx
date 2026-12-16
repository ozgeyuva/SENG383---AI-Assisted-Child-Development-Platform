import logo from './assets/lumi-logo.png'
import ChildSchedule from './ChildSchedule'

export default function ChildDashboard({ user, token, onLogout }) {
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ')
  return (
    <main className="program-child">
      <header>
        <img src={logo} alt="Lumi" />
        <span>My Dashboard</span>
        <button onClick={onLogout}>Logout</button>
      </header>
      <div>
        <h1>Welcome, {fullName}!</h1>
        {user.childId ? (
          <>
            <h2>My Calendar</h2>
            <p>Choose a day to see your activities.</p>
            <ChildSchedule key={user.childId} childId={user.childId} token={token} readOnly />
          </>
        ) : <p>No child profile linked to this account.</p>}
      </div>
    </main>
  )
}
