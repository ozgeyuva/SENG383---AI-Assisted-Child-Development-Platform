import { useState } from 'react'
import AuthLayout from './AuthLayout'

export default function ChildCodeLogin({ onLogin, onBack }) {
  const [code, setCode] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError('')
    try {
      const response = await fetch('/api/auth/child-login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim().toUpperCase() }),
      })
      const data = await response.json().catch(() => {
        throw new Error('Unexpected service response')
      })
      if (!response.ok) {
        setError(response.status === 429
          ? 'Too many attempts. Please wait ' + Math.ceil((data.retryAfter || 600) / 60) + ' minutes before trying again.'
          : response.status === 401
            ? 'This code is incorrect, expired or already used. Ask your parent for a new code.'
            : 'Could not log in. Please try again.')
        return
      }
      if (typeof data.token !== 'string' || !data.token || data.user?.role !== 'child' ||
          !Number.isSafeInteger(data.user.id) || !Number.isSafeInteger(data.user.childId) || data.user.childId < 1) {
        throw new Error('Invalid session')
      }
      onLogin({ token: data.token, user: data.user })
    } catch {
      setError('Could not complete login. Please try again.')
    } finally { setPending(false) }
  }
  return (
    <AuthLayout title="Child log in" description="Enter the one-time code your parent gives you to see your own schedule and tasks.">
      <form onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending} aria-label="Child login details">
          <label>Login code
            <input name="code" value={code} onChange={event => setCode(event.target.value)}
              autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false}
              placeholder="8-character code" minLength={8} maxLength={8} required />
          </label>
          <button type="submit">{pending ? 'Logging in...' : 'Log in with code'}</button>
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </form>
      <p className="auth-switch"><button type="button" disabled={pending} onClick={onBack}>Back to parent / specialist login</button></p>
    </AuthLayout>
  )
}

