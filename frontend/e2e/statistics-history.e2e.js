import { test, expect } from '@playwright/test'
import { account, headers, childProfile, linkSpecialist, childSession, assignTask, completeTask, openStatistics, weekly } from './helpers/statistics-fixtures.js'

test.setTimeout(60000)
for (const role of ['parent', 'specialist']) {
  test(role + ' sees five weekly rates and signed status count changes with real persisted tasks', async ({ page, request }, testInfo) => {
    const parent = await account(request, 'parent')
    const viewer = role === 'parent' ? parent : await account(request, 'specialist')
    const child = await childProfile(request, parent)
    const emptyChild = await childProfile(request, parent, 'Emma')
    if (role === 'specialist') {
      await linkSpecialist(request, parent, child, viewer)
      await linkSpecialist(request, parent, emptyChild, viewer)
    }
    const session = await childSession(request, parent, child)
    for (const [date, completed, inProgress, notStarted] of [
      ['2026-11-16', 1, 0, 1], ['2026-11-23', 0, 0, 1],
      ['2026-12-07', 2, 3, 2], ['2026-12-14', 5, 1, 2],
    ]) {
      for (let index = 0; index < completed + inProgress + notStarted; index++) {
        const task = await assignTask(request, index % 2 ? viewer : parent, child, 'History fixture ' + date + '-' + index, date)
        if (index < completed) await completeTask(request, session, task)
        else if (index < completed + inProgress) {
          expect((await request.patch('/api/tasks/' + task.id + '/start', { headers: headers(session) })).status()).toBe(200)
        }
      }
    }
    for (const date of ['2026-11-15', '2026-12-21']) {
      await completeTask(request, session, await assignTask(request, parent, child, 'Outside history ' + date, date))
    }
    await page.setViewportSize({ width: 978, height: 1304 })
    await openStatistics(page, viewer, child, '2026-12-16')
    const chart = page.getByRole('img', { name: 'Weekly task completion trend', exact: true })
    const selectedRate = chart.locator('.statistics-trend-value[data-selected="true"]')
    await expect(chart).toBeVisible()
    await expect(chart.locator('.statistics-trend-bar')).toHaveCount(4)
    await expect(chart.getByText('N/A', { exact: true })).toHaveCount(1)
    await expect(selectedRate).toHaveText('63%')
    await expect(chart.getByText('Nov 16', { exact: true })).toBeVisible()
    for (const [status, label] of [['Completed Tasks', '+3 from last week'], ['In Progress', '-2 from last week'], ['Not Started', '0 from last week']]) {
      await expect(page.getByRole('region', { name: status, exact: true }).getByText(label, { exact: true })).toBeVisible()
    }
    const data = await weekly(request, viewer, child)
    expect(data.trend.map(week => week.completionRate)).toEqual([50, 0, null, 29, 63])
    expect(data.trend.map(week => week.weekStart)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'])
    expect(data.comparison.statuses).toEqual([
      { status: 'Not Started', currentCount: 2, previousCount: 2, change: 0 },
      { status: 'In Progress', currentCount: 1, previousCount: 3, change: -2 },
      { status: 'Completed', currentCount: 5, previousCount: 2, change: 3 },
    ])
    await page.mouse.move(0, 0)
    await page.getByRole('heading', { name: 'Theo’s Progress', exact: true }).click()
    await page.screenshot({ path: testInfo.outputPath('history-desktop.png'), fullPage: true })
    await page.getByRole('button', { name: 'Next statistics week' }).click()
    await expect(selectedRate).toHaveText('100%')
    await expect(page.getByRole('region', { name: 'Completed Tasks', exact: true }).getByText('-4 from last week', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Previous statistics week' }).click()
    await expect(selectedRate).toHaveText('63%')
    const picker = page.getByLabel(role === 'parent' ? 'Select your child' : 'Child for statistics')
    await picker.selectOption(String(emptyChild.id))
    await expect(chart.locator('.statistics-trend-bar')).toHaveCount(0)
    await expect(chart.getByText('N/A', { exact: true })).toHaveCount(5)
    await expect(page.getByRole('region', { name: 'Completed Tasks', exact: true }).getByText('0 from last week', { exact: true })).toBeVisible()
    await picker.selectOption(String(child.id))
    await expect(selectedRate).toHaveText('63%')
    await page.setViewportSize({ width: 390, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('history-mobile.png'), fullPage: true })
  })
}
