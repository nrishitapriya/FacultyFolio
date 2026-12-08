import { useMemo, useState } from 'react'
import {
  UserPlus,
  Shield,
  Building2,
  Link2,
  Pencil,
  Power,
  CheckCircle2,
  XCircle,
  Clock,
} from 'lucide-react'
import { userService } from '../services/userService'
import { facultyService } from '../services/facultyService'
import { useAsyncData } from '../hooks/useAsyncData'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/layout/PageHeader'
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import { Modal } from '../components/layout/Modal'
import { ConfirmModal } from '../components/layout/ConfirmModal'
import { UserForm } from '../components/users/UserForm'

const ROLE_BADGE_STYLES = {
  ADMIN: 'bg-sky-50 text-sky-700 ring-sky-200',
  FACULTY: 'bg-slate-100 text-slate-700 ring-slate-200',
}

const APPROVAL_BADGE_STYLES = {
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-200',
  APPROVED: 'bg-teal-50 text-teal-700 ring-teal-200',
  REJECTED: 'bg-rose-50 text-rose-700 ring-rose-200',
}

export function UserManagementPage() {
  const { user: currentUser } = useAuth()
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [users, facultyList] = await Promise.all([
      userService.getAll(),
      facultyService.getAll(),
    ])
    return { users, facultyList }
  }, [])

  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [approvalFilter, setApprovalFilter] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editingUser, setEditingUser] = useState(null)
  const [approvalConfirm, setApprovalConfirm] = useState(null)
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const pendingUsers = useMemo(
    () => (data?.users || []).filter((u) => u.approval_status === 'PENDING'),
    [data],
  )

  const filteredUsers = useMemo(() => {
    return (data?.users || []).filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false
      if (approvalFilter && u.approval_status !== approvalFilter) return false
      if (statusFilter === 'active' && !u.is_active) return false
      if (statusFilter === 'inactive' && u.is_active) return false
      return true
    })
  }, [data, roleFilter, statusFilter, approvalFilter])

  const handleCreate = async (payload) => {
    const created = await userService.create(payload)
    setCreateOpen(false)
    setSuccessMsg(`Created ${created.role} account for ${created.email}.`)
    await reload()
  }

  const handleUpdate = async (payload) => {
    const updated = await userService.update(editingUser.id, payload)
    setEditingUser(null)
    setSuccessMsg(`Updated account ${updated.email}.`)
    await reload()
  }

  const handleToggleStatus = async (targetUser) => {
    setActionError('')
    try {
      const updated = await userService.updateStatus(targetUser.id, !targetUser.is_active)
      setSuccessMsg(
        `${updated.email} is now ${updated.is_active ? 'active' : 'deactivated'}.`,
      )
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to change account status.')
    }
  }

  const handleApprove = (targetUser) => {
    setApprovalConfirm({ type: 'approve', user: targetUser })
  }

  const handleReject = (targetUser) => {
    setApprovalConfirm({ type: 'reject', user: targetUser })
  }

  const executeApprovalConfirm = async () => {
    if (!approvalConfirm) return
    setConfirmBusy(true)
    setActionError('')
    try {
      if (approvalConfirm.type === 'approve') {
        const updated = await userService.approve(approvalConfirm.user.id)
        setSuccessMsg(`Approved ${updated.full_name} (${updated.email}). They can now sign in.`)
      } else {
        const updated = await userService.reject(approvalConfirm.user.id)
        setSuccessMsg(`Rejected registration request for ${updated.email}.`)
      }
      setApprovalConfirm(null)
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to process approval decision.')
    } finally {
      setConfirmBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="User Management"
        description="Approve pending Faculty registrations, provision accounts, link faculty records, and control active access."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700"
          >
            <UserPlus className="h-4 w-4" />
            Create User Account
          </button>
        }
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      {!loading && pendingUsers.length > 0 && (
        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50/60 p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-amber-700" />
              <h2 className="text-base font-bold text-slate-900">
                Pending Faculty Registrations ({pendingUsers.length})
              </h2>
            </div>
            <p className="text-xs text-amber-900">
              Pending accounts cannot sign in until approved by an Administrator.
            </p>
          </div>

          <div className="space-y-2.5">
            {pendingUsers.map((pending) => (
              <div
                key={pending.id}
                className="flex flex-col gap-3 rounded-xl border border-amber-200/80 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {pending.full_name}{' '}
                    <span className="ml-1 font-normal text-slate-500">({pending.email})</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Linked Faculty:{' '}
                    <strong>{pending.faculty_name || `Faculty #${pending.faculty_id}`}</strong>
                    {pending.department ? ` · ${pending.department}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleApprove(pending)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReject(pending)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mb-5 flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
        >
          <option value="">All Roles</option>
          <option value="ADMIN">ADMIN</option>
          <option value="FACULTY">FACULTY</option>
        </select>

        <select
          value={approvalFilter}
          onChange={(e) => setApprovalFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
        >
          <option value="">All Approval States</option>
          <option value="PENDING">Pending Approval</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
        >
          <option value="">All Active States</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </div>

      {loading ? (
        <LoadingState label="Loading user accounts..." />
      ) : filteredUsers.length === 0 ? (
        <EmptyState
          title="No matching user accounts"
          description="Adjust filters or create an Admin/Faculty account."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">User</th>
                  <th className="px-5 py-3.5">Role</th>
                  <th className="px-5 py-3.5">Department</th>
                  <th className="px-5 py-3.5">Linked Faculty</th>
                  <th className="px-5 py-3.5">Approval</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredUsers.map((item) => {
                  const isSelf = currentUser?.id === item.id
                  const approval = item.approval_status || 'APPROVED'
                  return (
                    <tr key={item.id} className="hover:bg-sky-50/40">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">
                          {item.full_name}{' '}
                          {isSelf && (
                            <span className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                              YOU
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{item.email}</div>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                            ROLE_BADGE_STYLES[item.role] || ROLE_BADGE_STYLES.FACULTY
                          }`}
                        >
                          <Shield className="h-3 w-3" />
                          {item.role}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {item.department ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Building2 className="h-3.5 w-3.5 text-teal-600" />
                            {item.department}
                          </span>
                        ) : (
                          <span className="text-slate-400">All / Global</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {item.faculty_name ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-700">
                            <Link2 className="h-3.5 w-3.5" />
                            {item.faculty_name}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Not linked</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                            APPROVAL_BADGE_STYLES[approval] || APPROVAL_BADGE_STYLES.APPROVED
                          }`}
                        >
                          {approval}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            item.is_active
                              ? 'bg-teal-50 text-teal-700 ring-1 ring-teal-200'
                              : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                          }`}
                        >
                          {item.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {approval !== 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => handleApprove(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-100"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                          )}
                          {approval === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => handleReject(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditingUser(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          {approval === 'APPROVED' && (
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => handleToggleStatus(item)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
                                item.is_active
                                  ? 'border-slate-200 text-rose-600 hover:border-rose-300 hover:bg-rose-50'
                                  : 'border-slate-200 text-teal-700 hover:border-teal-300 hover:bg-teal-50'
                              }`}
                            >
                              <Power className="h-3.5 w-3.5" />
                              {item.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={createOpen}
        title="Create User Account"
        onClose={() => setCreateOpen(false)}
      >
        <UserForm
          facultyList={data?.facultyList || []}
          submitLabel="Create Account"
          onSubmit={handleCreate}
          onCancel={() => setCreateOpen(false)}
        />
      </Modal>

      <Modal
        open={Boolean(editingUser)}
        title="Edit User Account"
        onClose={() => setEditingUser(null)}
      >
        {editingUser && (
          <UserForm
            key={editingUser.id}
            facultyList={data?.facultyList || []}
            initialValues={editingUser}
            submitLabel="Update Account"
            onSubmit={handleUpdate}
            onCancel={() => setEditingUser(null)}
          />
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(approvalConfirm)}
        variant={approvalConfirm?.type === 'approve' ? 'primary' : 'danger'}
        title={
          approvalConfirm?.type === 'approve'
            ? 'Confirm Account Approval'
            : 'Confirm Registration Rejection'
        }
        message={
          approvalConfirm?.type === 'approve'
            ? `Approve ${approvalConfirm.user.full_name} (${approvalConfirm.user.email}) to activate sign-in?`
            : `Reject registration request for ${approvalConfirm?.user?.email}?`
        }
        confirmLabel={approvalConfirm?.type === 'approve' ? 'Approve Account' : 'Reject Request'}
        loadingLabel="Saving..."
        loading={confirmBusy}
        onConfirm={executeApprovalConfirm}
        onCancel={() => setApprovalConfirm(null)}
      />
    </div>
  )
}
