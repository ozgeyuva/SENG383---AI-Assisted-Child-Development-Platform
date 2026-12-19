import logo from './assets/lumi-logo.png'
import TaskIcon from './TaskIcon'
import { profileAge } from './profileAge'

export default function TaskSidebar({
  user,
  child,
  childPicker,
  specialist = false,
  active = 'Tasks',
  onNavigate,
  onLogout,
}) {
  const links = specialist
    ? [
        ['My Children', 'people'],
        ['My Calendar', 'calendar'],
        ['Assigned Tasks', 'tasks'],
        ['New Entry', 'plus'],
      ]
    : [
        ['Dashboard', 'home'],
        ['Programs', 'calendar'],
        ['Tasks', 'tasks'],
        ['Expert Inputs', 'file'],
        ['Documents', 'chart'],
        ['Statistics', 'chart'],
        ['Resources', 'book'],
      ]
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ')
  return (
    <aside className="srs-sidebar">
      <img className="srs-logo" src={logo} alt="Lumi" />
      {specialist ? (
        <div className="srs-workspace">
          <b>Specialist workspace</b>
          <small>{user?.specialist_type || 'Specialist Dashboard'}</small>
        </div>
      ) : (
        childPicker ||
        (child && (
          <div className="srs-child">
            <span className="srs-avatar">{child.first_name?.[0]}</span>
            <div>
              <b>
                {child.first_name} {child.last_name}
              </b>
              <small>
                {profileAge(child) != null && `Age ${profileAge(child)} · `}
                Grade {child.grade}
              </small>
            </div>
            <span>⌄</span>
          </div>
        ))
      )}
      <nav
        aria-label={specialist ? 'Specialist navigation' : 'Parent navigation'}
      >
        {links.map(([label, icon]) => (
          <button
            key={label}
            type="button"
            className={active === label ? 'active' : ''}
            disabled={!onNavigate?.[label]}
            aria-current={active === label ? 'page' : undefined}
            onClick={onNavigate?.[label]}
          >
            <TaskIcon name={icon} />
            {label}
          </button>
        ))}
      </nav>
      {specialist ? (
        <div className="srs-side-support">Help &amp; support</div>
      ) : (
        <div className="srs-side-support">
          <button disabled>
            <TaskIcon name="star" />
            AI Assistant
          </button>
          <button disabled>
            <TaskIcon name="message" />
            Messages
          </button>
        </div>
      )}
      <footer>
        <span className="srs-avatar">
          {name[0] || (specialist ? 'S' : 'P')}
        </span>
        <div>
          <b>{name || 'Parent'}</b>
          <small>{specialist ? 'Specialist' : 'Parent Account'}</small>
        </div>
        {onLogout && (
          <button type="button" onClick={onLogout}>
            Log out
          </button>
        )}
      </footer>
    </aside>
  )
}
