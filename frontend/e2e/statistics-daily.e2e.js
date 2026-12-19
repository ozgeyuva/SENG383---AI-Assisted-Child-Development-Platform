import { test, expect } from '@playwright/test'
import { account, childProfile, linkSpecialist, childSession, assignTask, completeTask, openStatistics, weekly } from './helpers/statistics-fixtures.js'

test.setTimeout(60000)
for (const role of ['parent', 'specialist']) {
  test(role + ' sees daily due-task rates with gaps, zero percent and a rounded partial day', async ({ page, request }, testInfo) => {
    const parent = await account(request, 'parent')
    const viewer = role === 'parent' ? parent : await account(request, 'specialist')
    const child = await childProfile(request, parent)
    if (role === 'specialist') await linkSpecialist(request, parent, child, viewer)
    const session = await childSession(request, parent, child)
    for (const [date, total, completed] of [
      ['2026-12-14', 2, 1], ['2026-12-15', 1, 1], ['2026-12-17', 1, 0],
      ['2026-12-18', 8, 1], ['2026-12-20', 1, 1],
    ]) {
      for (let index = 0; index < total; index++) {
        const task = await assignTask(request, parent, child, 'Daily fixture ' + date + '-' + index, date)
        if (index < completed) await completeTask(request, session, task)
      }
    }
    await page.setViewportSize({ width: 978, height: 1304 })
    await openStatistics(page, viewer, child, '2026-12-16')
    const chart = page.getByRole('img', { name: 'Daily task completion chart', exact: true })
    await expect(chart).toBeVisible()
    await expect(chart.getByText('Mon 14', { exact: true })).toBeVisible()
    await expect(chart.getByText('Sun 20', { exact: true })).toBeVisible()
    await expect(chart.getByText('13%', { exact: true })).toBeVisible()
    await expect(chart.locator('.statistics-daily-point')).toHaveCount(5)
    await expect(chart.locator('.statistics-daily-line')).toHaveCount(2)
    await expect(chart.locator('.statistics-daily-area')).toHaveCount(2)
    await expect(chart.getByText('N/A', { exact: true })).toHaveCount(2)
    await expect(page.getByRole('list', { name: 'Daily completion details' })).toContainText('Thursday, Dec 17, 2026: 0 / 1 tasks completed (0%)')
    const data = await weekly(request, viewer, child)
    expect(data).toMatchObject({ totalTasks: 13, completedTasks: 4, completionRate: 31 })
    expect(data.daily).toEqual([
      { date: '2026-12-14', totalTasks: 2, completedTasks: 1, completionRate: 50 },
      { date: '2026-12-15', totalTasks: 1, completedTasks: 1, completionRate: 100 },
      { date: '2026-12-16', totalTasks: 0, completedTasks: 0, completionRate: null },
      { date: '2026-12-17', totalTasks: 1, completedTasks: 0, completionRate: 0 },
      { date: '2026-12-18', totalTasks: 8, completedTasks: 1, completionRate: 13 },
      { date: '2026-12-19', totalTasks: 0, completedTasks: 0, completionRate: null },
      { date: '2026-12-20', totalTasks: 1, completedTasks: 1, completionRate: 100 },
    ])
    await page.mouse.move(0, 0)
    await page.screenshot({ path: testInfo.outputPath('daily-completion-desktop.png'), fullPage: true })
    await page.getByRole('button', { name: 'Next statistics week' }).click()
    await expect(chart.getByText('N/A', { exact: true })).toHaveCount(7)
    await expect(chart.locator('.statistics-daily-point,.statistics-daily-line')).toHaveCount(0)
    await page.getByRole('button', { name: 'Previous statistics week' }).click()
    await expect(chart.locator('.statistics-daily-point')).toHaveCount(5)
    await page.setViewportSize({ width: 390, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('daily-completion-mobile.png'), fullPage: true })
  })
}
