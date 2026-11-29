import { z } from 'zod'
import {
  expireSession,
  getAccessToken,
} from '../../lib/keycloak/authentication'
import { identityApiUrl } from '../../lib/keycloak/profile'
const vehicleSchema = z.object({
  id: z.string(),
  registration_number: z.string(),
  vehicle_type_id: z.number(),
  vehicle_type: z.string(),
  vehicle_type_name: z.string(),
  make: z.string().nullish(),
  model: z.string().nullish(),
  manufacture_year: z.number().nullish(),
  color: z.string().nullish(),
  verification_status: z.string(),
  driver: z
    .object({
      id: z.string(),
      first_name: z.string().nullish(),
      last_name: z.string().nullish(),
    })
    .nullable(),
})
const listSchema = z.object({
  vehicles: z.array(vehicleSchema),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
})
export type Vehicle = z.infer<typeof vehicleSchema>
export async function listVehicles(
  limit: number,
  offset: number,
  signal: AbortSignal,
) {
  const token = await getAccessToken()
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  })
  const response = await fetch(
    `${identityApiUrl}/api/v1/admin/vehicles?${params}`,
    {
      signal,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    },
  )
  if (response.status === 401) {
    await expireSession()
    throw new Error('Your session has ended. Sign in again.')
  }
  if (response.status === 403)
    throw new Error('You do not have permission to view vehicles.')
  if (!response.ok)
    throw new Error('Unable to load vehicles. Please try again.')
  const result = listSchema.safeParse(await response.json())
  if (!result.success)
    throw new Error('The Identity Service returned an unexpected vehicle list.')
  return result.data
}
