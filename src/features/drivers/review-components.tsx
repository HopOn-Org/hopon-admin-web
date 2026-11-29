import { useEffect, useRef, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { Dialog } from '../../components/ui/dialog'
import { Button } from '../../components/ui/button'
import { Badge } from '../../components/shared/common'
import {
  getDriverDocument,
  type DriverDocument,
  type ReviewTarget,
  type ReviewStatus,
} from './api'

export function statusLabel(status: string) {
  return status
    ? status[0] + status.slice(1).toLowerCase().replaceAll('_', ' ')
    : 'Not provided'
}
export function dateLabel(value?: string | null) {
  if (!value || !Number.isFinite(new Date(value).getTime()))
    return 'Not provided'
  return new Date(value).toLocaleString('en-GB', {
    timeZone: 'Asia/Colombo',
    dateStyle: 'medium',
    ...(/^\d{4}-\d{2}-\d{2}$/.test(value)
      ? {}
      : { timeStyle: 'short' as const }),
  })
}
export function documentLabel(type: string) {
  return (
    (
      {
        NATIONAL_ID: 'National identity card',
        DRIVING_LICENSE: 'Driving license',
        REGISTRATION_CERTIFICATE: 'Registration certificate',
        INSURANCE_CERTIFICATE: 'Insurance certificate',
      } as Record<string, string>
    )[type] || statusLabel(type)
  )
}
export function ReviewMetadata({
  item,
}: {
  item: {
    reviewed_by?: string | null
    reviewed_at?: string | null
    rejection_reason?: string | null
  }
}) {
  return (
    <div className="mt-2 space-y-1 text-xs leading-5 text-slate-500">
      {item.reviewed_at && <p>Reviewed {dateLabel(item.reviewed_at)}</p>}
      {item.reviewed_by && (
        <p className="break-all">Reviewer: {item.reviewed_by}</p>
      )}
      {item.rejection_reason && (
        <p className="text-red-700">Reason: {item.rejection_reason}</p>
      )}
    </div>
  )
}
export interface ReviewAction {
  target: ReviewTarget
  title: string
  status: ReviewStatus
}
export function ReviewDialog({
  action,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  action: ReviewAction
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const needsReason = action.status !== 'APPROVED'
  const verb =
    action.status === 'APPROVED'
      ? 'Approve'
      : action.status === 'REJECTED'
        ? 'Reject'
        : 'Suspend'
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
      title={`${verb}: ${action.title}`}
      description="Confirm your review decision. The Identity Service validates and records this change."
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy && (!needsReason || reason.trim())) onSubmit(reason)
        }}
      >
        <p className="mb-5 rounded-lg bg-brand-50 p-4 text-sm leading-6 text-brand-900">
          {needsReason
            ? 'Provide a clear reason so the driver can understand the decision.'
            : 'Confirm that you have inspected the relevant documents and details.'}
        </p>
        {needsReason && (
          <label className="field-label block">
            Reason
            <textarea
              aria-label="Reason"
              className="input mt-2 min-h-28"
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={busy}
            />
          </label>
        )}
        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant={needsReason ? 'destructive' : 'default'}
            disabled={busy || (needsReason && !reason.trim())}
          >
            {busy
              ? 'Saving...'
              : `${verb} ${action.target.kind.includes('document') ? 'document' : action.target.kind}`}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
type DocumentTarget = Extract<
  ReviewTarget,
  { kind: 'driver-document' | 'vehicle-document' }
>
export interface DocumentSelection {
  document: DriverDocument
  target: DocumentTarget
}
export function DocumentViewer({
  driverId,
  selection,
  onClose,
}: {
  driverId: string
  selection: DocumentSelection
  onClose: () => void
}) {
  const [file, setFile] = useState<{
    url: string
    type: string
    extension: string
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const urlRef = useRef<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    setFile(null)
    setError(null)
    void (async () => {
      try {
        const blob = await getDriverDocument(
          driverId,
          selection.target,
          controller.signal,
        )
        const bytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer())
        const prefix = new TextDecoder().decode(bytes)
        const type = prefix.startsWith('%PDF-')
          ? 'application/pdf'
          : bytes[0] === 0x89 && prefix.slice(1, 4) === 'PNG'
            ? 'image/png'
            : bytes[0] === 0xff && bytes[1] === 0xd8
              ? 'image/jpeg'
              : prefix.startsWith('GIF8')
                ? 'image/gif'
                : prefix.startsWith('RIFF') && prefix.slice(8, 12) === 'WEBP'
                  ? 'image/webp'
                  : 'application/octet-stream'
        if (controller.signal.aborted) return
        const url = URL.createObjectURL(new Blob([blob], { type }))
        urlRef.current = url
        setFile({
          url,
          type,
          extension:
            (
              {
                'application/pdf': 'pdf',
                'image/png': 'png',
                'image/jpeg': 'jpg',
                'image/gif': 'gif',
                'image/webp': 'webp',
              } as Record<string, string>
            )[type] || 'bin',
        })
      } catch (reason) {
        if (!controller.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : 'Unable to download this document.',
          )
      }
    })()
    return () => {
      controller.abort()
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current)
        urlRef.current = null
      }
    }
  }, [driverId, selection, attempt])
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={documentLabel(selection.document.document_type)}
      description="Authenticated document content from the Identity Service."
      className="max-w-4xl"
    >
      {error ? (
        <div role="alert">
          <p className="mb-4 text-sm text-red-700">{error}</p>
          <Button
            variant="outline"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Try again
          </Button>
        </div>
      ) : !file ? (
        <p
          role="status"
          className="flex items-center gap-2 py-12 text-sm text-slate-500"
        >
          <RefreshCw size={18} className="animate-spin" />
          Loading document...
        </p>
      ) : (
        <>
          {file.type === 'application/pdf' ? (
            <iframe
              title="PDF document preview"
              src={file.url}
              className="h-[60vh] w-full rounded-lg border border-slate-200"
            />
          ) : file.type.startsWith('image/') ? (
            <img
              src={file.url}
              alt={documentLabel(selection.document.document_type)}
              className="max-h-[60vh] w-full rounded-lg bg-slate-50 object-contain"
            />
          ) : (
            <p className="rounded-lg bg-slate-50 p-5 text-sm text-slate-500">
              A preview is unavailable for this file format. Download it to
              inspect the document.
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <Badge>{statusLabel(selection.document.verification_status)}</Badge>
            <Button asChild>
              <a
                href={file.url}
                download={`${selection.document.document_type.replace(/[^A-Z0-9_-]/gi, '_')}.${file.extension}`}
              >
                <Download size={15} />
                Download document
              </a>
            </Button>
          </div>
        </>
      )}
    </Dialog>
  )
}
