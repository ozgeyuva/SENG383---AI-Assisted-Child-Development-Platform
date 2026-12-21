import { test, expect } from '@playwright/test'
import { account, headers, childProfile, linkSpecialist, childSession, loginCode,
  assignTask, completeTask, openStatistics, weekly } from './helpers/statistics-fixtures.js'

test.setTimeout(60000)
const completionCard = page => page.getByRole('region', { name: 'Task Completion', exact: true })
const categoryRow = (page, name) => page.getByRole('region', { name: 'Completion Rate by Subject', exact: true }).getByRole('listitem', { name, exact: true })

test('child actions update due-week metrics across categories/assigners and exclude adjacent weeks/other children', async ({ browser, request }) => {
  const parent = await account(request, 'parent')
  const specialist = await account(request, 'specialist')
  const child = await childProfile(request, parent)
  const other = await childProfile(request, parent, 'Other')
  await linkSpecialist(request, parent, child, specialist)
  const monday = await assignTask(request, parent, child, 'Monday reading', '2026-12-14')
  const progress = await assignTask(request, specialist, child, 'Wednesday reading', '2026-12-16')
  const sunday = await assignTask(request, specialist, child, 'Sunday health', '2026-12-20', 'Health')
  await assignTask(request, parent, child, 'Wednesday activity', '2026-12-16', 'Extracurricular')
  const apiSession = await childSession(request, parent, child)
  for (const date of ['2026-12-13', '2026-12-21']) {
    const outside = await assignTask(request, parent, child, 'Outside week ' + date, date)
    await completeTask(request, apiSession, outside)
  }
  const foreign = await assignTask(request, parent, other, 'Other child task', '2026-12-14')
  await completeTask(request, await childSession(request, parent, other), foreign)

  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  try {
    const [parentPage, childPage, specialistPage] = await Promise.all(contexts.map(context => context.newPage()))
    await openStatistics(parentPage, parent, child, '2026-12-16')
    await expect(completionCard(parentPage)).toContainText('0 / 4 tasks completed')
    await expect(completionCard(parentPage).getByText('0%', { exact: true })).toBeVisible()
    // Fixed browser date keeps the child calendar on the fixture week, without mocking API responses.
    await childPage.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'))
    await childPage.goto('/')
    await childPage.getByRole('button', { name: 'Child log in', exact: true }).click()
    await childPage.getByLabel('Login code', { exact: true }).fill(await loginCode(request, parent, child))
    await childPage.getByRole('button', { name: 'Log in with code' }).click()
    await childPage.getByRole('button', { name: 'My Tasks', exact: true }).click()
    for (const task of [monday, sunday]) {
      await childPage.getByRole('button', { name: new RegExp('^' + task.due_date + ',') }).click()
      await childPage.getByRole('button', { name: 'I did it! — ' + task.title, exact: true }).click()
      await expect(childPage.getByText(task.title + ' completed. Well done!', { exact: true })).toBeVisible()
    }
    await childPage.getByRole('button', { name: /^2026-12-16,/ }).click()
    await childPage.getByRole('button', { name: 'Start task — ' + progress.title, exact: true }).click()
    await expect(childPage.getByText(progress.title + ' started. You can do it!', { exact: true })).toBeVisible()
    // Re-selecting the week fetches persisted state rather than an optimistic local update.
    await parentPage.getByRole('button', { name: 'Next statistics week' }).click()
    await parentPage.getByRole('button', { name: 'Previous statistics week' }).click()
    await openStatistics(specialistPage, specialist, child, '2026-12-16')
    for (const page of [parentPage, specialistPage]) {
      await expect(completionCard(page).getByText('50%', { exact: true })).toBeVisible()
      await expect(completionCard(page)).toContainText('2 / 4 tasks completed')
      for (const [name, counts, rate] of [['Academic', '1 / 2', '50%'], ['Health', '1 / 1', '100%'], ['Extracurricular', '0 / 1', '0%']]) {
        await expect(categoryRow(page, name).getByText(counts, { exact: true })).toBeVisible()
        await expect(categoryRow(page, name).getByText(rate, { exact: true })).toBeVisible()
      }
      const overview = page.getByRole('region', { name: 'Tasks Overview', exact: true })
      for (const [status, count, percentage] of [['Completed', '2', '50%'], ['In Progress', '1', '25%'], ['Not Started', '1', '25%']]) {
        const row = overview.getByRole('listitem', { name: status, exact: true })
        await expect(row.getByText(count, { exact: true })).toBeVisible()
        await expect(row.getByText(percentage, { exact: true })).toBeVisible()
      }
    }
    const result = await weekly(request, parent, child)
    expect(result).toMatchObject({ weekStart: '2026-12-14', weekEnd: '2026-12-20', totalTasks: 4, completedTasks: 2, completionRate: 50 })
    expect(await weekly(request, specialist, child)).toEqual(result)
    const tasks = (await (await request.get('/api/tasks?childId=' + child.id, { headers: headers(parent) })).json()).tasks
    expect(tasks.find(item => item.id === monday.id).completed_at).toBeTruthy()
    expect(tasks.find(item => item.id === sunday.id).completed_at).toBeTruthy()
  } finally { await Promise.all(contexts.map(context => context.close())) }
})

