import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'

test('a child logs in with a code, starts and completes an own task from the My Tasks screen', async ({ page, request }) => {
  const login = await request.post('/api/auth/login', {
    data: { email: 'parent@example.test', password: 'Demo1234!' },
  })
  expect(login.status()).toBe(200)
  const { token } = await login.json()
  const headers = { Authorization: 'Bearer ' + token }
  const childrenResponse = await request.get('/api/children', { headers })
  const { children } = await childrenResponse.json()
  const childId = children[0].id
  const now = new Date()
  const due_date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
  const title = 'Reading practice ' + randomUUID().slice(0, 8)
  const assigned = await request.post('/api/tasks', { headers, data: {
    child_id: childId, title, description: 'Read a short story aloud.', category: 'Academic', due_date,
  } })
  expect(assigned.status()).toBe(201)
  const { task } = await assigned.json()
  const generated = await request.post('/api/children/' + childId + '/login-code', { headers })
  expect(generated.status()).toBe(201)
  const { code } = await generated.json()

  await page.goto('/')
  await page.getByRole('button', { name: 'Child log in', exact: true }).click()
  await page.getByLabel('Login code', { exact: true }).fill(code)
  await page.getByRole('button', { name: 'Log in with code' }).click()
  await page.getByRole('button', { name: 'My Tasks', exact: true }).click()
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
  await expect(card).toContainText('Read a short story aloud.')
  await card.getByRole('button', { name: 'Start task — ' + title, exact: true }).click()
  await expect(card.getByText('In Progress', { exact: true })).toBeVisible()
  await expect(card.getByRole('button', { name: /Start task/ })).toHaveCount(0)
  const progressing = await request.get('/api/tasks?childId=' + childId, { headers })
  expect((await progressing.json()).tasks.find(item => item.id === task.id)).toMatchObject({
    status: 'In Progress', completed_at: null,
  })
  await page.reload()
  // Sessions are intentionally kept in React memory; reload requires a new code.
  const regenerated = await request.post('/api/children/' + childId + '/login-code', { headers })
  expect(regenerated.status()).toBe(201)
  await page.getByRole('button', { name: 'Child log in', exact: true }).click()
  await page.getByLabel('Login code', { exact: true }).fill((await regenerated.json()).code)
  await page.getByRole('button', { name: 'Log in with code' }).click()
  await page.getByRole('button', { name: 'My Tasks', exact: true }).click()
  await expect(card.getByText('In Progress', { exact: true })).toBeVisible()
  await expect(card.getByRole('button', { name: /Start task/ })).toHaveCount(0)
  await card.getByRole('button', { name: 'I did it! — ' + title, exact: true }).click()
  await expect(card.getByText('Completed', { exact: true })).toBeVisible()
  await expect(card.getByRole('button', { name: /I did it!/ })).toHaveCount(0)
  await expect(page.getByText(title + ' completed. Well done!')).toBeVisible()
  const parentList = await request.get('/api/tasks?childId=' + childId, { headers })
  const updated = (await parentList.json()).tasks.find(item => item.id === task.id)
  expect(updated.status).toBe('Completed')
  expect(updated.completed_at).toBeTruthy()
  await page.getByRole('button', { name: 'My Program', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'My Calendar', exact: true })).toBeVisible()
})
