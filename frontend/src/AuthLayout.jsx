import logo from './assets/lumi-logo.png'
import './AuthLayout.css'

const features = [
  ['Shared programs and tasks', 'Easily track school, therapy, and home activities, all in one place.',
    'M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18'],
  ['Collaboration between parties', 'Share observations, reports, and notes to create a stronger support network.',
    'M4 2h10l6 6v14H4ZM14 2v6h6M8 8h2m-2 5h8m-8 4h8'],
  ['AI-powered guidance', 'Analyze previous records to provide personalized suggestions and insights.',
    'M12 2l3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z'],
]

export default function AuthLayout({ title, description, children }) {
  return (
    <main className="auth-page">
      <aside className="auth-story">
        <div>
          <img src={logo} alt="Lumi" />
          <div className="auth-pitch">
            <p>Your child’s<br />progress,<br />all in one place.</p>
            Bring family, school, and experts together in a safe environment to share your child’s development.
            Get personalized suggestions with AI and easily track their progress.
          </div>
          <ul>
            {features.map(([name, text, path]) => (
              <li key={name}>
                <span>
                  <svg viewBox="0 0 24 24" width="32" height="32" fill="none"
                    stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"
                    strokeLinecap="round" aria-hidden="true">
                    <path d={path} />
                  </svg>
                </span>
                <div><strong>{name}</strong>{text}</div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
      <section className="auth-panel">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
          {children}
        </div>
      </section>
    </main>
  )
}
