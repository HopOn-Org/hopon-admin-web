import { test, expect } from './fixtures'
import { mockKeycloak } from './keycloak-mock'

const superAdminTest = test.extend<{ authenticated: void }>({
  authenticated: [
    async ({ page }, use) => {
      await mockKeycloak(page, { roles: ['SUPER_ADMIN'] })
      await use()
    },
    { auto: true },
  ],
})

const url = '**/identity-api/api/v1/admin/users**'
const user = {
  keycloak_user_id: 'admin-user-1',
  username: 'admin.one',
  first_name: 'Admin',
  last_name: 'One',
  email: 'admin.one@example.com',
  status: 'ACTIVE',
}

test('sidebar opens live admin list with Bearer authentication and server pagination', async ({
  page,
}) => {
  const requests: {
    limit: string | null
    offset: string | null
    authorization?: string
  }[] = []
  await page.route(url, async (route) => {
    const params = new URL(route.request().url()).searchParams
    requests.push({
      limit: params.get('limit'),
      offset: params.get('offset'),
      authorization: route.request().headers().authorization,
    })
    const rows =
      params.get('offset') === '0'
        ? Array.from({ length: 50 }, (_, index) => ({
            ...user,
            keycloak_user_id: `admin-${index}`,
            username: `admin.${index}`,
            first_name: `Administrator ${index}`,
          }))
        : [user]
    await route.fulfill({ json: rows })
  })
  await page.goto('/dashboard')
  await page
    .getByRole('navigation')
    .getByRole('link', { name: 'Manage admin users', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Manage admin users', exact: true }),
  ).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(50)
  expect(requests[0]).toMatchObject({ limit: '50', offset: '0' })
  expect(requests[0].authorization).toMatch(/^Bearer .+\.test-signature$/)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  expect(requests.at(-1)?.offset).toBe('50')
  await expect(page.getByText('Records 51–51 · Page 2')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Next', exact: true }),
  ).toBeDisabled()
  await page.getByRole('button', { name: 'Previous', exact: true }).click()
  await expect(page.locator('tbody tr')).toHaveCount(50)
  await page
    .getByRole('textbox', { name: 'Search this page...' })
    .fill('admin.49')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('tbody')).toContainText('admin.49')
})

test('admin list handles empty responses and retries a failed request', async ({
  page,
}) => {
  let attempts = 0
  await page.route(url, (route) => {
    attempts++
    return attempts === 1
      ? route.fulfill({ status: 503, json: { error: 'unavailable' } })
      : route.fulfill({ json: [] })
  })
  await page.goto('/admin-users')
  await expect(page.getByRole('alert')).toContainText(
    'Admin users could not be loaded',
  )
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(
    page.getByRole('heading', { name: 'No admin users found', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Next', exact: true }),
  ).toBeDisabled()
})

superAdminTest(
  'create admin submits authenticated user details and refreshes the list',
  async ({ page }) => {
    const created = {
      keycloak_user_id: 'admin-user-created',
      username: 'new.admin',
      first_name: 'New',
      last_name: 'Admin',
      email: 'new.admin@example.com',
      status: 'ACTIVE',
    }
    let submittedBody: Record<string, string> | undefined
    let authorization: string | undefined
    await page.route(url, async (route) => {
      if (route.request().method() === 'POST') {
        authorization = route.request().headers().authorization
        submittedBody = route.request().postDataJSON()
        await route.fulfill({ json: created })
        return
      }
      await route.fulfill({ json: submittedBody ? [created] : [] })
    })
    await page.goto('/admin-users')
    await page.getByRole('button', { name: 'Create admin' }).click()
    await page.getByLabel('Username').fill('new.admin')
    await page.getByLabel('Password').fill('secure-password')
    await page.getByLabel('First name').fill('New')
    await page.getByLabel('Last name').fill('Admin')
    await page.getByLabel('Email').fill('new.admin@example.com')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Create admin' })
      .click()
    await expect(page.getByRole('dialog')).not.toBeVisible()
    await expect(page.locator('tbody')).toContainText('new.admin')
    expect(authorization).toMatch(/^Bearer .+\.test-signature$/)
    expect(submittedBody).toEqual({
      username: 'new.admin',
      password: 'secure-password',
      first_name: 'New',
      last_name: 'Admin',
      email: 'new.admin@example.com',
    })
  },
)

superAdminTest(
  'create admin displays permission errors without closing the form',
  async ({ page }) => {
    await page.route(url, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 403, json: { error: 'forbidden' } })
        : route.fulfill({ json: [] }),
    )
    await page.goto('/admin-users')
    await page.getByRole('button', { name: 'Create admin' }).click()
    await page.getByLabel('Username').fill('new.admin')
    await page.getByLabel('Password').fill('secure-password')
    await page.getByLabel('First name').fill('New')
    await page.getByLabel('Last name').fill('Admin')
    await page.getByLabel('Email').fill('new.admin@example.com')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Create admin' })
      .click()
    await expect(page.getByRole('alert')).toHaveText(
      'You do not have permission to create admin users.',
    )
    await expect(page.getByRole('dialog')).toBeVisible()
  },
)

