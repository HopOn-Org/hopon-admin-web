import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuthentication } from '../auth/authentication-gate'
import {
  Badge,
  Card,
  PageHeading,
  SearchInput,
  ExportButton,
} from '../../components/shared/common'
import { Button } from '../../components/ui/button'
import { statusLabel } from '../drivers/review-components'
import { listVehicles } from './api'

export function VehiclesPage() {
  const { user } = useAuthentication()
  const [params, setParams] = useSearchParams()
  const limit = params.get('limit') === '50' ? 50 : 20
  const value = Number(params.get('offset') || 0)
  const offset = Number.isSafeInteger(value) && value >= 0 ? value : 0
  const [search, setSearch] = useState('')
  const [type, setType] = useState('ALL')
  const [status, setStatus] = useState('ALL')
  const query = useQuery({
    queryKey: ['vehicles', user?.subject, limit, offset],
    queryFn: ({ signal }) => listVehicles(limit, offset, signal),
    retry: false,
  })
  const vehicles = query.data?.vehicles || []
  const rows = vehicles.filter(
    (v) =>
      `${v.registration_number} ${v.make || ''} ${v.model || ''} ${v.driver?.first_name || ''} ${v.driver?.last_name || ''}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (type === 'ALL' || v.vehicle_type === type) &&
      (status === 'ALL' || v.verification_status === status),
  )
  function navigate(nextLimit: number, nextOffset: number) {
    setSearch('')
    setType('ALL')
    setStatus('ALL')
    setParams({ limit: String(nextLimit), offset: String(nextOffset) })
  }
  return (
    <>
      <PageHeading
        title="Vehicles"
        description="View registered vehicles and their drivers. Search and filters apply to the current page."
        actions={
          <>
            <Button
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              Refresh
            </Button>
            <ExportButton
              filename="hopon-vehicles-page.csv"
              rows={rows.map((v) => ({
                Registration: v.registration_number,
                Type: v.vehicle_type_name,
                Make: v.make || '',
                Model: v.model || '',
                Year: v.manufacture_year || '',
                Color: v.color || '',
                Driver: [v.driver?.first_name, v.driver?.last_name]
                  .filter(Boolean)
                  .join(' '),
                Verification: v.verification_status,
              }))}
            />
          </>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-3 p-5">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search vehicle, plate, or driver..."
          />
          <select
            aria-label="Vehicle verification"
            className="select"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="ALL">All verification</option>
            {['APPROVED', 'PENDING', 'REJECTED', 'SUSPENDED'].map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
          <select
            aria-label="Vehicle category"
            className="select"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="ALL">All types on this page</option>
            {Array.from(
              new Map(
                vehicles.map((v) => [v.vehicle_type, v.vehicle_type_name]),
              ),
            ).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Page size"
            className="select"
            value={limit}
            onChange={(e) => navigate(Number(e.target.value), 0)}
          >
            <option value="20">20 per page</option>
            <option value="50">50 per page</option>
          </select>
        </div>
        {query.isPending ? (
          <p role="status" className="p-8">
            Loading vehicles...
          </p>
        ) : query.error ? (
          <div role="alert" className="p-5">
            <p className="mb-4 text-sm text-red-700">{query.error.message}</p>
            <Button variant="outline" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table aria-label="Vehicles" className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    {[
                      'Vehicle',
                      'Registration number',
                      'Type',
                      'Registered driver',
                      'Verification',
                    ].map((label) => (
                      <th className="px-5 py-4 font-medium" key={label}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((v) => (
                    <tr key={v.id} className="border-t border-slate-100">
                      <td className="px-5 py-4">
                        <p className="font-medium">
                          {[v.make, v.model].filter(Boolean).join(' ') ||
                            'Not provided'}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {[v.manufacture_year, v.color]
                            .filter(Boolean)
                            .join(' · ') || 'Year and color not provided'}
                        </p>
                      </td>
                      <td className="px-5 py-4 font-mono">
                        {v.registration_number}
                      </td>
                      <td className="px-5 py-4">
                        {v.vehicle_type_name || v.vehicle_type}
                      </td>
                      <td className="px-5 py-4">
                        {v.driver ? (
                          <Link
                            className="font-medium text-brand-600"
                            to={`/drivers/${encodeURIComponent(v.driver.id)}`}
                          >
                            {[v.driver.first_name, v.driver.last_name]
                              .filter(Boolean)
                              .join(' ') || 'View driver'}
                          </Link>
                        ) : (
                          'Not assigned'
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <Badge>{statusLabel(v.verification_status)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && (
                <p className="p-10 text-center text-sm text-slate-500">
                  {vehicles.length
                    ? 'No matching vehicles on this page.'
                    : 'No vehicles found.'}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 p-5 text-sm">
              <span>
                {vehicles.length} vehicles returned · Offset {offset}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={!offset}
                  onClick={() => navigate(limit, Math.max(0, offset - limit))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={vehicles.length !== query.data?.limit}
                  onClick={() => navigate(limit, offset + limit)}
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
