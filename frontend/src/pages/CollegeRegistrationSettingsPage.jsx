import { useEffect, useState } from 'react'
import {
  CalendarClock,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react'
import { settingsService } from '../services/settingsService'
import { PageHeader } from '../components/layout/PageHeader'
import { ErrorBanner, LoadingState, SuccessBanner } from '../components/layout/StatusBanner'
import { Modal } from '../components/layout/Modal'

export function CollegeRegistrationSettingsPage() {
  const [statusData, setStatusData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [savingPassword, setSavingPassword] = useState(false)
  const [toggling, setToggling] = useState(false)
  const [revoking, setRevoking] = useState(false)
  const [confirmRevokeOpen, setConfirmRevokeOpen] = useState(false)

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [enableImmediately, setEnableImmediately] = useState(true)
  const [expiryDate, setExpiryDate] = useState('')

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const loadSettings = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await settingsService.getCollegeRegistration()
      setStatusData(data)
      if (data?.expires_at) {
        setExpiryDate(String(data.expires_at).slice(0, 10))
      } else {
        setExpiryDate('')
      }
    } catch (err) {
      setError(err.message || 'Unable to load College Registration Settings.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadSettings()
  }, [])

  const handleSavePassword = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (newPassword.length < 8) {
      setError('College Registration Password must contain at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('New Password and Confirm Password do not match.')
      return
    }

    setSavingPassword(true)
    try {
      const payload = {
        new_password: newPassword,
        confirm_password: confirmPassword,
        enable_immediately: enableImmediately,
        expires_at: expiryDate ? `${expiryDate}T23:59:59Z` : null,
      }
      const updated = await settingsService.setCollegeRegistrationPassword(payload)
      setStatusData(updated)
      setNewPassword('')
      setConfirmPassword('')
      setShowNew(false)
      setShowConfirm(false)
      setSuccess(
        'College Registration Password saved securely (salted bcrypt hash). Plain text is never stored or displayed.',
      )
    } catch (err) {
      setError(err.message || 'Failed to update College Registration Password.')
    } finally {
      setSavingPassword(false)
    }
  }

  const handleToggleEnabled = async () => {
    if (!statusData) return
    setError('')
    setSuccess('')
    setToggling(true)
    try {
      const nextEnabled = !statusData.enabled
      const updated = await settingsService.updateCollegeRegistrationStatus({
        enabled: nextEnabled,
      })
      setStatusData(updated)
      setSuccess(
        updated.enabled
          ? 'College-password registration is now enabled.'
          : 'College-password registration has been disabled.',
      )
    } catch (err) {
      setError(err.message || 'Unable to change registration status.')
    } finally {
      setToggling(false)
    }
  }

  const handleSaveExpiryOnly = async () => {
    if (!statusData) return
    setError('')
    setSuccess('')
    setToggling(true)
    try {
      const updated = await settingsService.updateCollegeRegistrationStatus({
        enabled: statusData.enabled,
        expires_at: expiryDate ? `${expiryDate}T23:59:59Z` : null,
        clear_expiry: !expiryDate,
      })
      setStatusData(updated)
      setSuccess(expiryDate ? `Updated expiry date to ${expiryDate}.` : 'Cleared expiry date.')
    } catch (err) {
      setError(err.message || 'Unable to update expiry configuration.')
    } finally {
      setToggling(false)
    }
  }

  const handleRevokePassword = async () => {
    setError('')
    setSuccess('')
    setRevoking(true)
    try {
      const updated = await settingsService.revokeCollegeRegistrationPassword()
      setStatusData(updated)
      setExpiryDate('')
      setConfirmRevokeOpen(false)
      setSuccess(
        'College Registration Password has been revoked and instant registration has been disabled.',
      )
    } catch (err) {
      setError(err.message || 'Unable to revoke College Registration Password.')
    } finally {
      setRevoking(false)
    }
  }

  if (loading) return <LoadingState message="Loading College Registration Settings..." />

  const isActive = Boolean(statusData?.enabled && !statusData?.is_expired)
  const formatTs = (ts) => {
    if (!ts) return 'Never'
    try {
      return new Date(ts).toLocaleString()
    } catch {
      return String(ts)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administrator Security Control"
        title="College Registration Settings"
        description="Configure a secure salted College Registration Password allowing verified Faculty profiles to self-activate immediately without waiting for manual approval."
      />

      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />
      <ErrorBanner message={error} onRetry={loadSettings} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Registration Status
            </span>
            {isActive ? (
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-amber-600" />
            )}
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900">
            {statusData?.is_expired
              ? 'Expired'
              : statusData?.enabled
                ? 'Enabled'
                : 'Disabled'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {isActive
              ? 'Verified faculty can register immediately'
              : 'Requires Admin approval or reactivation'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Password Status
            </span>
            <KeyRound className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900">
            {statusData?.password_configured ? 'Configured (Hashed)' : 'Not Set / Revoked'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Stored as salted bcrypt hash only
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Last Updated
            </span>
            <CalendarClock className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-900">
            {formatTs(statusData?.password_updated_at)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {statusData?.expires_at
              ? `Expires: ${String(statusData.expires_at).slice(0, 10)}`
              : 'No expiry date configured'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Accounts Registered
            </span>
            <Users className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {statusData?.registered_count ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Via College Registration Password
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleSavePassword}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              {statusData?.password_configured
                ? 'Change College Registration Password'
                : 'Set College Registration Password'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              For security, the saved password is never displayed again after submission. Setting a
              new password immediately replaces the previous hash.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="college-reg-new-password"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                New College Password (min 8 chars) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                <input
                  id="college-reg-new-password"
                  type={showNew ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter strong shared password"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-10 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((prev) => !prev)}
                  className="absolute top-2 right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showNew ? 'Hide password' : 'Show password'}
                >
                  {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="college-reg-confirm-password"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Confirm College Password <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
                <input
                  id="college-reg-confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter college password"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-10 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  className="absolute top-2 right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="college-reg-expiry"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Optional Password Expiry Date
              </label>
              <input
                id="college-reg-expiry"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={enableImmediately}
                  onChange={(e) => setEnableImmediately(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                Enable college-password registration immediately
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              {savingPassword
                ? 'Saving Password...'
                : statusData?.password_configured
                  ? 'Update College Password'
                  : 'Save & Set Password'}
            </button>
          </div>
        </form>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">Activation & Revocation</h2>
            <p className="mt-1 text-xs text-slate-500">
              Toggle availability, save expiry date changes, or revoke the password entirely.
            </p>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              disabled={toggling || !statusData?.password_configured}
              onClick={handleToggleEnabled}
              className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold shadow-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
                statusData?.enabled
                  ? 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              {toggling
                ? 'Updating...'
                : statusData?.enabled
                  ? 'Disable College Registration'
                  : 'Enable College Registration'}
            </button>

            <button
              type="button"
              disabled={toggling || !statusData?.password_configured}
              onClick={handleSaveExpiryOnly}
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {expiryDate ? 'Update Expiry Date' : 'Clear Expiry Date'}
            </button>

            <div className="border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={revoking || !statusData?.password_configured}
                onClick={() => setConfirmRevokeOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Revoke Current Password
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
            <strong>Security guarantees:</strong> Validation happens strictly on the FastAPI backend
            against existing <code>FACULTY</code> profiles and departments, enforces 5-attempt
            brute-force rate limiting, and never allows creating Admin accounts.
          </div>
        </div>
      </div>

      <Modal
        open={confirmRevokeOpen}
        onClose={() => setConfirmRevokeOpen(false)}
        title="Revoke College Registration Password?"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Revoking the password removes the stored hash and immediately disables instant
            college-password registration. Existing approved faculty accounts will not be affected.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmRevokeOpen(false)}
              className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={revoking}
              onClick={handleRevokePassword}
              className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {revoking ? 'Revoking...' : 'Confirm Revoke'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
