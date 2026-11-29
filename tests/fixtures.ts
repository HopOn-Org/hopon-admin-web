import { test as base } from '@playwright/test'
import { mockKeycloak } from './keycloak-mock'

export const test = base.extend<{ authenticated: void }>({
  authenticated: [
    async ({ page }, use) => {
      await mockKeycloak(page)
      await page.route(
        /\/identity-api\/api\/v1\/admin\/drivers(?:[/?].*)?$/,
        (route) => route.fulfill({ status: 404, json: { error: 'not_found' } }),
      )
      await use()
    },
    { auto: true },
  ],
})
export { expect } from '@playwright/test'
