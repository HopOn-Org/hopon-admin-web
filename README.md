# HopOn Admin Web

A responsive frontend operations workspace built with React, TypeScript, Vite, and Tailwind CSS. Driver applications, administrator accounts, and vehicle types use the Identity Service. Other fleet and business screens use fictional sample data. Administrator sign-in uses Keycloak, and the signed-in profile is loaded from the Identity Service. Map and payment services are not connected.

## Run locally

Requires Node.js 22.12+ and npm.

```sh
npm install
npm run dev
```

Application URL: https://hopon-admin-web.vercel.app/. Use this deployment for Keycloak sign-in. The development command above runs a local server; it does not publish to Vercel.

```sh
npm run build      # TypeScript check and production build
npm run preview    # Serve the production build
npm test           # Browser workflow tests using installed Google Chrome
npm run test:ui    # Interactive Playwright runner
npm run lint       # Oxlint
npm run format     # Prettier
```

Playwright uses installed Google Chrome. It starts a local Vite server or reuses one already running on port 5187. For another browser, update `channel` in `playwright.config.ts` and install that browser as needed.

## Included screens

| Route                     | Functionality                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------ |
| `/dashboard`              | Summary cards, illustrative ride/revenue trends, fleet map, recent rides, applications, activity       |
| `/passengers`             | Search, status/verification filters, sorting, pagination, CSV export                                   |
| `/passengers/:id`         | Profile, sample trips, suspend/reactivate with a reason                                                |
| `/drivers`                | Live applications, server status filter, page search, limit/offset pagination                          |
| `/drivers/:id`            | Live application, authenticated document preview/download, document/vehicle/driver reviews, suspension |
| `/vehicles`               | Live vehicles, page search/filters, server pagination, driver profiles, page CSV export                |
| `/live-map`               | Illustrated Colombo map, clickable markers, zoom, availability/type/area filters, driver focus         |
| `/rides` and `/rides/:id` | Searchable journeys, filters, people, route illustration, timeline, fare details                       |
| `/payments`               | Cash/card transactions, search, filters, transaction details, CSV export                               |
| `/reports`                | Date-based revenue/ride charts, vehicle/payment breakdowns, CSV report                                 |
| `/audit-logs`             | Action history, search, category filters, detail dialogs, CSV export                                   |
| `/notifications`          | Read/unread notifications and links to related screens                                                 |
| `/settings`               | Read-only Identity Service profile, session claims, preferences, reset demo data                       |

The app requires Keycloak sign-in and an ADMIN or SUPER_ADMIN realm role before rendering the workspace. Read [Keycloak setup](keycloak/SETUP.md) to configure the public SPA client, allowed redirect/origin settings, and administrator MFA. The default auth server is https://hopon-auth.duckdns.org (realm hopon, client hopon-admin-web).

## Local behavior

- Zustand persists sample records and preferences under `hopon-admin-demo` in browser local storage.
- Passenger account changes create local demo audit entries. Driver reviews use the Identity Service.
- The simulated map uses sample drivers and does not reflect live driver review decisions.
- Restore original records through **Settings → Reset demo**, including preferences, notifications, and audit entries.
- Map and route illustrations are local SVGs. They do not use Google Maps or require an API key.
- Dashboard historical trends and comparisons are illustrative. Reports and table totals use sample ride records. Reporting dates are fixed to November 24–26, 2026. Audit timestamps use the current action time and display in Asia/Colombo.
- Notification preferences are stored locally; no messages are sent.

## Frontend structure

```text
src/
  app/layouts/        Sidebar, header, global search, notification panel
  components/ui/     Radix/Slot-based button and accessible dialog primitives
  components/shared/ Tables, confirmations, badges, exports, toasts
  data/              Typed sample records and illustrative metrics
  features/          Feature pages and local workflows
  lib/               Keycloak authentication, persistent demo state, utilities
  types/             Shared domain types
```

React Router handles SPA navigation. Recharts renders charts, TanStack Table handles client-side sorting/pagination, and React Hook Form + Zod validate settings. TanStack Query's provider is available for future integration; there are no query functions or API clients. Pages load on demand.

For Vercel, build with `npm run build` and serve `dist/`. The included `vercel.json` provides the SPA fallback for deep links and authentication callbacks, and rewrites Identity Service API paths. No backend code is included.

## Admin user directory

`/admin-users` is available from **Manage admin users** in the sidebar. It requests `GET /api/v1/admin/users?limit=50&offset=0` using the current Keycloak Bearer token through the existing Identity Service proxy. It displays the name, username, email, status, and Keycloak user ID returned by the service. Users with the `ADMIN` role can view the directory; only `SUPER_ADMIN` users see controls to create admin accounts or edit an account's first name, last name, and status. Create requests use `POST /api/v1/admin/users`; updates use `PUT /api/v1/admin/users/{keycloak_user_id}`. Vercel proxies both collection and item paths to the Identity Service.

Pagination uses server limit/offset values. The API supplies an array without a total, so Next is enabled when the returned page is full. Search and CSV export apply only to the current page. Refresh, empty results, permission denial, malformed responses, and request errors have dedicated UI states. A 401 expires the local session. No delete or role-assignment endpoint is called.

Both admitted frontend roles can navigate to the page; the Identity Service independently determines permission and can return 403. Redeploy Vercel to apply the admin user collection and item path rewrites. No pasted example tokens are used.

## Vehicle type management

**Vehicle types** in the sidebar opens `/vehicle-types` for both ADMIN and SUPER_ADMIN. The page calls the existing Identity Service endpoints using the current refreshed Keycloak token:

- `GET /api/v1/admin/vehicle-types` lists all categories.
- `POST /api/v1/admin/vehicle-types` creates a type with `{ code, name }`.
- `PUT /api/v1/admin/vehicle-types/:id` updates the selected type with `{ code, name }`.

Add/edit dialogs validate required fields and uppercase codes, retain input after errors, and prevent repeated submissions while saving. Saved data updates the list and triggers a server refresh. Search applies to the returned list. No deletion or local demo fallback is provided. The backend independently enforces authorization.

Vite's existing proxy handles development requests. Redeploy Vercel to enable the new collection/item rewrites in `vercel.json`. The upstream remains `https://hopon-identity-service-183823945736.asia-south1.run.app`. Browser workflow tests mock the server; they do not create real vehicle types.

## Driver application review

Both ADMIN and SUPER_ADMIN can list and review driver applications. Requests refresh the current Keycloak access token and send it in the Authorization header. `/identity-api/api/v1/admin/drivers` proxies to `https://hopon-identity-service-183823945736.asia-south1.run.app/api/v1/admin/drivers` in Vite and Vercel, including nested document-content and review routes. Redeploy to Vercel to apply these proxy routes.

Approve identity and driving-license documents, approve vehicle registration and insurance documents, approve a vehicle, then approve the driver. Rejection and suspension require a reason. Every successful review replaces the displayed application with the service response; incomplete-application conflicts refresh the application. Ride eligibility is displayed from the service response. Driver reviews are recorded by the service, not the local demo audit log.

`tests/drivers.spec.ts` checks both roles, authenticated image retrieval, document/vehicle/driver approval, suspension, and conflict handling using mocked service responses. No live driver records are modified by these tests.

Vehicles use authenticated GET /api/v1/admin/vehicles with limit/offset pagination through the Identity Service proxy. ADMIN and SUPER_ADMIN can view the page. Search, category/verification filters, and CSV export apply to the loaded page. tests/vehicles.spec.ts covers both roles, pagination, and forbidden/retry states with mocked APIs.
