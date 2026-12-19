import { useCallback } from 'react'
import useRefreshingTasks from './useRefreshingTasks'

export default function useTaskData(childId, token, version = 0, enabled = true) {
  const load = useCallback(async signal => {
    const response = await fetch('/api/tasks?childId=' + encodeURIComponent(childId), {
      headers: { Authorization: 'Bearer ' + token }, signal, cache: 'no-store',
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Could not load tasks.')
    if (!Array.isArray(data.tasks)) throw new Error('Could not load tasks.')
    return data.tasks
  }, [childId, token])
  return useRefreshingTasks(load, enabled, version)
}
