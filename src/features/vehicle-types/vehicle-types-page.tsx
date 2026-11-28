import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, CarFront, Pencil, Plus, RefreshCw } from 'lucide-react'
import { useAuthentication } from '../auth/authentication-gate'
import {
  Card,
  EmptyState,
  PageHeading,
  SearchInput,
} from '../../components/shared/common'
import { Button } from '../../components/ui/button'
import { Dialog } from '../../components/ui/dialog'
import { useUI } from '../../lib/store'
import {
  getVehicleTypes,
  saveVehicleType,
  vehicleTypeFormSchema,
  type VehicleType,
  type VehicleTypeInput,
} from './api'

function VehicleTypeForm({
  editing,
  onSaved,
  onClose,
  onBusyChange,
}: {
  editing: VehicleType | null
  onSaved: (value: VehicleType) => void
  onClose: () => void
  onBusyChange: (busy: boolean) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<VehicleTypeInput>({
    resolver: zodResolver(vehicleTypeFormSchema),
    defaultValues: { code: editing?.code ?? '', name: editing?.name ?? '' },
  })
  return (
    <form
      onSubmit={handleSubmit(async (values) => {
        if (inFlight.current) return
        inFlight.current = true
        onBusyChange(true)
        setError(null)
        try {
          onSaved(await saveVehicleType(values, editing?.id))
        } catch (reason) {
          setError(
            reason instanceof Error
              ? reason.message
              : 'Unable to save the vehicle type. Please try again.',
          )
        } finally {
          inFlight.current = false
          onBusyChange(false)
        }
      })}
      noValidate
    >
      <fieldset disabled={isSubmitting} className="space-y-5">
        <label className="field-label block">
          Code
          <input
            className="input mt-2"
            placeholder="MINI_FLEX"
            aria-label="Code"
            autoComplete="off"
            {...register('code')}
            aria-invalid={!!errors.code}
            aria-describedby={
              errors.code ? 'vehicle-code-error' : 'vehicle-code-help'
            }
          />
          <p
            id="vehicle-code-help"
            className="mt-2 text-xs font-normal text-slate-500"
          >
            Uppercase letters, numbers, and underscores, for example MINI_FLEX.
          </p>
          {errors.code && (
            <p
              id="vehicle-code-error"
              role="alert"
              className="mt-2 text-sm text-red-600"
            >
              {errors.code.message}
            </p>
          )}
        </label>
        <label className="field-label block">
          Name
          <input
            className="input mt-2"
            placeholder="Mini Flex"
            aria-label="Name"
            autoComplete="off"
            {...register('name')}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'vehicle-name-error' : undefined}
          />
          {errors.name && (
            <p
              id="vehicle-name-error"
              role="alert"
              className="mt-2 text-sm text-red-600"
            >
              {errors.name.message}
            </p>
          )}
        </label>
      </fieldset>
      {error && (
        <p
          role="alert"
          className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? 'Saving...'
            : editing
              ? 'Save changes'
              : 'Add vehicle type'}
        </Button>
      </div>
    </form>
  )
}

export function VehicleTypesPage() {
  const [saving, setSaving] = useState(false)
  const { user } = useAuthentication()
  const queryClient = useQueryClient()
  const notify = useUI((s) => s.notify)
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState<{ editing: VehicleType | null } | null>(
    null,
  )
  const queryKey = ['vehicle-types', user?.subject]
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getVehicleTypes(signal),
    retry: false,
    staleTime: 30_000,
  })
  const rows = (query.data ?? []).filter((row) =>
    `${row.id} ${row.code} ${row.name}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  )
  return (
    <>
      <PageHeading
        title="Vehicle types"
        description="Manage the vehicle categories available on HopOn."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw
                size={15}
                className={query.isFetching ? 'animate-spin' : ''}
              />
              Refresh
            </Button>
            <Button onClick={() => setDialog({ editing: null })}>
              <Plus size={16} />
              Add vehicle type
            </Button>
          </>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search code or name..."
          />
          {query.isSuccess && (
            <p className="text-sm text-slate-500">
              {query.data.length} vehicle types
            </p>
          )}
        </div>
        {query.isPending ? (
          <div
            role="status"
            className="flex items-center justify-center gap-3 py-20 text-sm text-slate-500"
          >
            <RefreshCw size={20} className="animate-spin text-brand-600" />
            Loading vehicle types...
          </div>
        ) : query.isError ? (
          <div role="alert" className="px-6 py-16 text-center">
            <AlertCircle size={28} className="mx-auto mb-4 text-red-600" />
            <h2 className="font-semibold">Unable to load vehicle types</h2>
            <p className="mt-2 mb-5 text-sm text-slate-500">
              {query.error.message}
            </p>
            <Button
              variant="outline"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              Try again
            </Button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="data-table" aria-label="Vehicle types">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Code</th>
                    <th>Name</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="text-slate-500">{row.id}</td>
                      <td>
                        <span className="rounded-md bg-brand-50 px-2 py-1 font-mono text-xs font-medium text-brand-800">
                          {row.code}
                        </span>
                      </td>
                      <td>
                        <span className="flex items-center gap-3 font-medium">
                          <CarFront size={18} className="text-brand-600" />
                          {row.name}
                        </span>
                      </td>
                      <td className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDialog({ editing: row })}
                          aria-label={`Edit ${row.name}`}
                        >
                          <Pencil size={14} />
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length && (
              <EmptyState
                title={
                  search ? 'No matching vehicle types' : 'No vehicle types yet'
                }
                description={
                  search
                    ? 'Try a different code or name.'
                    : 'Add your first vehicle type to get started.'
                }
              />
            )}
          </>
        )}
      </Card>
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open && !saving) setDialog(null)
        }}
        title={dialog?.editing ? 'Edit vehicle type' : 'Add vehicle type'}
        description="Enter the vehicle category code and display name."
      >
        {dialog && (
          <VehicleTypeForm
            key={dialog.editing?.id ?? 'new'}
            editing={dialog.editing}
            onBusyChange={setSaving}
            onClose={() => setDialog(null)}
            onSaved={(value) => {
              queryClient.setQueryData<VehicleType[]>(queryKey, (current) =>
                current
                  ? current.some((row) => row.id === value.id)
                    ? current.map((row) => (row.id === value.id ? value : row))
                    : [...current, value]
                  : [value],
              )
              setDialog(null)
              notify(
                dialog.editing ? 'Vehicle type updated' : 'Vehicle type added',
              )
              void queryClient.invalidateQueries({ queryKey })
            }}
          />
        )}
      </Dialog>
    </>
  )
}
