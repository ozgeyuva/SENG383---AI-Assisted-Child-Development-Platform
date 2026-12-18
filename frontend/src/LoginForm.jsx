import { useState } from 'react'
import AuthLayout from './AuthLayout'
import ChildCodeLogin from './ChildCodeLogin'

function LoginForm({ onLogin, onRegister }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [childLogin, setChildLogin] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()

    if (isSubmitting) return

    setError('')
    setIsSubmitting(true)

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      })

      const data = await response.json()

      if (!response.ok) {
        setError(
          response.status === 401
            ? 'Invalid email or password.'
            : 'Could not log in. Please try again.'
        )
        return
      }

      if (
        typeof data.token !== 'string' ||
        !data.token ||
        !data.user ||
        !Number.isSafeInteger(data.user.id) ||
        !['parent', 'specialist', 'child'].includes(data.user.role)
      ) {
        setError('Invalid server response. Please try again.')
        return
      }

      onLogin({
        user: data.user,
        token: data.token,
      })
    } catch {
      setError('Could not complete login. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (childLogin) return <ChildCodeLogin onLogin={onLogin} onBack={() => setChildLogin(false)} />

  return (
    <AuthLayout
      title="Log in"
      description="Follow your child’s routines and access reliable communication and AI-powered development suggestions between family, school, and experts."
    >
      <form onSubmit={handleSubmit} aria-busy={isSubmitting}>
        <fieldset disabled={isSubmitting} aria-label="Login details">
          <label>
            Email
            <input type="email" name="email" placeholder="example@email.com"
              value={email} onChange={event => setEmail(event.target.value)}
              autoComplete="username" required />
          </label>
          <label>
            Password
            <input type="password" name="password" value={password}
              onChange={event => setPassword(event.target.value)}
              autoComplete="current-password" required />
          </label>
          <button type="submit">
            {isSubmitting ? 'Logging in...' : 'Log in'}
          </button>
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </form>
      <p className="auth-switch">
        <button type="button" disabled={isSubmitting} onClick={() => setChildLogin(true)}>Child log in</button>
      </p>
      <p className="auth-switch">
        Don’t have an account?{' '}
        <button type="button" onClick={onRegister} disabled={isSubmitting}>Sign up now.</button>
      </p>
    </AuthLayout>
  )
}

export default LoginForm
