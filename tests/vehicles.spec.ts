import { test, expect } from '@playwright/test'
import { mockKeycloak } from './keycloak-mock'
const endpoint = /\/identity-api\/api\/v1\/admin\/vehicles\?.*$/
const vehicle = {
  id: 'vehicle-1',
  registration_number: 'WPCAB4521',
  vehicle_type_id: 2,
  vehicle_type: 'CAR',
  vehicle_type_name: 'Car',
  make: 'Toyota',
  model: 'Prius',
  manufacture_year: 2022,
  color: 'Silver',
  verification_status: 'APPROVED',
  driver: { id: 'driver-1', first_name: 'Kasun', last_name: 'Perera' },
}
for (const role of ['ADMIN', 'SUPER_ADMIN'])
  test(`${role} views and paginates live vehicles`, async ({ page }) => {
    await mockKeycloak(page, { roles: [role] })
    await page.route(endpoint, (route) => {
      const request = route.request()
      const url = new URL(request.url())
      expect(request.headers().authorization).toMatch(/^Bearer /)
      expect(url.searchParams.get('limit')).toBe('20')
      const offset = Number(url.searchParams.get('offset'))
      return route.fulfill({
        json: {
          vehicles: offset
            ? []
            : Array.from({ length: 20 }, (_, index) => ({
                ...vehicle,
                id: `vehicle-${index}`,
                registration_number: index
                  ? `OTHER${index}`
                  : vehicle.registration_number,
              })),
          limit: 20,
          offset,
        },
      })
    })
    await page.goto('/vehicles')
    const table = page.getByRole('table', { name: 'Vehicles', exact: true })
    await expect(table).toContainText('Toyota Prius')
    await expect(table).toContainText('2022 · Silver')
    await expect(table).toContainText('Kasun Perera')
    await expect(table.getByRole('link').first()).toHaveAttribute(
      'href',
      '/drivers/driver-1',
    )
    await page
      .getByPlaceholder('Search vehicle, plate, or driver...')
      .fill('WPCAB4521')
    await expect(table.locator('tbody tr')).toHaveCount(1)
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(
      page.getByText('No vehicles found.', { exact: true }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Previous', exact: true }),
    ).toBeEnabled()
    await expect(
      page.getByRole('button', { name: 'Next', exact: true }),
    ).toBeDisabled()
  })
test('vehicles display forbidden errors and allow retry', async ({ page }) => {
  await mockKeycloak(page)
  let forbidden = true
  await page.route(endpoint, (route) =>
    forbidden
      ? route.fulfill({ status: 403, body: 'Forbidden' })
      : route.fulfill({ json: { vehicles: [], limit: 20, offset: 0 } }),
  )
  await page.goto('/vehicles')
  await expect(page.getByRole('alert')).toContainText(
    'permission to view vehicles',
  )
  forbidden = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(
    page.getByText('No vehicles found.', { exact: true }),
  ).toBeVisible()
})
