import { useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthentication } from '../auth/authentication-gate'
import { Badge, Card, PageHeading } from '../../components/shared/common'
import { Button } from '../../components/ui/button'
import {
  DriverApiError,
  getDriverApplication,
  listDrivers,
  reviewDriverApplication,
  type DriverDocument,
  type ReviewTarget,
} from './api'
import {
  dateLabel,
  documentLabel,
  DocumentViewer,
  ReviewDialog,
  ReviewMetadata,
  statusLabel,
  type DocumentSelection,
  type ReviewAction,
} from './review-components'

function Failure({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-5"
    >
      <p className="mb-3 text-sm text-red-700">{error.message}</p>
      <Button variant="outline" onClick={retry}>
        Try again
      </Button>
    </div>
  )
}
export function DriversPage() {
  const { user } = useAuthentication()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const rawStatus = (params.get('status') || 'PENDING').toUpperCase()
  const status = [
    'ALL',
    'PENDING',
    'APPROVED',
    'REJECTED',
    'SUSPENDED',
  ].includes(rawStatus)
    ? rawStatus
    : 'PENDING'
  const limit = params.get('limit') === '50' ? 50 : 20
  const rawOffset = Number(params.get('offset') || 0)
  const offset =
    Number.isSafeInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0
  const query = useQuery({
    queryKey: ['drivers', user?.subject, status, limit, offset],
    queryFn: ({ signal }) => listDrivers(status, limit, offset, signal),
    retry: false,
  })
  const navigate = (
    nextStatus: string,
    nextLimit: number,
    nextOffset: number,
  ) => {
    setSearch('')
    setParams({
      status: nextStatus,
      limit: String(nextLimit),
      offset: String(nextOffset),
    })
  }
  const rows =
    query.data?.drivers.filter((driver) =>
      `${driver.id} ${driver.user_id || ''} ${driver.license_number || ''}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    ) || []
  return (
    <>
      <PageHeading
        title="Drivers"
        description="Review driver applications, documents, vehicles, and ride eligibility."
        actions={
          <Button
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Refresh
          </Button>
        }
      />
      <Card>
        <div className="flex flex-wrap gap-4 border-b border-slate-200 p-5">
          <label className="text-sm">
            Review status
            <select
              aria-label="Review status"
              className="input mt-2"
              value={status}
              onChange={(e) => navigate(e.target.value, limit, 0)}
            >
              {['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'ALL'].map(
                (value) => (
                  <option key={value} value={value}>
                    {statusLabel(value)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="text-sm">
            Search this page
            <input
              className="input mt-2"
              placeholder="Driver ID, user ID or license"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label className="text-sm">
            Page size
            <select
              className="input mt-2"
              value={limit}
              onChange={(e) => navigate(status, Number(e.target.value), 0)}
            >
              <option value="20">20</option>
              <option value="50">50</option>
            </select>
          </label>
        </div>
        {query.isPending ? (
          <p role="status" className="p-8">
            Loading drivers...
          </p>
        ) : query.error ? (
          <div className="p-5">
            <Failure error={query.error} retry={() => void query.refetch()} />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    {[
                      'Driver ID',
                      'License',
                      'Status',
                      'License expiry',
                      'Submitted',
                      'Application',
                    ].map((label) => (
                      <th className="px-5 py-4 font-medium" key={label}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((driver) => (
                    <tr key={driver.id} className="border-t border-slate-100">
                      <td className="max-w-64 break-all px-5 py-4">
                        {driver.id}
                        {driver.user_id && (
                          <p className="mt-1 text-xs text-slate-500">
                            User: {driver.user_id}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        {driver.license_number || 'Not provided'}
                      </td>
                      <td className="px-5 py-4">
                        <Badge>{statusLabel(driver.verification_status)}</Badge>
                      </td>
                      <td className="px-5 py-4">
                        {dateLabel(driver.license_expiry)}
                      </td>
                      <td className="px-5 py-4">
                        {dateLabel(driver.submitted_at)}
                      </td>
                      <td className="px-5 py-4">
                        <Link
                          className="font-medium text-brand-600"
                          to={`/drivers/${encodeURIComponent(driver.id)}`}
                        >
                          Review application
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && (
                <p className="p-10 text-center text-sm text-slate-500">
                  {search
                    ? 'No matching drivers on this page.'
                    : 'No driver applications found.'}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 p-5 text-sm">
              <span>
                {query.data?.drivers.length || 0} applications returned · Offset{' '}
                {offset}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={!offset}
                  onClick={() =>
                    navigate(status, limit, Math.max(0, offset - limit))
                  }
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={query.data?.drivers.length !== limit}
                  onClick={() => navigate(status, limit, offset + limit)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </>
  )
}
const requiredApproved = (documents: DriverDocument[], required: string[]) =>
  required.every((type) =>
    documents.some(
      (doc) =>
        doc.document_type === type && doc.verification_status === 'APPROVED',
    ),
  )
export function DriverDetailPage() {
  const { id = '' } = useParams()
  const { user } = useAuthentication()
  const client = useQueryClient()
  const key = ['driver-application', user?.subject, id]
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getDriverApplication(id, signal),
    retry: false,
  })
  const [action, setAction] = useState<ReviewAction | null>(null)
  const [selection, setSelection] = useState<DocumentSelection | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  function open(
    target: ReviewTarget,
    title: string,
    status: ReviewAction['status'],
  ) {
    setError(null)
    setAction({ target, title, status })
  }
  async function submit(reason: string) {
    if (!action || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError(null)
    try {
      const updated = await reviewDriverApplication(
        id,
        action.target,
        action.status,
        reason,
      )
      client.setQueryData(key, updated)
      void client.invalidateQueries({ queryKey: ['drivers', user?.subject] })
      setAction(null)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Unable to save this review.',
      )
      if (cause instanceof DriverApiError && cause.status === 409)
        void query.refetch()
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  function documents(items: DriverDocument[], vehicleId?: string) {
    return items.length ? (
      items.map((doc) => {
        const target: DocumentSelection['target'] = vehicleId
          ? { kind: 'vehicle-document', vehicleId, documentId: doc.id }
          : { kind: 'driver-document', documentId: doc.id }
        return (
          <div key={doc.id} className="border-t border-slate-100 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-medium">
                  {documentLabel(doc.document_type)}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Expires: {dateLabel(doc.expires_at)}
                </p>
                <ReviewMetadata item={doc} />
              </div>
              <Badge>{statusLabel(doc.verification_status)}</Badge>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => setSelection({ document: doc, target })}
              >
                View document
              </Button>
              <Button
                disabled={busy || doc.verification_status === 'APPROVED'}
                onClick={() =>
                  open(target, documentLabel(doc.document_type), 'APPROVED')
                }
              >
                Approve document
              </Button>
              <Button
                variant="outline"
                disabled={busy || doc.verification_status === 'REJECTED'}
                onClick={() =>
                  open(target, documentLabel(doc.document_type), 'REJECTED')
                }
              >
                Reject document
              </Button>
            </div>
          </div>
        )
      })
    ) : (
      <p className="py-5 text-sm text-slate-500">No documents submitted.</p>
    )
  }
  const app = query.data
  return (
    <>
      <Link to="/drivers" className="mb-5 inline-block text-sm text-brand-600">
        ← Back to drivers
      </Link>
      <PageHeading
        title="Driver profile"
        description="Review the application and approve each required document before approving vehicles and the driver."
        actions={
          <Button
            variant="outline"
            disabled={query.isFetching || busy}
            onClick={() => void query.refetch()}
          >
            Refresh
          </Button>
        }
      />
      {query.isPending ? (
        <p role="status">Loading driver application...</p>
      ) : query.error ? (
        <Failure error={query.error} retry={() => void query.refetch()} />
      ) : (
        app && (
          <div className="space-y-6">
            <Card className="p-5">
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold">
                    {[app.user.first_name, app.user.last_name]
                      .filter(Boolean)
                      .join(' ') || 'Driver application'}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {app.user.email || 'Email not provided'}
                  </p>
                  {app.user.phone_number && (
                    <p className="text-sm text-slate-500">
                      {app.user.phone_number}
                    </p>
                  )}
                </div>
                <Badge>{statusLabel(app.driver.verification_status)}</Badge>
              </div>
              <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
                {Object.entries({
                  'Driver ID': app.driver.id,
                  'User ID': app.user.id,
                  'License number': app.driver.license_number || 'Not provided',
                  'License expiry': dateLabel(app.driver.license_expiry),
                  Submitted: dateLabel(app.driver.submitted_at),
                  'Onboarding status': app.onboarding_status
                    ? statusLabel(app.onboarding_status)
                    : 'Not provided',
                }).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-slate-500">{label}</dt>
                    <dd className="mt-1 break-all">{value}</dd>
                  </div>
                ))}
              </dl>
              <ReviewMetadata item={app.driver} />
              <div className="mt-5 flex flex-wrap gap-2">
                <Button
                  disabled={
                    busy ||
                    app.driver.verification_status === 'APPROVED' ||
                    !requiredApproved(app.documents, [
                      'NATIONAL_ID',
                      'DRIVING_LICENSE',
                    ]) ||
                    !app.vehicles.some(
                      (v) => v.verification_status === 'APPROVED',
                    )
                  }
                  onClick={() =>
                    open({ kind: 'driver' }, 'driver application', 'APPROVED')
                  }
                >
                  Approve driver
                </Button>
                <Button
                  variant="outline"
                  disabled={
                    busy || app.driver.verification_status === 'REJECTED'
                  }
                  onClick={() =>
                    open({ kind: 'driver' }, 'driver application', 'REJECTED')
                  }
                >
                  Reject driver
                </Button>
                <Button
                  variant="destructive"
                  disabled={
                    busy || app.driver.verification_status !== 'APPROVED'
                  }
                  onClick={() =>
                    open({ kind: 'driver' }, 'driver application', 'SUSPENDED')
                  }
                >
                  Suspend driver
                </Button>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Driver approval requires approved identity and license
                documents, and at least one approved vehicle. The service
                validates final eligibility.
              </p>
            </Card>
            <Card className="p-5">
              <h2 className="text-lg font-semibold">Ride eligibility</h2>
              <p className="mt-3 font-medium">
                {app.eligibility.can_accept_rides
                  ? 'Can accept rides'
                  : 'Cannot accept rides'}
              </p>
              <ul className="mt-2 list-inside list-disc text-sm text-slate-500">
                {app.eligibility.reasons.map((reason, index) => (
                  <li key={index}>{reason}</li>
                ))}
              </ul>
              <p className="mt-3 break-all text-sm text-slate-500">
                Eligible vehicle IDs:{' '}
                {app.eligibility.eligible_vehicle_ids.join(', ') || 'None'}
              </p>
            </Card>
            <Card className="p-5">
              <h2 className="mb-3 text-lg font-semibold">Driver documents</h2>
              {documents(app.documents)}
            </Card>
            <h2 className="text-xl font-semibold">Vehicles</h2>
            {!app.vehicles.length && (
              <Card className="p-5">No vehicles submitted.</Card>
            )}
            {app.vehicles.map((vehicle) => (
              <Card className="p-5" key={vehicle.id}>
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">
                      {vehicle.registration_number || 'Vehicle'}
                    </h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {[
                        vehicle.make,
                        vehicle.model,
                        vehicle.manufacture_year,
                        vehicle.color,
                        vehicle.vehicle_type,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <p className="mt-1 break-all text-xs text-slate-500">
                      {vehicle.id}
                    </p>
                    <ReviewMetadata item={vehicle} />
                  </div>
                  <Badge>{statusLabel(vehicle.verification_status)}</Badge>
                </div>
                <div className="my-4 flex gap-2">
                  <Button
                    disabled={
                      busy ||
                      vehicle.verification_status === 'APPROVED' ||
                      !requiredApproved(vehicle.documents, [
                        'REGISTRATION_CERTIFICATE',
                        'INSURANCE_CERTIFICATE',
                      ])
                    }
                    onClick={() =>
                      open(
                        { kind: 'vehicle', vehicleId: vehicle.id },
                        vehicle.registration_number || 'vehicle',
                        'APPROVED',
                      )
                    }
                  >
                    Approve vehicle
                  </Button>
                  <Button
                    variant="outline"
                    disabled={
                      busy || vehicle.verification_status === 'REJECTED'
                    }
                    onClick={() =>
                      open(
                        { kind: 'vehicle', vehicleId: vehicle.id },
                        vehicle.registration_number || 'vehicle',
                        'REJECTED',
                      )
                    }
                  >
                    Reject vehicle
                  </Button>
                </div>
                <p className="mb-3 text-xs text-slate-500">
                  Vehicle approval requires approved registration and insurance
                  documents.
                </p>
                {documents(vehicle.documents, vehicle.id)}
              </Card>
            ))}
          </div>
        )
      )}
      {action && (
        <ReviewDialog
          key={`${action.target.kind}-${action.title}-${action.status}`}
          action={action}
          busy={busy}
          error={error}
          onClose={() => {
            if (!busy) setAction(null)
          }}
          onSubmit={(reason) => void submit(reason)}
        />
      )}
      {selection && (
        <DocumentViewer
          driverId={id}
          selection={selection}
          onClose={() => setSelection(null)}
        />
      )}
    </>
  )
}
