import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'

const password = 'Demo1234!'
test.setTimeout(60000)
const auth = account => ({ Authorization: 'Bearer ' + account.token })
const today = () => {
  const date = new Date()
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

async function account(request, role) {
  const suffix = randomUUID().slice(0, 8)
  const email = role + '-' + suffix + '@example.test'
  const created = await request.post('/api/auth/register', { data: {
    first_name: 'Acceptance', last_name: suffix, email, password, role,
  } })
  expect(created.status()).toBe(201)
  const login = await request.post('/api/auth/login', { data: { email, password } })
  expect(login.status()).toBe(200)
  return { email, ...(await login.json()) }
}
async function childProfile(request, parent, name = 'Deniz') {
  const response = await request.post('/api/children', { headers: auth(parent), data: {
    first_name: name, last_name: randomUUID().slice(0, 8), date_of_birth: '2018-01-01', grade: '3',
  } })
  expect(response.status()).toBe(201)
  return (await response.json()).child
}
async function loginUi(page, baseURL, user) {
  await page.goto(baseURL)
  await page.getByLabel('Email', { exact: true }).fill(user.email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
}
async function openParentTasks(page, child) {
  await page.getByLabel('Select your child').selectOption(String(child.id))
  await page.getByRole('button', { name: 'Open Child’s Tasks', exact: true }).click()
}
async function assignUi(page, title) {
  const form = page.getByRole('form', { name: 'Assign a new task', exact: true })
  await form.getByRole('button', { name: 'Assign Task', exact: true }).click()
  await expect(form.getByRole('alert')).toHaveText('Title is required.')
  await expect(form.getByLabel('Title', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  await form.getByLabel('Title', { exact: true }).fill(title)
  await form.getByLabel('Description', { exact: true }).fill('Read a short story aloud.')
  await form.getByLabel('Category', { exact: true }).selectOption('Academic')
  await form.getByLabel('Due date', { exact: true }).fill(today())
  const [response] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/tasks' && response.request().method() === 'POST'),
    form.getByRole('button', { name: 'Assign Task', exact: true }).click(),
  ])
  expect(response.status()).toBe(201)
  const { task } = await response.json()
  expect(task).toMatchObject({ title, description: 'Read a short story aloud.', category: 'Academic', due_date: today(), status: 'Not Started', completed_at: null })
  return task
}
async function parentCode(page) {
  await page.getByRole('link', { name: 'Access Permission', exact: true }).click()
  await page.getByRole('button', { name: /Generate (child login code|new login code)/ }).click()
  const code = await page.getByLabel('Child login code', { exact: true }).innerText()
  expect(code).toMatch(/^[A-Z2-9]{8}$/)
  await page.getByRole('button', { name: 'Open Child’s Tasks', exact: true }).click()
  return code
}
async function childLogin(page, baseURL, code) {
  await page.goto(baseURL)
  await page.getByRole('button', { name: 'Child log in', exact: true }).click()
  await page.getByLabel('Login code', { exact: true }).fill(code)
  await page.getByRole('button', { name: 'Log in with code', exact: true }).click()
  await page.getByRole('button', { name: 'My Tasks', exact: true }).click()
}
const taskRow = (page, title) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) })

