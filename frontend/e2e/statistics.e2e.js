import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'

const password = 'Demo1234!'
const weekStart = '2026-12-14'
const headers = user => ({ Authorization: 'Bearer ' + user.token })
test.setTimeout(60000)
async function account(request, role) {
  const email = 'statistics-' + randomUUID() + '@example.test'
  const created = await request.post('/api/auth/register', { data: { first_name: 'Statistics', last_name: 'Test', email, password, role } })
  expect(created.status()).toBe(201)
  const login = await request.post('/api/auth/login', { data: { email, password } })
  expect(login.status()).toBe(200)
  return { email, ...(await login.json()) }
}

for (const role of ['parent', 'specialist']) {
  test(role + ' selects a child and week and sees persisted rounded completion', async ({ page, request }, testInfo) => {
    const parent = await account(request, 'parent')
    const viewer = role === 'parent' ? parent : await account(request, 'specialist')
    const children = []
    for (const first_name of ['Theo', 'Emma']) {
      const created = await request.post('/api/children', { headers: headers(parent), data: { first_name, last_name: 'Smith', date_of_birth: '2018-01-01', grade: '4' } })
      expect(created.status()).toBe(201)
      const { child } = await created.json()
      children.push(child)
      if (role === 'specialist') {
        const link = await request.post('/api/children/' + child.id + '/specialists', { headers: headers(parent), data: { email: viewer.email, specialist_type: 'Educator' } })
        expect(link.status()).toBe(201)
      }
    }
    const code = await request.post('/api/children/' + children[0].id + '/login-code', { headers: headers(parent) })
    const childLogin = await request.post('/api/auth/child-login', { data: { code: (await code.json()).code } })
    expect(childLogin.status()).toBe(200)
    const childSession = await childLogin.json()
    for (let index = 0; index < 3; index++) {
      const assigned = await request.post('/api/tasks', { headers: headers(parent), data: {
        child_id: children[0].id, title: 'Statistics task ' + index, description: 'Synthetic acceptance task.', category: 'Academic', due_date: weekStart,
      } })
      expect(assigned.status()).toBe(201)
      const { task } = await assigned.json()
      if (index < 2) {
        expect((await request.patch('/api/tasks/' + task.id + '/complete', { headers: headers(childSession) })).status()).toBe(200)
      } else {
        expect((await request.patch('/api/tasks/' + task.id + '/start', { headers: headers(childSession) })).status()).toBe(200)
      }
    }
    const unfinished = await request.post('/api/tasks', { headers: headers(parent), data: {
      child_id: children[0].id, title: 'Unfinished health task', description: 'Synthetic zero-percent fixture.', category: 'Health', due_date: '2026-12-28',
    } })
    expect(unfinished.status()).toBe(201)
    await page.setViewportSize({ width: 978, height: 1304 })
    await page.goto('/')
    await page.getByLabel('Email', { exact: true }).fill(viewer.email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Log in', exact: true }).click()
    if (role === 'parent') await page.getByLabel('Select your child').selectOption(String(children[0].id))
    else await expect(page.getByRole('button', { name: 'Statistics', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Statistics', exact: true }).click()
    await page.getByLabel('Select statistics week').fill('2026-12-16')
    const card = page.getByRole('region', { name: 'Task Completion', exact: true })
    await expect(card.getByText('67%', { exact: true })).toBeVisible()
    await expect(card).toContainText('2 / 3 tasks completed')
    await expect(page.getByLabel('Select statistics week')).toHaveValue(weekStart)
    const categories = page.getByRole('region', { name: 'Completion Rate by Subject', exact: true })
    await expect(categories.getByRole('listitem', { name: 'Academic' }).getByText('67%', { exact: true })).toBeVisible()
    await expect(categories.getByRole('listitem', { name: 'Academic' }).getByText('2 / 3', { exact: true })).toBeVisible()
    await expect(categories.getByRole('listitem', { name: 'Health' }).getByText('N/A', { exact: true })).toBeVisible()
    const overview = page.getByRole('region', { name: 'Tasks Overview', exact: true })
    await expect(overview.getByRole('listitem', { name: 'Completed', exact: true }).getByText('2', { exact: true })).toBeVisible()
    await expect(overview.getByRole('listitem', { name: 'In Progress', exact: true }).getByText('33%', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'In Progress', exact: true }).getByText('1', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Not Started', exact: true }).getByText('0', { exact: true })).toBeVisible()
    await page.mouse.move(0, 0)
    await page.getByRole('heading', { name: 'Theo’s Progress', exact: true }).click()
    await page.screenshot({ path: testInfo.outputPath('statistics-desktop.png'), fullPage: true })
    await page.getByRole('button', { name: 'Next statistics week' }).click()
    await expect(card.getByText('N/A', { exact: true })).toBeVisible()
    await expect(categories.getByText('N/A', { exact: true })).toHaveCount(3)
    await expect(overview.getByText('N/A', { exact: true })).toHaveCount(3)
    await expect(categories.getByRole('progressbar')).toHaveCount(0)
    await page.getByRole('button', { name: 'Next statistics week' }).click()
    await expect(card.getByText('0%', { exact: true })).toBeVisible()
    await expect(categories.getByRole('listitem', { name: 'Health' }).getByText('0%', { exact: true })).toBeVisible()
    await expect(overview.getByRole('listitem', { name: 'Not Started', exact: true }).getByText('100%', { exact: true })).toBeVisible()
    await expect(categories.getByRole('listitem', { name: 'Academic' }).getByText('N/A', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Previous statistics week' }).click()
    await expect(card.getByText('N/A', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Previous statistics week' }).click()
    await expect(card.getByText('67%', { exact: true })).toBeVisible()
    const childPicker = page.getByLabel(role === 'parent' ? 'Select your child' : 'Child for statistics')
    await childPicker.selectOption(String(children[1].id))
    await expect(page.getByRole('heading', { name: 'Emma’s Progress', exact: true })).toBeVisible()
    await expect(card.getByText('N/A', { exact: true })).toBeVisible()
    await childPicker.selectOption(String(children[0].id))
    await expect(card.getByText('67%', { exact: true })).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('statistics-mobile.png'), fullPage: true })
    const denied = await request.get('/api/statistics/weekly?childId=' + children[0].id + '&weekStart=' + weekStart, { headers: headers(childSession) })
    expect(denied.status()).toBe(403)
  })
}
