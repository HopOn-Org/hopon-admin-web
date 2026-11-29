import { test, expect } from '@playwright/test'
import { mockKeycloak } from './keycloak-mock'
const endpoint = /\/identity-api\/api\/v1\/admin\/drivers(?:[/?].*)?$/
const doc = (id: string, document_type: string) => ({
  id,
  document_type,
  verification_status: 'PENDING',
  expires_at: null,
})
function application() {
  return {
    user: {
      id: 'user-1',
      first_name: 'Nimal',
      last_name: 'Perera',
      email: 'nimal@example.com',
    },
    driver: {
      id: 'driver-1',
      license_number: 'LIC-7001',
      verification_status: 'PENDING',
    },
    documents: [doc('nic', 'NATIONAL_ID'), doc('license', 'DRIVING_LICENSE')],
    vehicles: [
      {
        id: 'vehicle-1',
        registration_number: 'CAB1234',
        verification_status: 'PENDING',
        documents: [
          doc('registration', 'REGISTRATION_CERTIFICATE'),
          doc('insurance', 'INSURANCE_CERTIFICATE'),
        ],
      },
    ],
    eligibility: {
      can_accept_rides: false,
      reasons: ['Application pending'],
      eligible_vehicle_ids: [] as string[],
    },
  }
}
for (const role of ['ADMIN', 'SUPER_ADMIN'])
  test(`${role} completes authenticated driver review workflow`, async ({
    page,
  }) => {
    await mockKeycloak(page, { roles: [role] })
    const app = application()
    const writes: string[] = []
    await page.route(endpoint, async (route) => {
      const req = route.request()
      const url = new URL(req.url())
      expect(req.headers().authorization).toMatch(/^Bearer /)
      if (url.pathname.endsWith('/content'))
        return route.fulfill({
          contentType: 'image/png',
          body: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
            'base64',
          ),
        })
      if (req.method() === 'POST') {
        writes.push(url.pathname)
        const body = req.postDataJSON()
        const match = url.pathname.match(/documents\/([^/]+)\/review$/)
        if (match) {
          const item = [...app.documents, ...app.vehicles[0].documents].find(
            (d) => d.id === match[1],
          )!
          item.verification_status = body.status
        } else if (url.pathname.includes('/vehicles/'))
          app.vehicles[0].verification_status = body.status
        else {
          app.driver.verification_status = body.status
          app.eligibility.can_accept_rides = body.status === 'APPROVED'
        }
        return route.fulfill({ json: app })
      }
      if (url.pathname.endsWith('/drivers')) {
        expect(url.searchParams.get('status')).toBe('PENDING')
        return route.fulfill({
          json: { drivers: [app.driver], limit: 20, offset: 0 },
        })
      }
      return route.fulfill({ json: app })
    })
    await page.goto('/drivers')
    await expect(page.getByRole('table')).toContainText('LIC-7001')
    await page.getByRole('link', { name: 'Review application' }).click()
    await expect(
      page.getByRole('button', { name: 'Approve driver', exact: true }),
    ).toBeDisabled()
    await page
      .getByRole('button', { name: 'View document', exact: true })
      .first()
      .click()
    await expect(page.getByRole('dialog').getByRole('img')).toBeVisible()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close dialog', exact: true })
      .click()
    for (let index = 0; index < 4; index++) {
      await page
        .getByRole('button', { name: 'Approve document', exact: true })
        .nth(index)
        .click()
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Approve document', exact: true })
        .click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    for (const name of ['Approve vehicle', 'Approve driver']) {
      await page.getByRole('button', { name, exact: true }).click()
      await page
        .getByRole('dialog')
        .getByRole('button', { name, exact: true })
        .click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    await expect(
      page.getByText('Can accept rides', { exact: true }),
    ).toBeVisible()
    await page
      .getByRole('button', { name: 'Suspend driver', exact: true })
      .click()
    await expect(
      page.getByRole('dialog').getByRole('button', { name: 'Suspend driver' }),
    ).toBeDisabled()
    await page
      .getByRole('textbox', { name: 'Reason' })
      .fill('Safety investigation')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Suspend driver' })
      .click()
    await expect(
      page.getByText('Cannot accept rides', { exact: true }),
    ).toBeVisible()
    expect(writes).toHaveLength(7)
    expect(writes[2]).toContain(
      '/vehicles/vehicle-1/documents/registration/review',
    )
  })
test('driver conflict keeps the review visible and displays the service error', async ({
  page,
}) => {
  await mockKeycloak(page)
  await page.route(endpoint, (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 409,
          json: { error: 'application_incomplete' },
        })
      : route.fulfill({ json: application() }),
  )
  await page.goto('/drivers/driver-1')
  await page.getByRole('button', { name: 'Reject driver', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Reason' })
    .fill('Incomplete identity')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Reject driver', exact: true })
    .click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'incomplete or has changed',
  )
})