for (const assigner of ['parent', 'specialist']) {
  test(assigner + ' assigns through the form; child completes; authorized assigners see the saved result', async ({ browser, request, baseURL }) => {
    const parent = await account(request, 'parent')
    const child = await childProfile(request, parent)
    const specialist = assigner === 'specialist' ? await account(request, 'specialist') : null
    if (specialist) {
      const linked = await request.post('/api/children/' + child.id + '/specialists', {
        headers: auth(parent), data: { email: specialist.email, specialist_type: 'Educator' },
      })
      expect(linked.status()).toBe(201)
    }
    const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
    try {
      const [parentPage, specialistPage, childPage] = await Promise.all(contexts.map(context => context.newPage()))
      await loginUi(parentPage, baseURL, parent)
      await openParentTasks(parentPage, child)
      const title = 'Acceptance reading ' + randomUUID().slice(0, 8)
      let task
      if (specialist) {
        await loginUi(specialistPage, baseURL, specialist)
        await specialistPage.getByRole('button', { name: 'Assigned Tasks', exact: true }).click()
        await specialistPage.getByRole('button', { name: 'New Entry', exact: true }).last().click()
        await specialistPage.getByLabel('Assign to child', { exact: true }).selectOption(String(child.id))
        task = await assignUi(specialistPage, title)
        const search = specialistPage.getByLabel('Search tasks or children', { exact: true })
        await search.fill(title.toUpperCase())
        await expect(specialistPage.getByRole('heading', { name: title, exact: true })).toBeVisible()
        await search.fill('no-match-' + randomUUID())
        await expect(specialistPage.getByText('No tasks match your filters.', { exact: true })).toBeVisible()
        await specialistPage.getByRole('button', { name: 'Clear task search' }).click()
        await search.fill(child.first_name + ' ' + child.last_name)
        await expect(specialistPage.getByRole('heading', { name: title, exact: true })).toBeVisible()
        const apiSearch = await request.get('/api/tasks/assigned?search=' + encodeURIComponent(title), { headers: auth(specialist) })
        expect(apiSearch.status()).toBe(200)
        expect((await apiSearch.json()).tasks.map(item => item.id)).toEqual([task.id])
        await specialistPage.getByRole('button', { name: new RegExp(title) }).click()
        await expect(specialistPage.getByRole('heading', { name: 'Task Program', exact: true })).toBeVisible()
      } else {
        task = await assignUi(parentPage, title)
      }
      const code = await parentCode(parentPage)
      const parentRow = taskRow(parentPage, title)
      await expect(parentRow.getByText('Not Started', { exact: true })).toBeVisible()
      await childLogin(childPage, baseURL, code)
      const childRow = taskRow(childPage, title)
      await expect(childRow).toContainText('Read a short story aloud.')
      await childRow.getByRole('button', { name: 'I did it! — ' + title, exact: true }).click()
      await expect(childRow.getByText('Completed', { exact: true })).toBeVisible()
      await parentPage.bringToFront()
      await expect(parentRow.getByText('Completed', { exact: true })).toBeVisible({ timeout: 20000 })
      await expect(parentRow.locator('.task-completion-time')).toBeVisible()
      if (specialist) {
        await specialistPage.bringToFront()
        await expect(specialistPage.getByText('Task completed', { exact: true })).toBeVisible({ timeout: 20000 })
      }
      const response = await request.get('/api/tasks?childId=' + child.id, { headers: auth(parent) })
      expect(response.status()).toBe(200)
      const persisted = (await response.json()).tasks.find(item => item.id === task.id)
      expect(persisted.status).toBe('Completed')
      expect(persisted.completed_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
      // Reopening the parent screen must show the persisted state, not an optimistic UI-only update.
      await loginUi(parentPage, baseURL, parent)
      await openParentTasks(parentPage, child)
      await expect(taskRow(parentPage, title).getByText('Completed', { exact: true })).toBeVisible()
    } finally { await Promise.all(contexts.map(context => context.close())) }
  })
}

test('task access rejects foreign identities and revoked specialists without modifying records', async ({ page, request, baseURL }) => {
  const parent = await account(request, 'parent')
  const outsider = await account(request, 'parent')
  const specialist = await account(request, 'specialist')
  const child = await childProfile(request, parent, 'Own')
  const otherChild = await childProfile(request, parent, 'Other')
  const payload = id => ({ child_id: id, title: 'Private task ' + id, description: 'Synthetic private assignment.', category: 'Academic', due_date: today() })
  const create = async (id, user) => {
    const response = await request.post('/api/tasks', { headers: auth(user), data: payload(id) })
    expect(response.status()).toBe(201)
    return (await response.json()).task
  }
  const linked = await request.post('/api/children/' + child.id + '/specialists', {
    headers: auth(parent), data: { email: specialist.email, specialist_type: 'Educator' },
  })
  expect(linked.status()).toBe(201)
  const own = await create(child.id, specialist)
  const foreign = await create(otherChild.id, parent)
  const generated = await request.post('/api/children/' + child.id + '/login-code', { headers: auth(parent) })
  expect(generated.status()).toBe(201)
  const { code } = await generated.json()
  const childSession = await request.post('/api/auth/child-login', { data: { code } })
  expect(childSession.status()).toBe(200)
  const childAccount = await childSession.json()
  const before = (await (await request.get('/api/tasks?childId=' + otherChild.id, { headers: auth(parent) })).json()).tasks

  expect((await request.get('/api/tasks?childId=' + child.id)).status()).toBe(401)
  expect((await request.get('/api/tasks?childId=' + child.id, { headers: auth(outsider) })).status()).toBe(403)
  expect((await request.post('/api/tasks', { headers: auth(parent), data: { child_id: child.id } })).status()).toBe(400)
  expect((await request.post('/api/tasks', { headers: auth(childAccount), data: payload(child.id) })).status()).toBe(403)
  expect((await request.patch('/api/tasks/' + foreign.id + '/complete', {
    headers: auth(childAccount), data: { child_id: otherChild.id },
  })).status()).toBe(403)
  const ownList = await request.get('/api/tasks/mine?childId=' + otherChild.id, { headers: auth(childAccount) })
  expect((await ownList.json()).tasks.map(item => item.id)).toEqual([own.id])

  const freshCode = await request.post('/api/children/' + child.id + '/login-code', { headers: auth(parent) })
  await childLogin(page, baseURL, (await freshCode.json()).code)
  await expect(page.getByRole('heading', { name: own.title, exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: foreign.title, exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Assign Task', exact: true })).toHaveCount(0)
  const removed = await request.delete('/api/children/' + child.id + '/specialists/' + specialist.user.id, {
    headers: auth(parent), data: { confirmed: true },
  })
  expect(removed.status()).toBe(204)
  expect((await request.get('/api/tasks?childId=' + child.id, { headers: auth(specialist) })).status()).toBe(403)
  expect((await request.post('/api/tasks', { headers: auth(specialist), data: payload(child.id) })).status()).toBe(403)
  const after = (await (await request.get('/api/tasks?childId=' + otherChild.id, { headers: auth(parent) })).json()).tasks
  expect(after).toEqual(before)
  const retained = await request.get('/api/tasks?childId=' + child.id, { headers: auth(parent) })
  expect((await retained.json()).tasks).toEqual([own])
})
