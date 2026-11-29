import { z } from 'zod'
import {
  expireSession,
  getAccessToken,
} from '../../lib/keycloak/authentication'
import { identityApiUrl } from '../../lib/keycloak/profile'

const reviewMetadata = {
  verification_status: z.string(),
  reviewed_by: z.string().nullish(),
  reviewed_at: z.string().nullish(),
  rejection_reason: z.string().nullish(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
}
const driverSchema = z.object({
  id: z.string().min(1),
  user_id: z.string().nullish(),
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  license_number: z.string().nullish(),
  license_expiry: z.string().nullish(),
  submitted_at: z.string().nullish(),
  ...reviewMetadata,
})
const documentSchema = z.object({
  id: z.string().min(1),
  document_type: z.string(),
  expires_at: z.string().nullish(),
  ...reviewMetadata,
})
const vehicleSchema = z.object({
  id: z.string().min(1),
  driver_id: z.string().nullish(),
  registration_number: z.string().nullish(),
  vehicle_type: z.string().nullish(),
  make: z.string().nullish(),
  model: z.string().nullish(),
  manufacture_year: z.number().nullish(),
  color: z.string().nullish(),
  ...reviewMetadata,
  documents: z.array(documentSchema),
})
const applicationSchema = z.object({
  user: z.object({
    id: z.string(),
    first_name: z.string().nullish(),
    last_name: z.string().nullish(),
    email: z.string().nullish(),
    phone_number: z.string().nullish(),
  }),
  driver: driverSchema,
  onboarding_status: z.string().nullish(),
  documents: z.array(documentSchema),
  vehicles: z.array(vehicleSchema),
  eligibility: z.object({
    can_accept_rides: z.boolean(),
    reasons: z.array(z.string()),
    eligible_vehicle_ids: z.array(z.string()),
  }),
})
const listSchema = z.object({
  drivers: z.array(driverSchema),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
})
export type DriverRecord = z.infer<typeof driverSchema>
export type DriverDocument = z.infer<typeof documentSchema>
export type DriverVehicle = z.infer<typeof vehicleSchema>
export type DriverApplication = z.infer<typeof applicationSchema>
export type ReviewStatus = 'APPROVED' | 'REJECTED' | 'SUSPENDED'
export type ReviewTarget =
  | { kind: 'driver' }
  | { kind: 'vehicle'; vehicleId: string }
  | { kind: 'driver-document'; documentId: string }
  | { kind: 'vehicle-document'; vehicleId: string; documentId: string }
export class DriverApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}
const encode = encodeURIComponent
function pathFor(target: ReviewTarget): string {
  switch (target.kind) {
    case 'driver':
      return ''
    case 'vehicle':
      return `/vehicles/${encode(target.vehicleId)}`
    case 'driver-document':
      return `/documents/${encode(target.documentId)}`
    case 'vehicle-document':
      return `/vehicles/${encode(target.vehicleId)}/documents/${encode(target.documentId)}`
  }
}
async function request(
  path: string,
  signal?: AbortSignal,
  review?: { status: ReviewStatus; reason?: string },
) {
  const token = await getAccessToken()
  const response = await fetch(
    `${identityApiUrl}/api/v1/admin/drivers${path}`,
    {
      method: review ? 'POST' : 'GET',
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: path.endsWith('/content')
          ? 'application/pdf,image/*,application/octet-stream'
          : 'application/json',
        ...(review ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(review ? { body: JSON.stringify(review) } : {}),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    },
  )
  if (response.status === 401) {
    await expireSession()
    throw new DriverApiError('Your session has ended. Sign in again.', 401)
  }
  if (response.status === 403)
    throw new DriverApiError(
      'You do not have permission to access or review this driver application.',
      403,
    )
  if (response.status === 404)
    throw new DriverApiError(
      'The requested driver, vehicle, or document was not found. Refresh the application.',
      404,
    )
  if (response.status === 409)
    throw new DriverApiError(
      'The application is incomplete or has changed. Review the latest documents and vehicle approvals, then try again.',
      409,
    )
  if (response.status === 400 || response.status === 422)
    throw new DriverApiError(
      'The service did not accept this review. Check the selected status and reason.',
      response.status,
    )
  if (!response.ok)
    throw new DriverApiError(
      'The Identity Service could not complete this request. Please try again.',
      response.status,
    )
  return response
}
async function json(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    throw new Error(
      'The Identity Service returned an invalid response. Refresh before retrying a review.',
    )
  }
}
export async function listDrivers(
  status: string,
  limit: number,
  offset: number,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  })
  if (status !== 'ALL') params.set('status', status)
  const parsed = listSchema.safeParse(
    await json(await request(`?${params}`, signal)),
  )
  if (!parsed.success)
    throw new Error('The Identity Service returned an unexpected driver list.')
  return parsed.data
}
export async function getDriverApplication(
  id: string,
  signal: AbortSignal,
): Promise<DriverApplication> {
  const parsed = applicationSchema.safeParse(
    await json(await request(`/${encode(id)}`, signal)),
  )
  if (!parsed.success || parsed.data.driver.id !== id)
    throw new Error(
      'The Identity Service returned an unexpected driver application.',
    )
  return parsed.data
}
export async function reviewDriverApplication(
  id: string,
  target: ReviewTarget,
  status: ReviewStatus,
  reason: string,
): Promise<DriverApplication> {
  if (status !== 'APPROVED' && !reason.trim())
    throw new Error('Enter a reason for this decision.')
  if (status === 'SUSPENDED' && target.kind !== 'driver')
    throw new Error('Suspension applies to the driver only.')
  const parsed = applicationSchema.safeParse(
    await json(
      await request(`/${encode(id)}${pathFor(target)}/review`, undefined, {
        status,
        ...(status !== 'APPROVED' ? { reason: reason.trim() } : {}),
      }),
    ),
  )
  if (!parsed.success || parsed.data.driver.id !== id)
    throw new Error(
      'The review succeeded, but its response could not be read. Refresh the application before trying again.',
    )
  return parsed.data
}
export async function getDriverDocument(
  id: string,
  target: Extract<
    ReviewTarget,
    { kind: 'driver-document' | 'vehicle-document' }
  >,
  signal: AbortSignal,
) {
  return (
    await request(`/${encode(id)}${pathFor(target)}/content`, signal)
  ).blob()
}
