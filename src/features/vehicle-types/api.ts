import { z } from 'zod'
import {
  expireSession,
  getAccessToken,
} from '../../lib/keycloak/authentication'
import { identityApiUrl } from '../../lib/keycloak/profile'

const vehicleTypeSchema = z.object({
  id: z.number().int().positive(),
  code: z.string(),
  name: z.string(),
})
export type VehicleType = z.infer<typeof vehicleTypeSchema>
export const vehicleTypeFormSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Enter a code.')
    .regex(
      /^[A-Z][A-Z0-9_]*$/,
      'Use uppercase letters, numbers, and underscores; start with a letter.',
    ),
  name: z.string().trim().min(1, 'Enter a name.'),
})
export type VehicleTypeInput = z.infer<typeof vehicleTypeFormSchema>

async function request(
  path: string,
  method: 'GET' | 'POST' | 'PUT',
  body?: VehicleTypeInput,
  signal?: AbortSignal,
) {
  const token = await getAccessToken()
  const response = await fetch(
    `${identityApiUrl}/api/v1/admin/vehicle-types${path}`,
    {
      method,
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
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
    throw new Error('You do not have permission to manage vehicle types.')
  if (response.status === 409)
    throw new Error('A vehicle type with this code already exists.')
  if (response.status === 404)
    throw new Error('This vehicle type no longer exists. Refresh the list.')
  if (response.status === 400 || response.status === 422)
    throw new Error(
      'The service did not accept these details. Check the code and name.',
    )
  if (!response.ok)
    throw new Error('The request could not be completed. Please try again.')
  try {
    return (await response.json()) as unknown
  } catch {
    throw new Error('The Identity Service returned an invalid response.')
  }
}
export async function getVehicleTypes(
  signal: AbortSignal,
): Promise<VehicleType[]> {
  const result = z
    .array(vehicleTypeSchema)
    .safeParse(await request('', 'GET', undefined, signal))
  if (!result.success)
    throw new Error(
      'The Identity Service returned an unexpected vehicle types response.',
    )
  return result.data
}
export async function saveVehicleType(
  input: VehicleTypeInput,
  id?: number,
): Promise<VehicleType> {
  const result = vehicleTypeSchema.safeParse(
    await request(
      id === undefined ? '' : `/${id}`,
      id === undefined ? 'POST' : 'PUT',
      vehicleTypeFormSchema.parse(input),
    ),
  )
  if (!result.success)
    throw new Error(
      'The request succeeded, but its response could not be read. Refresh the list before trying again.',
    )
  return result.data
}
