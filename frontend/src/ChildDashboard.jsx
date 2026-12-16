import logo from './assets/lumi-logo.png';
import WeeklyCalendar from './WeeklyCalendar'
import UpcomingEvents from './UpcomingEvents'

function ChildDashboard({ user, token }) {
    const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ')

    return (
        <main className="dashboard">
            <header className="dashboard-header">
                <img className="brand-logo" src={logo} alt="Lumi" />
                <span className="account-label">My Dashboard</span>
            </header>

            <section className="welcome-card">
                <p className="eyebrow">A little support, every day</p>
                <h1>Welcome, {fullName}!</h1>
                <p className="intro">
                    Welcome to your Lumi account.
                </p>
            </section>
            {user.childId ? (
                <section className="welcome-card">
                    <h2>My Calendar</h2>

                    <UpcomingEvents
                        childId={user.childId}
                        token={token}
                    />

                    <WeeklyCalendar
                        childId={user.childId}
                        token={token}
                        refresh={0}
                    />
                </section>
            ) : (
                <p>No child profile linked to this account.</p>
            )}
        </main>
    )
}

export default ChildDashboard