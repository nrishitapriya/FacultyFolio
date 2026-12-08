import { useMemo, useState } from 'react'
import { CheckCircle2, Clock, Search, XCircle } from 'lucide-react'
import { userService } from '../services/userService'
import { useAsyncData } from '../hooks/useAsyncData'
import { PageHeader } from '../components/layout/PageHeader'
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import { ConfirmModal } from '../components/layout/ConfirmModal'

const STATUS_BADGES = {
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-200',
  APPROVED: 'bg-teal-50 text-teal-700 ring-teal-200',
  REJECTED: 'bg-rose-50 text-rose-700 ring-rose-200',
}

export function PendingApprovalsPage() {
  const { data: users, loading, error, reload } = useAsyncData(
    () => userService.getAll({ role: 'FACULTY' }),
    [],
  )

  const [tab, setTab] = useState('PENDING')
  const [search, setSearch] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [confirmAction, setConfirmAction] = useState(null) // { type: 'approve' | 'reject', user }
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const departments = useMemo(() => {
    const set = new Set((users || []).map((u) => u.department).filter(Boolean))
    return Array.from(set).sort()
  }, [users])

  const counts = useMemo(() => {
    const list = users || []
    return {
      PENDING: list.filter((u) => u.approval_status === 'PENDING').length,
      APPROVED: list.filter((u) => u.approval_status === 'APPROVED').length,
      REJECTED: list.filter((u) => u.approval_status === 'REJECTED').length,
      ALL: list.length,
    }
  }, [users])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (users || []).filter((u) => {
      if (tab !== 'ALL' && u.approval_status !== tab) return false
      if (departmentFilter && u.department !== departmentFilter) return false
      if (q) {
        const hay = [u.full_name, u.employee_id, u.email, u.department, u.designation]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [users, tab, departmentFilter, search])

  const executeConfirm = async () => {
    if (!confirmAction) return
    setSubmitting(true)
    setActionError('')
    try {
      if (confirmAction.type === 'approve') {
        const res = await userService.approve(confirmAction.user.id)
        setSuccessMsg(
          `Approved ${res.full_name} (${res.employee_id || res.email}). Account is now active.`,
        )
      } else {
        const res = await userService.reject(confirmAction.user.id)
        setSuccessMsg(`Rejected registration request for ${res.full_name} (${res.email}).`)
      }
      setConfirmAction(null)
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to process approval decision.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Registration Governance"
        title="Pending Faculty Approvals"
        description="Review self-registered faculty accounts, verify linked Employee IDs, and approve or reject portal access."
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {[
          { key: 'PENDING', label: `Pending (${counts.PENDING})` },
          { key: 'APPROVED', label: `Approved (${counts.APPROVED})` },
          { key: 'REJECTED', label: `Rejected (${counts.REJECTED})` },
          { key: 'ALL', label: `All Faculty (${counts.ALL})` },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              tab === item.key
                ? 'bg-sky-600 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by faculty name, Employee ID, or email..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
        >
          <option value="">All Departments</option>
          {departments.map((dept) => (
            <option key={dept} value={dept}>
              {dept}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingState label="Loading faculty registration queue..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={`No ${tab === 'ALL' ? '' : tab.toLowerCase() + ' '}faculty registrations`}
          description="Self-registered Faculty accounts appear here for verification and approval."
          icon={Clock}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">Faculty Name</th>
                  <th className="px-4 py-3.5">Employee ID</th>
                  <th className="px-4 py-3.5">Department</th>
                  <th className="px-4 py-3.5">Designation</th>
                  <th className="px-4 py-3.5">Email</th>
                  <th className="px-4 py-3.5">Registered On</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-sky-50/30">
                    <td className="px-4 py-3.5 font-medium text-slate-900">{item.full_name}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-700">
                      {item.employee_id || '—'}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">{item.department || '—'}</td>
                    <td className="px-4 py-3.5 text-slate-600">{item.designation || '—'}</td>
                    <td className="px-4 py-3.5 text-slate-600">{item.email}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                          STATUS_BADGES[item.approval_status] || STATUS_BADGES.PENDING
                        }`}
                      >
                        {item.approval_status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {item.approval_status !== 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ type: 'approve', user: item })}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve
                          </button>
                        )}
                        {item.approval_status !== 'REJECTED' && (
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ type: 'reject', user: item })}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmAction)}
        variant={confirmAction?.type === 'approve' ? 'primary' : 'danger'}
        title={
          confirmAction?.type === 'approve'
            ? 'Confirm Faculty Account Approval'
            : 'Confirm Faculty Registration Rejection'
        }
        message={
          confirmAction?.type === 'approve'
            ? `Approve ${confirmAction.user.full_name} (${confirmAction.user.employee_id || confirmAction.user.email})? They will immediately be allowed to sign in to their Faculty Portal.`
            : `Reject registration for ${confirmAction?.user?.full_name} (${confirmAction?.user?.email})? Rejected accounts cannot log in.`
        }
        confirmLabel={confirmAction?.type === 'approve' ? 'Approve Account' : 'Reject Request'}
        loadingLabel={confirmAction?.type === 'approve' ? 'Approving...' : 'Rejecting...'}
        loading={submitting}
        onConfirm={executeConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  )
}
