import { useEffect, useState } from 'react'
import { statisticsWeek } from './statisticsWeek'

export default function useWeeklyStatistics(childId, weekStart, token) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const key = JSON.stringify([childId, weekStart, token, attempt])
  useEffect(() => {
    if (!childId || !token) return
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 20000)
    let active = true
    async function load() {
      try {
        const response = await fetch('/api/statistics/weekly?childId=' + encodeURIComponent(childId) + '&weekStart=' + encodeURIComponent(weekStart), {
          headers: { Authorization: 'Bearer ' + token }, signal: controller.signal, cache: 'no-store',
        })
        const data = await response.json()
        const statistics = data.statistics
        const validMetrics = Number.isSafeInteger(statistics?.totalTasks) && statistics.totalTasks >= 0 &&
          Number.isSafeInteger(statistics?.completedTasks) && statistics.completedTasks >= 0 && statistics.completedTasks <= statistics.totalTasks &&
          (statistics.totalTasks === 0 ? statistics.completionRate === null :
            Number.isInteger(statistics.completionRate) && statistics.completionRate >= 0 && statistics.completionRate <= 100)
        if (!response.ok || statistics?.childId !== childId || statistics?.weekStart !== weekStart ||
          statistics?.weekEnd !== statisticsWeek(weekStart)?.weekEnd || !validMetrics) throw new Error('Invalid statistics response')
        if (active && !controller.signal.aborted) setResult({ key, statistics, error: '' })
      } catch {
        if (active) setResult({ key, statistics: null, error: 'Could not load statistics. Please try again.' })
      } finally {
        window.clearTimeout(timeout)
      }
    }
    void load()
    return () => { active = false; controller.abort(); window.clearTimeout(timeout) }
  }, [childId, weekStart, token, key])
  const current = result?.key === key ? result : null
  return {
    statistics: current?.statistics ?? null,
    loading: !!childId && !!token && !current,
    error: current?.error ?? '',
    retry: () => setAttempt(value => value + 1),
  }
}
