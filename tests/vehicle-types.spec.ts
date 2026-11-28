import { test, expect } from '@playwright/test'
import { mockKeycloak } from './keycloak-mock'

const endpoint = /\/identity-api\/api\/v1\/admin\/vehicle-types(?:\/\d+)?(?:\?.*)?$/
for (const role of ['ADMIN', 'SUPER_ADMIN']) {
  test(`${role} can list, create, and update vehicle types`, async ({
    page,
  }) => {
    await mockKeycloak(page, { roles: [role] })
    let rows = [{ id: 1, code: 'CAR', name: 'Car' }]
    const writes: {
      method: string
      path: string
      body: unknown
      authorization?: string
    }[] = []
    await page.route(endpoint, async (route) => {
      const request = route.request()
      if (request.method() === 'GET') return route.fulfill({ json: rows })
      const body = request.postDataJSON() as { code: string; name: string }
      writes.push({
        method: request.method(),
        path: new URL(request.url()).pathname,
        body,
        authorization: request.headers().authorization,
      })
      const row = { id: 5, ...body }
      rows =
        request.method() === 'POST'
          ? [...rows, row]
          : rows.map((current) => (current.id === 5 ? row : current))
      await route.fulfill({
        status: request.method() === 'POST' ? 201 : 200,
        json: row,
      })
    })
    await page.goto('/dashboard')
    await page
      .getByRole('navigation')
      .getByRole('link', { name: 'Vehicle types', exact: true })
      .click()
    await expect(
      page.getByRole('table', { name: 'Vehicle types' }),
    ).toContainText('CAR')
    await page
      .getByRole('button', { name: 'Add vehicle type', exact: true })
      .click()
    const dialog = page.getByRole('dialog')
    await dialog
      .getByRole('button', { name: 'Add vehicle type', exact: true })
      .click()
    await expect(
      dialog.getByText('Enter a code.', { exact: true }),
    ).toBeVisible()
    expect(writes).toHaveLength(0)
    await dialog
      .getByRole('textbox', { name: 'Code', exact: true })
      .fill('MINI_FLEX')
    await dialog
      .getByRole('textbox', { name: 'Name', exact: true })
      .fill('Mini Flex')
    await dialog
      .getByRole('button', { name: 'Add vehicle type', exact: true })
      .click()
    await expect(page.getByRole('table')).toContainText('Mini Flex')
    expect(writes[0]).toMatchObject({
      method: 'POST',
      path: '/identity-api/api/v1/admin/vehicle-types',
      body: { code: 'MINI_FLEX', name: 'Mini Flex' },
    })
    expect(writes[0].authorization).toMatch(/^Bearer .+\.test-signature$/)
    await page
      .getByRole('button', { name: 'Edit Mini Flex', exact: true })
      .click()
    await expect(
      dialog.getByRole('textbox', { name: 'Code', exact: true }),
    ).toHaveValue('MINI_FLEX')
    await dialog
      .getByRole('textbox', { name: 'Name', exact: true })
      .fill('Mini Flex Updated')
    await dialog
      .getByRole('button', { name: 'Save changes', exact: true })
      .click()
    await expect(page.getByRole('table')).toContainText('Mini Flex Updated')
    expect(writes[1]).toMatchObject({
      method: 'PUT',
      path: '/identity-api/api/v1/admin/vehicle-types/5',
      body: { code: 'MINI_FLEX', name: 'Mini Flex Updated' },
    })
    await page.reload()
    await expect(page.getByRole('table')).toContainText('Mini Flex Updated')
  })
}

test('vehicle type form preserves input on conflict and prevents duplicate submission', async ({
  page,
}) => {
  await mockKeycloak(page)
  let writes = 0
  await page.route(endpoint, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] })
    writes++
    await route.fulfill({ status: 409, json: { error: 'duplicate' } })
  })
  await page.goto('/vehicle-types')
  await page
    .getByRole('button', { name: 'Add vehicle type', exact: true })
    .click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Code', exact: true }).fill('CAR')
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Car')
  await dialog
    .getByRole('button', { name: 'Add vehicle type', exact: true })
    .click()
  await expect(dialog.getByRole('alert')).toContainText('already exists')
  await expect(
    dialog.getByRole('textbox', { name: 'Name', exact: true }),
  ).toHaveValue('Car')
  expect(writes).toBe(1)
})

test('vehicle types handle list errors, empty data, and forbidden writes', async ({
  page,
}) => {
  await mockKeycloak(page)
  let reads = 0
  await page.route(endpoint, (route) => {
    if (route.request().method() !== 'GET')
      return route.fulfill({ status: 403, json: { error: 'forbidden' } })
    reads++
    return reads === 1
      ? route.fulfill({ status: 500, json: {} })
      : route.fulfill({ json: [] })
  })
  await page.goto('/vehicle-types')
  await expect(page.getByRole('alert')).toContainText(
    'request could not be completed',
  )
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'No vehicle types yet', exact: true }),
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Add vehicle type', exact: true })
    .click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Code', exact: true }).fill('VAN')
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Van')
  await dialog
    .getByRole('button', { name: 'Add vehicle type', exact: true })
    .click()
  await expect(dialog.getByRole('alert')).toContainText(
    'do not have permission',
  )
})