test('cross-year weeks include Monday/Sunday and round 1/8 to 13 percent without losing empty categories', async ({ page, request }) => {
  const parent = await account(request, 'parent')
  const child = await childProfile(request, parent)
  const session = await childSession(request, parent, child)
  for (let index = 0; index < 8; index++) {
    const task = await assignTask(request, parent, child, 'Year boundary task ' + index,
      index === 0 ? '2025-12-29' : '2026-01-04', 'Health')
    if (index === 0) await completeTask(request, session, task)
  }
  for (const date of ['2025-12-28', '2026-01-05']) {
    await completeTask(request, session, await assignTask(request, parent, child, 'Excluded ' + date, date, 'Health'))
  }
  await openStatistics(page, parent, child, '2026-01-01')
  await expect(page.getByLabel('Select statistics week')).toHaveValue('2025-12-29')
  await expect(completionCard(page).getByText('13%', { exact: true })).toBeVisible()
  await expect(completionCard(page)).toContainText('1 / 8 tasks completed')
  await expect(categoryRow(page, 'Health').getByText('1 / 8', { exact: true })).toBeVisible()
  await expect(categoryRow(page, 'Health').getByText('13%', { exact: true })).toBeVisible()
  await expect(categoryRow(page, 'Academic').getByText('N/A', { exact: true })).toBeVisible()
  expect(await weekly(request, parent, child, '2025-12-29')).toMatchObject({ totalTasks: 8, completedTasks: 1, completionRate: 13, weekEnd: '2026-01-04' })
  await page.getByRole('button', { name: 'Next statistics week' }).click()
  await expect(completionCard(page).getByText('100%', { exact: true })).toBeVisible()
  await expect(completionCard(page)).toContainText('1 / 1 tasks completed')
  await page.getByLabel('Select statistics week').fill('2026-01-12')
  await expect(completionCard(page).getByText('N/A', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Completion Rate by Subject' }).getByText('N/A', { exact: true })).toHaveCount(3)
})

test('statistics reject foreign identities and invalid weeks; unlink clears previously visible metrics and relink permits retry', async ({ page, request }) => {
  const parent = await account(request, 'parent')
  const outsider = await account(request, 'parent')
  const specialist = await account(request, 'specialist')
  const child = await childProfile(request, parent)
  const task = await assignTask(request, parent, child, 'Private statistics task', '2026-12-14')
  const session = await childSession(request, parent, child)
  await completeTask(request, session, task)
  const url = '/api/statistics/weekly?childId=' + child.id + '&weekStart=2026-12-14'
  const snapshot = await weekly(request, parent, child)
  expect((await request.get(url)).status()).toBe(401)
  expect((await request.get(url, { headers: { Authorization: 'Bearer invalid' } })).status()).toBe(401)
  for (const viewer of [outsider, specialist, session]) {
    const denied = await request.get(url, { headers: headers(viewer) })
    expect(denied.status()).toBe(403)
    expect((await denied.json()).statistics).toBeUndefined()
  }
  const foreign = await request.get(url, { headers: headers(outsider) })
  const nonexistent = await request.get('/api/statistics/weekly?childId=999999999&weekStart=2026-12-14', { headers: headers(outsider) })
  expect(await nonexistent.json()).toEqual(await foreign.json())
  for (const suffix of ['&childId=0', '&weekStart=2026-12-21']) {
    expect((await request.get(url + suffix, { headers: headers(parent) })).status()).toBe(400)
  }
  for (const date of ['2026-12-15', '2026-02-30']) {
    expect((await request.get('/api/statistics/weekly?childId=' + child.id + '&weekStart=' + date, { headers: headers(parent) })).status()).toBe(400)
  }
  await linkSpecialist(request, parent, child, specialist)
  await openStatistics(page, specialist, child, '2026-12-14')
  await expect(completionCard(page).getByText('100%', { exact: true })).toBeVisible()
  const removed = await request.delete('/api/children/' + child.id + '/specialists/' + specialist.user.id, { headers: headers(parent), data: { confirmed: true } })
  expect(removed.status()).toBe(204)
  await page.getByRole('button', { name: 'Next statistics week' }).click()
  await expect(page.getByRole('alert')).toContainText('Could not load statistics.')
  await expect(page.getByRole('img', { name: 'Daily task completion chart', exact: true })).toHaveCount(0)
  await expect(page.getByRole('img', { name: 'Weekly task completion trend', exact: true })).toHaveCount(0)
  await expect(page.getByText('+1 from last week', { exact: true })).toHaveCount(0)
  await expect(completionCard(page).getByText('100%', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Completion Rate by Subject' }).getByRole('listitem')).toHaveCount(0)
  await expect(page.getByText('N/A', { exact: true })).toHaveCount(0)
  const [retry] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/statistics/weekly'),
    page.getByRole('button', { name: 'Retry statistics' }).click(),
  ])
  expect(retry.status()).toBe(403)
  await expect(page.getByRole('alert')).toBeVisible()
  await linkSpecialist(request, parent, child, specialist)
  await page.getByLabel('Select statistics week').fill('2026-12-14')
  await expect(completionCard(page).getByText('100%', { exact: true })).toBeVisible()
  expect(await weekly(request, parent, child)).toEqual(snapshot)
})
