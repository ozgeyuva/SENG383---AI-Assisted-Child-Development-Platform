import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'

test('parent reviews an AI suggestion before creating a task through M4', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByLabel('Email', { exact: true }).fill('parent@example.test')
  await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
  const [login] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/login'
      && response.request().method() === 'POST'),
    page.getByRole('button', { name: 'Log in', exact: true }).click(),
  ])
  expect(login.status()).toBe(200)
  const { token, user } = await login.json()
  const headers = { Authorization: `Bearer ${token}` }
  const created = await page.request.post('/api/children', { headers, data: {
    first_name: 'Review', last_name: randomUUID().slice(0, 8),
    date_of_birth: '2017-05-10', grade: '4',
  } })
  expect(created.status()).toBe(201)
  const { child } = await created.json()
  const event = await page.request.post('/api/events', { headers, data: {
    child_id: child.id, title: 'Synthetic review activity', event_date: '2026-12-15',
    event_time: '14:30', category: 'School',
  } })
  expect(event.status()).toBe(201)
  async function savedTasks() {
    const response = await page.request.get(`/api/tasks?childId=${child.id}`, { headers })
    expect(response.status()).toBe(200)
    return (await response.json()).tasks
  }
  const taskPosts = []
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/tasks' && request.method() === 'POST') taskPosts.push(request)
  })

  await page.reload()
  // Sessions are held in memory; sign in again to load the newly seeded child.
  await page.getByLabel('Email', { exact: true }).fill('parent@example.test')
  await page.getByLabel('Password', { exact: true }).fill('Demo1234!')
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.getByRole('combobox', { name: 'Select your child' }).selectOption(String(child.id))
  await page.getByRole('link', { name: 'Expert Inputs', exact: true }).click()
  await page.getByLabel('Week starting').fill('2026-12-14')
  await page.getByRole('button', { name: 'Generate Summary', exact: true }).click()
  const card = page.getByRole('article', { name: 'Review the activity calendar' })
  await expect(card).toBeVisible()
  expect(await savedTasks()).toEqual([])

  await card.getByRole('button', { name: 'Apply', exact: true }).click()
  const review = page.getByRole('region', { name: 'Review suggested task' })
  await expect(review.getByLabel('Title', { exact: true })).toHaveValue('Review the activity calendar')
  await expect(review.getByLabel('Description', { exact: true })).toHaveValue(
    'Look at the scheduled activities together and choose one to discuss or prepare for.')
  await expect(review.getByLabel('Category', { exact: true })).toHaveValue('Extracurricular')
  await expect(review.getByLabel('Due date', { exact: true })).toHaveValue('')
  await review.getByRole('button', { name: 'Confirm and assign task' }).click()
  await expect(review.getByRole('alert')).toHaveText('Due date is required.')
  expect(taskPosts).toHaveLength(0)
  expect(await savedTasks()).toEqual([])

  await review.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(review).not.toBeVisible()
  expect(taskPosts).toHaveLength(0)
  expect(await savedTasks()).toEqual([])

  await card.getByRole('button', { name: 'Apply', exact: true }).click()
  await review.getByLabel('Title', { exact: true }).fill('Parent reviewed activity')
  await review.getByLabel('Description', { exact: true }).fill('Discuss one activity together after school.')
  await review.getByLabel('Category', { exact: true }).selectOption('Health')
  await review.getByLabel('Due date', { exact: true }).fill('2026-12-22')
  await review.screenshot({ path: testInfo.outputPath('reviewed-ai-task-form.png') })
  expect(taskPosts).toHaveLength(0)
  const [assigned] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/tasks'
      && response.request().method() === 'POST'),
    review.getByRole('button', { name: 'Confirm and assign task' }).click(),
  ])
  expect(assigned.status()).toBe(201)
  const { task } = await assigned.json()
  expect(taskPosts).toHaveLength(1)
  expect(taskPosts[0].postDataJSON()).toEqual({ child_id: child.id, title: 'Parent reviewed activity',
    description: 'Discuss one activity together after school.', category: 'Health', due_date: '2026-12-22' })
  expect(task).toMatchObject({ child_id: child.id, assigned_by: user.id, title: 'Parent reviewed activity',
    category: 'Health', due_date: '2026-12-22', status: 'Not Started', completed_at: null })
  await expect(page.getByText('Task assigned successfully. Status: Not Started.')).toBeVisible()
  await expect(review).not.toBeVisible()
  expect(await savedTasks()).toEqual([task])
})