superAdminTest(
  'update admin submits editable fields to the selected user and refreshes the list',
  async ({ page }) => {
    const updated = {
      ...user,
      first_name: 'Updated',
      status: 'SUSPENDED',
    }
    const requests: {
      url: string
      authorization?: string
      body: unknown
    }[] = []
    await page.route(url, async (route) => {
      const request = route.request()
      if (request.method() === 'PUT') {
        requests.push({
          url: request.url(),
          authorization: request.headers().authorization,
          body: request.postDataJSON(),
        })
        await route.fulfill({ json: updated })
        return
      }
      await route.fulfill({ json: [requests.length ? updated : user] })
    })
    await page.goto('/admin-users')
    await page.getByRole('button', { name: 'Edit admin.one' }).click()
    await page.getByLabel('First name').fill('Updated')
    await page.getByLabel('Status').selectOption('SUSPENDED')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('dialog')).not.toBeVisible()
    await expect(page.locator('tbody')).toContainText('Updated One')
    await expect(page.locator('tbody')).toContainText('Suspended')
    expect(requests).toHaveLength(1)
    expect(requests[0].url).toContain('/api/v1/admin/users/admin-user-1')
    expect(requests[0].authorization).toMatch(/^Bearer .+\.test-signature$/)
    expect(requests[0].body).toEqual({
      first_name: 'Updated',
      last_name: 'One',
      status: 'SUSPENDED',
    })
  },
)

superAdminTest(
  'update admin keeps the edit form open when the service rejects the request',
  async ({ page }) => {
    await page.route(url, (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 403, json: { error: 'forbidden' } })
        : route.fulfill({ json: [user] }),
    )
    await page.goto('/admin-users')
    await page.getByRole('button', { name: 'Edit admin.one' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('alert')).toHaveText(
      'You do not have permission to update admin users.',
    )
    await expect(page.getByRole('dialog')).toBeVisible()
  },
)

test('ADMIN can view admin users but cannot create or edit them', async ({
  page,
}) => {
  await page.route(url, (route) => route.fulfill({ json: [user] }))
  await page.goto('/admin-users')
  await expect(page.locator('tbody')).toContainText('admin.one')
  await expect(
    page.getByRole('button', { name: 'Create admin', exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Edit admin.one', exact: true }),
  ).toHaveCount(0)
  await expect(page.getByRole('columnheader', { name: 'Actions' })).toHaveCount(
    0,
  )
})

test('admin list reports forbidden access without unlocking it or blocking other pages', async ({
  page,
}) => {
  await page.route(url, (route) =>
    route.fulfill({ status: 403, json: { error: 'forbidden' } }),
  )
  await page.goto('/admin-users')
  await expect(page.getByRole('alert')).toContainText(
    'You do not have permission to view admin users.',
  )
  await expect(page.getByRole('navigation')).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(0)
})

test('admin list rejects malformed data and expires a rejected session', async ({
  page,
}) => {
  await page.route(url, (route) => route.fulfill({ json: { users: [user] } }))
  await page.goto('/admin-users')
  await expect(page.getByRole('alert')).toContainText(
    'unexpected admin users response',
  )
  await page.route(url, (route) =>
    route.fulfill({ status: 401, json: { error: 'unauthorized' } }),
  )
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(
    page.getByRole('heading', { name: 'Your session has ended' }),
  ).toBeVisible()
})
