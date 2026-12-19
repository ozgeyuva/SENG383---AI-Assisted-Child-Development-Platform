import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'

test('parent list and open specialist detail refresh after a child completes tasks in another session', async ({ browser, request, baseURL }) => {
  const signIn = async email => {
    const response = await request.post('/api/auth/login', { data: { email, password: 'Demo1234!' } })
    expect(response.status()).toBe(200)
    return (await response.json()).token
  }
  const parentToken = await signIn('parent@example.test')
  const specialistToken = await signIn('specialist@example.test')
  const headers = { Authorization: 'Bearer ' + parentToken }
  const children = (await (await request.get('/api/children', { headers })).json()).children
  const child = children[0]
  const linked = await request.post('/api/children/' + child.id + '/specialists', {
    headers, data: { email: 'specialist@example.test', specialist_type: 'Educator' },
  })
  expect([201, 409]).toContain(linked.status())
  const now = new Date()
  const due_date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
  const suffix = randomUUID().slice(0, 8)
  // Historical assignments must not force the parent back to the oldest week.
  const oldDate = new Date(now)
  oldDate.setDate(oldDate.getDate() - 21)
  const oldDue = [oldDate.getFullYear(), String(oldDate.getMonth() + 1).padStart(2, '0'), String(oldDate.getDate()).padStart(2, '0')].join('-')
  const historical = await request.post('/api/tasks', { headers, data: {
    child_id: child.id, title: 'Historical task ' + suffix,
    description: 'Older assignment outside the current week.', category: 'Academic', due_date: oldDue,
  } })
  expect(historical.status()).toBe(201)
  const parentTitle = 'Parent reading ' + suffix
  const specialistTitle = 'Specialist practice ' + suffix
  for (const [title, token] of [[parentTitle, parentToken], [specialistTitle, specialistToken]]) {
    const assigned = await request.post('/api/tasks', {
      headers: { Authorization: 'Bearer ' + token },
      data: { child_id: child.id, title, description: 'Synthetic refresh task.', category: 'Academic', due_date },
    })
    expect(assigned.status()).toBe(201)
  }
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  try {
    const [parentPage, specialistPage, childPage] = await Promise.all(contexts.map(context => context.newPage()))
    const login = async (page, email) => {
      await page.goto(baseURL)
      await page.getByLabel('Email', { exact: true }).fill(email)
      await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
      await page.getByRole('button', { name: 'Log in', exact: true }).click()
    }
    await login(parentPage, 'parent@example.test')
    await parentPage.getByLabel('Select your child').selectOption(String(child.id))
    await parentPage.getByRole('button', { name: 'Open Child’s Tasks', exact: true }).click()
    const row = parentPage.getByRole('listitem').filter({ has: parentPage.getByRole('heading', { name: parentTitle, exact: true }) })
    await expect(row.getByText('Not Started', { exact: true })).toBeVisible()
    await parentPage.getByLabel('Title', { exact: true }).fill('Keep this parent draft')
    await login(specialistPage, 'specialist@example.test')
    await specialistPage.getByRole('button', { name: 'Assigned Tasks', exact: true }).click()
    await specialistPage.getByLabel('Search tasks or children').fill(specialistTitle)
    await specialistPage.getByRole('button', { name: new RegExp(specialistTitle) }).click()
    await expect(specialistPage.getByRole('heading', { name: 'Task Program', exact: true })).toBeVisible()

    const generated = await request.post('/api/children/' + child.id + '/login-code', { headers })
    const { code } = await generated.json()
    await childPage.goto(baseURL)
    await childPage.getByRole('button', { name: 'Child log in', exact: true }).click()
    await childPage.getByLabel('Login code', { exact: true }).fill(code)
    await childPage.getByRole('button', { name: 'Log in with code' }).click()
    await childPage.getByRole('button', { name: 'My Tasks', exact: true }).click()
    for (const title of [parentTitle, specialistTitle]) {
      await childPage.getByRole('button', { name: 'I did it! — ' + title, exact: true }).click()
      await expect(childPage.getByText(title + ' completed. Well done!')).toBeVisible()
    }
    await parentPage.bringToFront()
    await expect(row.getByText('Completed', { exact: true })).toBeVisible({ timeout: 20000 })
    await expect(row.locator('.task-completion-time')).toContainText('Completed')
    await expect(parentPage.getByLabel('Title', { exact: true })).toHaveValue('Keep this parent draft')
    await specialistPage.bringToFront()
    await expect(specialistPage.getByText('Task completed', { exact: true })).toBeVisible({ timeout: 20000 })
    await specialistPage.getByRole('button', { name: /Back to Assigned Tasks/ }).click()
    await expect(specialistPage.getByLabel('Search tasks or children')).toHaveValue(specialistTitle)
  } finally { await Promise.all(contexts.map(context => context.close())) }
})
