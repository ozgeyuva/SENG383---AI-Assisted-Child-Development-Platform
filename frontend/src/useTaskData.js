import { useEffect, useState } from 'react'

export default function useTaskData(
  childId,
  token,
  version = 0,
  enabled = true,
) {
  const [result, setResult] = useState({ tasks: [], loading: true, error: '' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(
          `/api/tasks?childId=${encodeURIComponent(childId)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          },
        )
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not load tasks.')
        if (!Array.isArray(data.tasks)) throw new Error('Could not load tasks.')
        if (!controller.signal.aborted)
          setResult({ tasks: data.tasks, loading: false, error: '' })
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({
            tasks: [],
            loading: false,
            error: error.message || 'Could not load tasks.',
          })
      }
    }
    load()
    return () => controller.abort()
  }, [childId, token, version, attempt, enabled])
  function retry() {
    setResult({ tasks: [], loading: true, error: '' })
    setAttempt((previous) => previous + 1)
  }
  return { ...result, retry }
}
