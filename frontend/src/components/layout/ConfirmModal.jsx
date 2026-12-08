import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Modal } from './Modal'

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  loadingLabel = 'Processing...',
  variant = 'danger',
  acknowledgeLabel = '',
  loading = false,
  onConfirm,
  onCancel,
}) {
  const [acknowledged, setAcknowledged] = useState(false)

  useEffect(() => {
    if (open) setAcknowledged(false)
  }, [open])

  const canConfirm = !loading && (!acknowledgeLabel || acknowledged)
  const isPrimary = variant === 'primary'

  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <div className="flex items-start gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
            isPrimary ? 'bg-teal-50 text-teal-600' : 'bg-rose-50 text-rose-600'
          }`}
        >
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="space-y-3">
          <p className="text-sm text-slate-600">{message}</p>
          {acknowledgeLabel && (
            <label className="flex items-start gap-2 rounded-lg border border-rose-100 bg-rose-50/50 p-2.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              <span>{acknowledgeLabel}</span>
            </label>
          )}
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={!canConfirm}
          className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
            isPrimary ? 'bg-teal-600 hover:bg-teal-700' : 'bg-rose-600 hover:bg-rose-700'
          }`}
        >
          {loading ? loadingLabel : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
