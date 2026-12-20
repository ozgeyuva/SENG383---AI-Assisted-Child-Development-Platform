import { useEffect, useState } from 'react'
import { statisticsWeek, statisticsDates, moveStatisticsWeek } from './statisticsWeek'

function validMetrics(value) {
  return Number.isSafeInteger(value?.totalTasks) && value.totalTasks >= 0 &&
    Number.isSafeInteger(value?.completedTasks) && value.completedTasks >= 0 && value.completedTasks <= value.totalTasks &&
    (value.totalTasks === 0 ? value.completionRate === null :
      Number.isInteger(value.completionRate) && value.completionRate >= 0 && value.completionRate <= 100)
}

function validCategories(statistics) {
  const categories = statistics?.categories
  return Array.isArray(categories) && categories.every(item => typeof item?.category === 'string' && item.category.trim() && validMetrics(item)) &&
    new Set(categories.map(item => item.category)).size === categories.length &&
    categories.reduce((total, item) => total + item.totalTasks, 0) === statistics.totalTasks &&
    categories.reduce((total, item) => total + item.completedTasks, 0) === statistics.completedTasks
}

function validStatuses(statistics) {
  const statuses = statistics?.statuses
  const names = ['Not Started', 'In Progress', 'Completed']
  return Array.isArray(statuses) && statuses.length === 3 && statuses.every(item => names.includes(item?.status) &&
    Number.isSafeInteger(item.count) && item.count >= 0 &&
    (statistics.totalTasks === 0 ? item.percentage === null : Number.isInteger(item.percentage) && item.percentage >= 0 && item.percentage <= 100)) &&
    new Set(statuses.map(item => item.status)).size === 3 &&
    statuses.reduce((sum, item) => sum + item.count, 0) === statistics.totalTasks &&
    statuses.find(item => item.status === 'Completed').count === statistics.completedTasks &&
    statuses.find(item => item.status === 'Completed').percentage === statistics.completionRate
}

function validDaily(statistics) {
  const days = statistics?.daily
  const dates = statisticsDates(statistics.weekStart)
  return Array.isArray(days) && days.length === 7 && days.every((day, index) => day?.date === dates[index] && validMetrics(day)) &&
    days.reduce((sum, day) => sum + day.totalTasks, 0) === statistics.totalTasks &&
    days.reduce((sum, day) => sum + day.completedTasks, 0) === statistics.completedTasks
}

function validTrend(statistics) {
  const trend = statistics?.trend
  return Array.isArray(trend) && trend.length === 5 && trend.every((item, index) => {
    const start = moveStatisticsWeek(statistics.weekStart, index - 4)
    if (!start) return item?.weekStart === null && item.weekEnd === null && item.totalTasks === null && item.completedTasks === null && item.completionRate === null
    return item?.weekStart === start && item.weekEnd === statisticsWeek(start).weekEnd && validMetrics(item)
  }) && trend[4].totalTasks === statistics.totalTasks && trend[4].completedTasks === statistics.completedTasks && trend[4].completionRate === statistics.completionRate
}

function validComparison(statistics) {
  const comparison = statistics?.comparison
  const start = moveStatisticsWeek(statistics.weekStart, -1)
  const statuses = comparison?.statuses
  if (!comparison || comparison.weekStart !== start || comparison.weekEnd !== (start ? statisticsWeek(start).weekEnd : null) ||
    !Array.isArray(statuses) || statuses.length !== 3 || new Set(statuses.map(item => item?.status)).size !== 3) return false
  if (!statuses.every(item => {
    const current = statistics.statuses.find(row => row.status === item?.status)
    return current && item.currentCount === current.count && (start ? Number.isSafeInteger(item.previousCount) && item.previousCount >= 0 &&
      Number.isSafeInteger(item.change) && item.change === item.currentCount - item.previousCount : item.previousCount === null && item.change === null)
  })) return false
  return !start || (statuses.reduce((sum, item) => sum + item.previousCount, 0) === statistics.trend[3].totalTasks &&
    statuses.find(item => item.status === 'Completed').previousCount === statistics.trend[3].completedTasks)
}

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
        if (!response.ok || statistics?.childId !== childId || statistics?.weekStart !== weekStart ||
          statistics?.weekEnd !== statisticsWeek(weekStart)?.weekEnd || !validMetrics(statistics) || !validCategories(statistics) || !validStatuses(statistics) || !validDaily(statistics) || !validTrend(statistics) || !validComparison(statistics)) throw new Error('Invalid statistics response')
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
