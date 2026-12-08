import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, UserPlus } from 'lucide-react'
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
import { FacultyTable } from '../components/faculty/FacultyTable'
import { FacultyForm } from '../components/faculty/FacultyForm'

export function FacultyManagementPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const { data: facultyList, loading, error, reload } = useAsyncData(
    () => facultyService.getAll(),
    [],
  )
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState('')
  const [editingFaculty, setEditingFaculty] = useState(null)
  const [deletingFaculty, setDeletingFaculty] = useState(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const departments = useMemo(() => {
    const set = new Set((facultyList || []).map((f) => f.department).filter(Boolean))
    return Array.from(set).sort()
  }, [facultyList])

  const filteredFaculty = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (facultyList || []).filter((f) => {
      if (department && f.department !== department) return false
      if (!q) return true
      return (
        f.faculty_name.toLowerCase().includes(q) ||
        f.employee_id.toLowerCase().includes(q) ||
        f.email.toLowerCase().includes(q) ||
        f.designation.toLowerCase().includes(q)
      )
    })
  }, [facultyList, search, department])

  const handleUpdate = async (payload) => {
    await facultyService.update(editingFaculty.id, payload)
    setEditingFaculty(null)
    setSuccessMsg(`Updated profile for ${payload.faculty_name}.`)
    await reload()
  }

  const handleDelete = async () => {
    if (!deletingFaculty) return
    setDeleteLoading(true)
    setActionError('')
    try {
      await facultyService.remove(deletingFaculty.id)
      setSuccessMsg(`Deleted ${deletingFaculty.faculty_name} and their associated FDP records.`)
      setDeletingFaculty(null)
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to delete faculty member.')
      setDeletingFaculty(null)
    } finally {
      setDeleteLoading(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Directory"
        title="Faculty Management"
        description={
          isAdmin
            ? 'Search, inspect, edit, or remove faculty profiles in the appraisal system.'
            : `Browse faculty profiles in ${user?.department || 'your department'}.`
        }
        actions={
          isAdmin && (
            <Link
              to="/faculty/add"
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700"
            >
              <UserPlus className="h-4 w-4" />
              Add Faculty
            </Link>
          )
        }
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      <div className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by faculty name, employee ID, email, or designation..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>
        <select
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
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
        <LoadingState label="Loading faculty directory..." />
      ) : filteredFaculty.length === 0 ? (
        <EmptyState
          title="No matching faculty found"
          description={
            (facultyList || []).length === 0
              ? 'Get started by adding your first faculty member.'
              : 'Try adjusting your search text or department filter.'
          }
          action={
            isAdmin &&
            (facultyList || []).length === 0 && (
              <Link
                to="/faculty/add"
                className="inline-flex rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
              >
                Add Faculty Member
              </Link>
            )
          }
        />
      ) : (
        <FacultyTable
          facultyList={filteredFaculty}
          onEdit={isAdmin ? (item) => setEditingFaculty(item) : undefined}
          onDelete={isAdmin ? (item) => setDeletingFaculty(item) : undefined}
        />
      )}

      <Modal
        open={Boolean(editingFaculty)}
        title="Edit Faculty Profile"
        onClose={() => setEditingFaculty(null)}
      >
        {editingFaculty && (
          <FacultyForm
            key={editingFaculty.id}
            initialValues={editingFaculty}
            submitLabel="Update Faculty"
            onSubmit={handleUpdate}
            onCancel={() => setEditingFaculty(null)}
          />
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingFaculty)}
        title="Delete Faculty Member"
        message={
          deletingFaculty
            ? `Are you sure you want to delete ${deletingFaculty.faculty_name} (${deletingFaculty.employee_id})?`
            : ''
        }
        acknowledgeLabel="I understand this will permanently delete the faculty profile and all associated FDP records."
        loading={deleteLoading}
        onConfirm={handleDelete}
        onCancel={() => setDeletingFaculty(null)}
      />
    </div>
  )
}
