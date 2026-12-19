import { useEffect, useState } from 'react'

export default function useRefreshingTasks(load, enabled = true, revision = 0) {
  const [result, setResult] = useState({ loader: null, tasks: [], loading: true, error: '' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let controller
    let timeout
    let active = true
    let inFlight = false
    async function refresh() {
      if (inFlight) return
      inFlight = true
      const request = new AbortController()
      controller = request
      timeout = window.setTimeout(() => request.abort(), 20000)
      try {
        const tasks = await load(request.signal)
        if (active) setResult({ loader: load, tasks, loading: false, error: '' })
      } catch (error) {
        // Clear old records on failure, including revoked access.
        if (active) setResult({ loader: load, tasks: [], loading: false, error: error.name === 'AbortError' ? 'Could not load tasks.' : error.message || 'Could not load tasks.' })
      } finally {
        window.clearTimeout(timeout)
        request.abort()
        inFlight = false
      }
    }
    function refreshVisible() {
      if (document.visibilityState !== 'hidden') void refresh()
    }
    void refresh()
    window.addEventListener('focus', refreshVisible)
    document.addEventListener('visibilitychange', refreshVisible)
    const timer = window.setInterval(refreshVisible, 15000)
    return () => {
      active = false
      controller?.abort()
      window.clearTimeout(timeout)
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshVisible)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [load, enabled, attempt, revision])
  function retry() {
    setResult({ loader: load, tasks: [], loading: true, error: '' })
    setAttempt(previous => previous + 1)
  }
  const current = result.loader === load ? result : { tasks: [], loading: true, error: '' }
  return { tasks: current.tasks, loading: current.loading, error: current.error, retry }
}
