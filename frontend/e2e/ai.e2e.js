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

  await expect(
    page.getByText(dashboard, { exact: true })
  ).toBeVisible()

  return (await response.json()).token
}

async function generate(page) {
  await page.getByLabel('Week starting').fill('2026-12-14')

  await page.getByRole('button', {
    name: 'Generate Summary'
  }).click()

  await expect(page.locator('.ai-summary-text')).toBeVisible()

  await expect(
    page.getByText('AI-generated', { exact: true })
  ).toBeVisible()
}

async function rateSummary(page, rating) {
  const [saved] = await Promise.all([
    page.waitForResponse(response => /\/api\/ai\/summaries\/\d+\/feedback$/.test(new URL(response.url()).pathname)
      && response.request().method() === 'POST'),
    page.getByRole('button', { name: rating === 'helpful' ? 'Helpful' : 'Incorrect', exact: true }).click(),
  ])
  expect(saved.status()).toBe(200)
  expect((await saved.json()).feedback.rating).toBe(rating)
  await expect(page.getByRole('button', { name: rating === 'helpful' ? 'Helpful' : 'Incorrect', exact: true }))
    .toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Feedback saved. Thank you.')).toBeVisible()
}

test('weekly AI summaries respect roles and remember dismissed suggestions', async ({
  page,
  browser,
  baseURL
}, testInfo) => {
  const firstName = 'Deniz'
  const lastName = 'Summary-' + randomUUID().slice(0, 8)

  const token = await login(
    page,
    'parent@example.test',
    'Parent Dashboard'
  )

  await page.getByRole('button', {
    name: /add my children/i
  }).click()

  await page.getByLabel('First name', { exact: true }).fill(firstName)
  await page.getByLabel('Last name', { exact: true }).fill(lastName)
  await page.getByLabel('Date of birth', { exact: true }).fill('2017-05-10')
  await page.getByLabel('Grade', { exact: true }).fill('4')

  const [created] = await Promise.all([
    page.waitForResponse(response =>
      new URL(response.url()).pathname === '/api/children' &&
      response.request().method() === 'POST'
    ),
    page.getByRole('button', {
      name: 'Save Child',
      exact: true
    }).click(),
  ])

  expect(created.status()).toBe(201)

  const { child } = await created.json()

  await page.getByRole('combobox', {
    name: 'Select your child'
  }).selectOption(String(child.id))

  await page.getByRole('link', {
    name: 'Access Permission'
  }).click()

  await page.getByLabel('Specialist email', {
    exact: true
  }).fill(specialistEmail)

  await page.getByLabel('Specialist type', {
    exact: true
  }).fill('Teacher')

  await page.getByRole('button', {
    name: 'Link Specialist',
    exact: true
  }).click()

  await expect(page.getByRole('button', {
    name: 'Unlink Demo Specialist'
  })).toBeVisible()

  const event = await page.request.post('/api/events', {
    headers: {
      Authorization: 'Bearer ' + token
    },
    data: {
      child_id: child.id,
      title: 'Practice',
      event_date: '2026-12-15',
      event_time: '14:30',
      category: 'School',
    },
  })

  expect(event.status()).toBe(201)

  await page.getByRole('link', {
    name: 'Expert Inputs'
  }).click()

  await generate(page)

  await rateSummary(page, 'helpful')
  await rateSummary(page, 'incorrect')
  await page.locator('.ai-summary-card').screenshot({ path: testInfo.outputPath('ai-feedback-parent.png') })

  await expect(
    page.locator('.ai-summary-text')
  ).toContainText('1 scheduled activit')

  const card = page.getByRole('article', {
    name: 'Review the activity calendar'
  })

  await expect(card).toBeVisible()

  await card.getByRole('button', {
    name: /dismiss/i
  }).click()

  await expect(
    page.getByText('Suggestion dismissed.')
  ).toBeVisible()

  await expect(card).not.toBeVisible()

  const fresh = await browser.newPage({ baseURL })

  try {
    await login(fresh, 'parent@example.test', 'Parent Dashboard')

    await fresh.getByRole('combobox', {
      name: 'Select your child'
    }).selectOption(String(child.id))

    await fresh.getByRole('link', {
      name: 'Expert Inputs'
    }).click()

    await generate(fresh)

    await expect(fresh.getByRole('button', { name: 'Helpful', exact: true })).toHaveAttribute('aria-pressed', 'false')

    await expect(
      fresh.getByText('No suggestions are available for this week.')
    ).toBeVisible()
  } finally {
    await fresh.close()
  }

  const specialist = await browser.newPage({ baseURL })

  try {
    await login(
      specialist,
      specialistEmail,
      'Specialist Dashboard'
    )

    await specialist.getByRole('button', {
      name: `AI summary for ${firstName} ${lastName}`
    }).click()

    await generate(specialist)

    await rateSummary(specialist, 'incorrect')

    await expect(
      specialist.locator('.ai-summary-text')
    ).toContainText('Schedule: 1 scheduled activit')

    await expect(
      specialist.getByRole('button', { name: /dismiss/i })
    ).toHaveCount(0)
  } finally {
    await specialist.close()
  }
})
