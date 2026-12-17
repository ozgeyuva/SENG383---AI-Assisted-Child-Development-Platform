import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'

const specialistEmail = 'specialist@example.test'

async function login(page, email, dashboard) {
  await page.goto('/')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill('Demo1234!')

  const [response] = await Promise.all([
    page.waitForResponse(response =>
      new URL(response.url()).pathname === '/api/auth/login' &&
      response.request().method() === 'POST'
    ),
    page.getByRole('button', { name: 'Log in', exact: true }).click(),
  ])

  expect(response.status()).toBe(200)
  await expect(page.getByText(dashboard, { exact: true })).toBeVisible()
  return (await response.json()).token
}

test('a linked specialist creates and edits an observation that only the parent and linked specialists can see', async ({
  page,
  browser,
  baseURL,
}) => {
  const suffix = randomUUID().slice(0, 8)
  const firstName = 'Deniz'
  const lastName = `Notes-${suffix}`
  const title = `Reading practice ${suffix}`
  const editedTitle = `Reading aloud ${suffix}`

  await login(page, 'parent@example.test', 'Parent Dashboard')
  await page.getByRole('button', { name: /add my children/i }).click()
  await page.getByLabel('First name', { exact: true }).fill(firstName)
  await page.getByLabel('Last name', { exact: true }).fill(lastName)
  await page.getByLabel('Date of birth', { exact: true }).fill('2017-05-10')
  await page.getByLabel('Grade', { exact: true }).fill('4')

  const [created] = await Promise.all([
    page.waitForResponse(response =>
      new URL(response.url()).pathname === '/api/children' &&
      response.request().method() === 'POST'
    ),
    page.getByRole('button', { name: 'Save Child', exact: true }).click(),
  ])

  expect(created.status()).toBe(201)
  const { child } = await created.json()

  await page.getByRole('combobox', { name: 'Select your child' }).selectOption(String(child.id))
  await page.getByRole('link', { name: 'Access Permission' }).click()
  await page.getByLabel('Specialist email', { exact: true }).fill(specialistEmail)
  await page.getByLabel('Specialist type', { exact: true }).fill('Teacher')
  await page.getByRole('button', { name: 'Link Specialist', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Unlink Demo Specialist' })).toBeVisible()

  const specialistPage = await browser.newPage({ baseURL })
  const childPage = await browser.newPage({ baseURL })

  try {
    const token = await login(specialistPage, specialistEmail, 'Specialist Dashboard')
    const headers = { Authorization: `Bearer ${token}` }

    await specialistPage.getByRole('button', { name: `Observations for ${firstName} ${lastName}` }).click()

    await specialistPage.getByText('+ New observation', { exact: true }).click()
    const newForm = specialistPage.getByRole('form', { name: 'New observation' })

    await newForm.getByRole('button', { name: 'Save observation' }).click()
    await expect(newForm.getByRole('alert')).toHaveText('Enter a title.')

    await newForm.locator('input[name="observation_date"]').fill('2026-12-14')
    await newForm.locator('input[name="title"]').fill(title)
    await newForm.locator('select[name="development_area"]').selectOption('Academic')
    await newForm.locator('textarea[name="observation_text"]').fill('Read two short stories aloud with support.')

    const [saved] = await Promise.all([
      specialistPage.waitForResponse(response =>
        new URL(response.url()).pathname === '/api/observations' &&
        response.request().method() === 'POST'
      ),
      newForm.getByRole('button', { name: 'Save observation' }).click(),
    ])

    expect(saved.status()).toBe(201)
    const { observation } = await saved.json()
    expect(observation).toMatchObject({ child_id: child.id, author_type: 'Teacher', edited: false })

    await expect(specialistPage.getByText('Observation saved.')).toBeVisible()
    await specialistPage.getByRole('button', { name: `Edit ${title}` }).click()

    const editForm = specialistPage.getByRole('form', { name: 'Edit observation' })
    await editForm.getByLabel('Title', { exact: true }).fill(editedTitle)
    await editForm.getByRole('button', { name: 'Save changes' }).click()

    await expect(specialistPage.getByText('Observation updated.')).toBeVisible()
    await expect(specialistPage.getByRole('heading', { name: editedTitle })).toBeVisible()
    await expect(specialistPage.locator('.observation-edited')).toContainText('Edited')

    await page.getByRole('link', { name: 'Expert Inputs' }).click()
    const inputs = page.getByRole('region', { name: `Observations for ${firstName}` })

    await expect(inputs.getByRole('heading', { name: editedTitle })).toBeVisible()
    await expect(inputs.getByText('Demo Specialist · Teacher')).toBeVisible()
    await expect(inputs.locator('.observation-edited')).toContainText('Edited')
    await expect(inputs.getByRole('button', { name: `Edit ${editedTitle}` })).toHaveCount(0)
    await expect(inputs.getByText('+ New observation')).toHaveCount(0)

    const childToken = await login(childPage, 'child@example.test', 'My Dashboard')
    await expect(childPage.getByText('Expert Inputs')).toHaveCount(0)

    const childRead = await childPage.request.get(`/api/observations?childId=${child.id}`, {
      headers: { Authorization: `Bearer ${childToken}` },
    })
    expect(childRead.status()).toBe(403)

    await page.getByRole('link', { name: 'Access Permission' }).click()
    await page.getByRole('button', { name: 'Unlink Demo Specialist' }).click()
    await page.getByRole('button', { name: 'Yes, remove' }).click()
    await expect(page.getByText('No specialists linked yet.')).toBeVisible()

    const readAfter = await specialistPage.request.get(`/api/observations?childId=${child.id}`, { headers })
    expect(readAfter.status()).toBe(403)

    const editAfter = await specialistPage.request.patch(`/api/observations/${observation.id}`, {
      headers,
      data: { title: 'Changed after unlink' },
    })
    expect(editAfter.status()).toBe(403)

    await page.getByRole('link', { name: 'Expert Inputs' }).click()
    await expect(inputs.getByRole('heading', { name: editedTitle })).toBeVisible()
  } finally {
    await childPage.close()
    await specialistPage.close()
  }
})