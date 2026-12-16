import { test, expect } from '@playwright/test'

test('a parent creates an event and a child views a read-only calendar', async ({ page }) => {
  await page.goto('/')

  await page.getByLabel('Email').fill('parent@example.test')
  await page.getByLabel('Password').fill('Demo1234!')
  await page.getByRole('button', { name: 'Log in', exact: true }).click()

  await expect(
    page.getByText('Parent Dashboard', { exact: true })
  ).toBeVisible()

  await page.getByLabel('Select your child').selectOption({
    label: 'Deniz Demo — Grade 4',
  })

  const calendar = page.getByRole('region', {
    name: 'Weekly schedule',
  })

  await calendar.getByRole('button', { name: 'Next week' }).click()

  const monday = calendar.getByRole('heading', { name: /Monday ·/ })
  await expect(monday).toBeVisible()

  const eventDate = (await monday.innerText()).split(' · ')[1]

  const form = page.getByRole('form', { name: 'Add an event' })

  await form.getByLabel('Title').fill('Math Class')
  await form.getByLabel('Date').fill(eventDate)
  await form.getByLabel('Time').fill('14:30')
  await form.getByLabel('Category').selectOption('School')

  await form.getByRole('button', { name: 'Add Event' }).click()

  await expect(
    page.getByText('Event added successfully.')
  ).toBeVisible()

  const mondaySection = calendar.locator('section').filter({
    hasText: 'Monday ·',
  })

  await expect(mondaySection).toContainText('Math Class')
  await expect(mondaySection).toContainText('14:30')
  await expect(mondaySection).toContainText('School')

  await expect(
    calendar.getByText('No scheduled activities')
  ).toHaveCount(6)

  const upcoming = page.getByRole('region', {
    name: 'Upcoming Activities',
  })

  await expect(upcoming).toContainText('Math Class')
  await expect(upcoming).toContainText(eventDate)
  await expect(upcoming).toContainText('14:30')

  await page.getByRole('button', { name: 'Logout' }).click()

  await page.getByLabel('Email').fill('child@example.test')
  await page.getByLabel('Password').fill('Demo1234!')
  await page.getByRole('button', { name: 'Log in', exact: true }).click()

  await expect(
    page.getByRole('heading', { name: 'My Calendar' })
  ).toBeVisible()

  await expect(
    page.getByRole('button', { name: 'Add Event' })
  ).toHaveCount(0)

  await expect(
    page.getByRole('form', { name: 'Add an event' })
  ).toHaveCount(0)

  await expect(upcoming).toContainText('Math Class')

  await calendar.getByRole('button', { name: 'Next week' }).click()

  await expect(mondaySection).toContainText('Math Class')
  await expect(mondaySection).toContainText('14:30')
  await expect(mondaySection).toContainText('School')
})