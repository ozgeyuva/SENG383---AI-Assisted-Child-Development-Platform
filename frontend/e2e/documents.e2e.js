import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

// A small, valid PDF generated entirely from synthetic test data.
function createTestPdf() {
  const stream = 'BT\n/F1 12 Tf\n72 720 Td\n(Lumi E2E document) Tj\nET\n'

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ' +
      '/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]

  let pdf = '%PDF-1.4\n'
  const offsets = [0]

  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf))
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`
  })

  const xrefOffset = Buffer.byteLength(pdf)

  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`

  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`
  pdf += `startxref\n${xrefOffset}\n%%EOF\n`

  return Buffer.from(pdf)
}

async function loginParent(page) {
  await page.goto('/')

  await page.getByLabel('Email', { exact: true })
    .fill('parent@example.test')

  await page.getByLabel('Password', { exact: true })
    .fill('Demo1234!')

  const loginResponse = page.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/auth/login' &&
    response.request().method() === 'POST'
  )

  await page.getByRole('button', {
    name: 'Log in',
    exact: true,
  }).click()

  const response = await loginResponse
  expect(response.status()).toBe(200)

  await expect(
    page.getByText('Parent Dashboard', { exact: true })
  ).toBeVisible()

  return response.json()
}

test('a parent uploads and downloads a document while unauthorized access is denied',
  async ({ page, request }) => {
    const suffix = randomUUID().slice(0, 8)
    const lastName = `Document-${suffix}`
    const filename = `report-${suffix}.pdf`
    const content = createTestPdf()

    const parentSession = await loginParent(page)

    let childId
    let documentId

    await test.step('create and select a child through the UI', async () => {
      await page.getByRole('button', {
        name: /add my children/i,
      }).click()

      await page.getByLabel('First name', { exact: true }).fill('Deniz')
      await page.getByLabel('Last name', { exact: true }).fill(lastName)

      await page.getByLabel('Date of birth', { exact: true })
        .fill('2017-05-10')

      await page.getByLabel('Grade', { exact: true }).fill('4')

      const createdResponse = page.waitForResponse(response =>
        new URL(response.url()).pathname === '/api/children' &&
        response.request().method() === 'POST'
      )

      await page.getByRole('button', {
        name: 'Save Child',
        exact: true,
      }).click()

      const response = await createdResponse
      expect(response.status()).toBe(201)

      const data = await response.json()
      childId = data.child.id

      const selector = page.getByRole('combobox', {
        name: 'Select your child',
      })

      await expect(
        selector.getByRole('option', {
          name: new RegExp(lastName),
        })
      ).toHaveCount(1)

      await selector.selectOption(String(childId))

      await page.getByRole('button', {
        name: 'Documents',
        exact: true,
      }).click()

      await expect(
        page.getByRole('heading', { name: 'Documents', exact: true })
      ).toBeVisible()
    })

    await test.step('upload a PDF through the UI', async () => {
      await page.getByLabel('Document file').setInputFiles({
        name: filename,
        mimeType: 'application/pdf',
        buffer: content,
      })

      await page.getByLabel('Category', { exact: true })
        .selectOption('Reports')

      const uploadedResponse = page.waitForResponse(response =>
        new URL(response.url()).pathname ===
          `/api/children/${childId}/documents` &&
        response.request().method() === 'POST'
      )

      await page.getByRole('button', {
        name: 'Upload document',
        exact: true,
      }).click()

      const response = await uploadedResponse
      expect(response.status()).toBe(201)

      const data = await response.json()
      documentId = data.document.id

     await expect(
  page.getByRole('form', { name: 'Upload a document' })
    .getByRole('status')
).toHaveText('Document uploaded successfully.')

      const documentButton = page.getByRole('table')
        .getByRole('button', { name: filename, exact: true })

      await expect(documentButton).toBeVisible()
      await documentButton.click()
    })

    await test.step('download the original file through the UI', async () => {
      const downloadPromise = page.waitForEvent('download')

      await page.getByRole('button', {
        name: 'Download',
        exact: true,
      }).click()

      const download = await downloadPromise

      expect(download.suggestedFilename()).toBe(filename)
      expect(await download.failure()).toBeNull()

      const downloadedPath = await download.path()
      expect(downloadedPath).not.toBeNull()

      const downloadedContent = await readFile(downloadedPath)
      expect(downloadedContent).toEqual(content)
    })

    const basePath =
      `/api/children/${childId}/documents/${documentId}`

    await test.step('allow the parent to retrieve the preview file', async () => {
      const response = await request.get(`${basePath}/view`, {
        headers: {
          Authorization: `Bearer ${parentSession.token}`,
        },
      })

      expect(response.status()).toBe(200)
      expect(response.headers()['content-disposition']).toMatch(/^inline;/)
      expect(await response.body()).toEqual(content)
    })

    await test.step('deny unlinked specialist and child access', async () => {
      for (const email of [
        'specialist@example.test',
        'child@example.test',
      ]) {
        const login = await request.post('/api/auth/login', {
          data: {
            email,
            password: 'Demo1234!',
          },
        })

        expect(login.status()).toBe(200)
        const session = await login.json()

        for (const action of ['view', 'download']) {
          const response = await request.get(`${basePath}/${action}`, {
            headers: {
              Authorization: `Bearer ${session.token}`,
            },
          })

          expect(response.status()).toBe(403)
          expect(response.headers()['content-disposition']).toBeUndefined()
        }
      }
    })

    await test.step('deny anonymous download access', async () => {
      const response = await request.get(`${basePath}/download`)

      expect(response.status()).toBe(401)
      expect(response.headers()['content-disposition']).toBeUndefined()
    })
  }
)