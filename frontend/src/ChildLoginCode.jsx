import { useEffect, useState } from 'react'

export default function ChildLoginCode({ childId, token }) {
  const [result, setResult] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [remaining, setRemaining] = useState(0)
  useEffect(() => {
    if (!result) return
    const tick = () => setRemaining(Math.max(0, Math.ceil((Date.parse(result.expiresAt) - Date.now()) / 1000)))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [result])
  async function generate() {
    if (pending) return
    setPending(true)
    setResult(null)
    setError('')
    try {
      const response = await fetch('/api/children/' + childId + '/login-code', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token },
      })
      const data = await response.json().catch(() => {
        throw new Error('Child login service is unavailable. Please try again later.')
      })
      if (!response.ok) throw new Error(data.error || 'Could not generate a code.')
      if (typeof data.code !== 'string' || !Number.isFinite(Date.parse(data.expiresAt))) {
        throw new Error('Could not generate a code.')
      }
      setRemaining(Math.max(0, Math.ceil((Date.parse(data.expiresAt) - Date.now()) / 1000)))
      setResult(data)
    } catch (error) { setError(error.message || 'Could not generate a code.') }
    finally { setPending(false) }
  }
  return (
    <div className="child-login-code">
      <p>Generate a one-time code for your child to log in. A new code replaces the previous unused code.</p>
      <button type="button" disabled={pending} onClick={generate}>
        {pending ? 'Generating...' : result ? 'Generate new login code' : 'Generate child login code'}
      </button>
      {error && <p role="alert">{error}</p>}
      {result && (remaining > 0 ? (
        <div className="child-code-result">
          <span>Child login code</span>
          <output aria-label="Child login code">{result.code}</output>
          <small>Expires in {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}. Can be used only once.</small>
          <p>Give this code to your child and choose “Child log in” on the login screen.</p>
        </div>
      ) : <p role="status">This code has expired. Generate a new code.</p>)}
    </div>
  )
}

