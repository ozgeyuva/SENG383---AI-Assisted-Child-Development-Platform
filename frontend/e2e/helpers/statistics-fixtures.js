import { randomUUID } from 'node:crypto'
import { expect } from '@playwright/test'

export const password = 'Demo1234!'
export const headers = user => ({ Authorization: 'Bearer ' + user.token })

export async function account(request, role) {
  const email = 'statistics-' + randomUUID() + '@example.test'
  const created = await request.post('/api/auth/register', { data: { first_name: 'Statistics', last_name: 'Test', email, password, role } })
  expect(created.status()).toBe(201)
  const login = await request.post('/api/auth/login', { data: { email, password } })
  expect(login.status()).toBe(200)
  return { email, ...(await login.json()) }
}

export async function childProfile(request, parent, first_name = 'Theo') {
  const response = await request.post('/api/children', { headers: headers(parent), data: {
    first_name, last_name: 'Statistics', date_of_birth: '2018-01-01', grade: '4',
  } })
  expect(response.status()).toBe(201)
  return (await response.json()).child
}

export async function linkSpecialist(request, parent, child, specialist) {
  const response = await request.post('/api/children/' + child.id + '/specialists', {
    headers: headers(parent), data: { email: specialist.email, specialist_type: 'Educator' },
  })
  expect(response.status()).toBe(201)
}

export async function loginCode(request, parent, child) {
  const response = await request.post('/api/children/' + child.id + '/login-code', { headers: headers(parent) })
  expect(response.status()).toBe(201)
  return (await response.json()).code
}

export async function childSession(request, parent, child) {
  const response = await request.post('/api/auth/child-login', { data: { code: await loginCode(request, parent, child) } })
  expect(response.status()).toBe(200)
  return response.json()
}

export async function assignTask(request, assigner, child, title, due_date, category = 'Academic') {
  const response = await request.post('/api/tasks', { headers: headers(assigner), data: {
    child_id: child.id, title, due_date, category, description: 'Synthetic statistics acceptance task.',
  } })
  expect(response.status()).toBe(201)
  return (await response.json()).task
}

export async function completeTask(request, session, task) {
  const response = await request.patch('/api/tasks/' + task.id + '/complete', { headers: headers(session) })
  expect(response.status()).toBe(200)
  return (await response.json()).task
}

export async function openStatistics(page, viewer, child, date) {
  await page.goto('/')
  await page.getByLabel('Email', { exact: true }).fill(viewer.email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  if (viewer.user.role === 'parent') await page.getByLabel('Select your child').selectOption(String(child.id))
  await expect(page.getByRole('button', { name: 'Statistics', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Statistics', exact: true }).click()
  if (viewer.user.role === 'specialist') await page.getByLabel('Child for statistics').selectOption(String(child.id))
  await page.getByLabel('Select statistics week').fill(date)
}

export async function weekly(request, viewer, child, start = '2026-12-14') {
  const response = await request.get('/api/statistics/weekly?childId=' + child.id + '&weekStart=' + start, { headers: headers(viewer) })
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toBe('no-store')
  return (await response.json()).statistics
}
