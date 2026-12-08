import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FilePlus2 } from 'lucide-react'
import { fdpService } from '../services/fdpService'
import { facultyService } from '../services/facultyService'
import { documentService } from '../services/documentService'
import { useAsyncData } from '../hooks/useAsyncData'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/layout/PageHeader'
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import { FdpFilters } from '../components/fdp/FdpFilters'
import { FdpTable } from '../components/fdp/FdpTable'
import { FdpForm } from '../components/fdp/FdpForm'
import { Modal } from '../components/layout/Modal'
import { ConfirmModal } from '../components/layout/ConfirmModal'
import { DocumentPreviewModal } from '../components/documents/DocumentPreviewModal'
import { formatHours } from '../utils/formatters'

export function FdpRecordsPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const isFacultyRole = user?.role === 'FACULTY'
  const canMutate = isAdmin || isFacultyRole

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [records, facultyList] = await Promise.all([
      fdpService.getAll(),
      isFacultyRole ? Promise.resolve([]) : facultyService.getAll(),
    ])
    return { records, facultyList }
  }, [isFacultyRole])

  const [filters, setFilters] = useState({
    search: '',
    faculty_id: '',
    department: '',
    category: '',
    start_date: '',
    end_date: '',
  })
  const [appliedDateRange, setAppliedDateRange] = useState({
    start_date: '',
    end_date: '',
  })
  const [dateFilterError, setDateFilterError] = useState('')
  const [editingFdp, setEditingFdp] = useState(null)
  const [deletingFdp, setDeletingFdp] = useState(null)
  const [previewDoc, setPreviewDoc] = useState(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const categories = useMemo(() => {
    const set = new Set((data?.records || []).map((r) => r.category).filter(Boolean))
    return Array.from(set).sort()
  }, [data])

  const departments = useMemo(() => {
    const set = new Set((data?.facultyList || []).map((f) => f.department).filter(Boolean))
    return Array.from(set).sort()
  }, [data])

  const facultyDeptMap = useMemo(() => {
    const map = new Map()
    ;(data?.facultyList || []).forEach((f) => {
      map.set(String(f.id), f.department || '')
    })
    return map
  }, [data])

  const handleApplyDateFilter = () => {
    if (
      filters.start_date &&
      filters.end_date &&
      filters.end_date < filters.start_date
    ) {
      setDateFilterError('End Date cannot be earlier than Start Date.')
      return
    }
    setDateFilterError('')
    setAppliedDateRange({
      start_date: filters.start_date,
      end_date: filters.end_date,
    })
  }

  const handleResetFilters = () => {
    setDateFilterError('')
    setFilters({
      search: '',
      faculty_id: '',
      department: '',
      category: '',
      start_date: '',
      end_date: '',
    })
    setAppliedDateRange({ start_date: '', end_date: '' })
  }

  const filteredRecords = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    const rangeStart = appliedDateRange.start_date
    const rangeEnd = appliedDateRange.end_date
    return (data?.records || []).filter((rec) => {
      if (filters.faculty_id && String(rec.faculty_id) !== String(filters.faculty_id)) {
        return false
      }
      if (
        filters.department &&
        facultyDeptMap.get(String(rec.faculty_id)) !== filters.department
      ) {
        return false
      }
      if (filters.category && rec.category !== filters.category) return false
      if (rangeStart && rec.end_date < rangeStart) return false
      if (rangeEnd && rec.start_date > rangeEnd) return false
      if (!q) return true
      return (
        rec.program_name.toLowerCase().includes(q) ||
        rec.organizer.toLowerCase().includes(q) ||
        (rec.faculty_name || '').toLowerCase().includes(q)
      )
    })
  }, [data, filters, appliedDateRange, facultyDeptMap])

  const filteredHours = useMemo(
    () => filteredRecords.reduce((sum, rec) => sum + Number(rec.duration_hours || 0), 0),
    [filteredRecords],
  )

  const handleUpdate = async (payload, certificateFile) => {
    const updated = await fdpService.update(editingFdp.id, payload)
    if (certificateFile) {
      await documentService.upload({
        file: certificateFile,
        title: updated.program_name,
        document_type: 'FDP_CERTIFICATE',
        faculty_id: isAdmin ? updated.faculty_id : undefined,
        fdp_record_id: updated.id,
      })
    }
    setEditingFdp(null)
    setSuccessMsg(`Updated FDP record "${updated.program_name}".`)
    await reload()
  }

  const handleApprove = async (rec) => {
    setActionError('')
    try {
      await fdpService.approve(rec.id)
      setSuccessMsg(`Approved "${rec.program_name}".`)
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to approve FDP record.')
    }
  }

  const handleReject = async (rec) => {
    setActionError('')
    try {
      await fdpService.reject(rec.id)
      setSuccessMsg(`Marked "${rec.program_name}" as Rejected.`)
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to reject FDP record.')
    }
  }

  const handleDelete = async () => {
    if (!deletingFdp) return
    setDeleteLoading(true)
    setActionError('')
    try {
      await fdpService.remove(deletingFdp.id)
      setSuccessMsg(`Deleted FDP record "${deletingFdp.program_name}".`)
      setDeletingFdp(null)
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to delete FDP record.')
      setDeletingFdp(null)
    } finally {
      setDeleteLoading(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Programs"
        title={isFacultyRole ? 'My FDP Records' : 'FDP Records'}
        description={
          isAdmin
            ? 'Browse, filter, edit, and manage all Faculty Development Program records across the institution.'
            : isFacultyRole
              ? 'Add, filter, edit, and manage your Faculty Development Program records and certificates.'
              : `Browse and filter FDP records for ${user?.department || 'your department'}.`
        }
        actions={
          canMutate && (
            <Link
              to="/fdps/add"
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700"
            >
              <FilePlus2 className="h-4 w-4" />
              Add FDP Record
            </Link>
          )
        }
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      <FdpFilters
        filters={filters}
        onChange={(key, val) => {
          setFilters((prev) => {
            const next = { ...prev, [key]: val }
            if (key === 'start_date' || key === 'end_date') {
              if (next.start_date && next.end_date && next.end_date < next.start_date) {
                setDateFilterError('End Date cannot be earlier than Start Date.')
              } else {
                setDateFilterError('')
              }
            }
            return next
          })
        }}
        onApply={handleApplyDateFilter}
        onReset={handleResetFilters}
        categories={categories}
        departments={departments}
        facultyList={data?.facultyList || []}
        showFacultyFilter={!isFacultyRole}
        dateError={dateFilterError}
      />

      {loading ? (
        <LoadingState label="Loading FDP records..." />
      ) : filteredRecords.length === 0 ? (
        <EmptyState
          title="No FDP records found"
          description={
            (data?.records || []).length === 0
              ? 'No FDP records have been logged yet.'
              : 'No records match your selected filter criteria.'
          }
          action={
            canMutate &&
            (data?.records || []).length === 0 && (
              <Link
                to="/fdps/add"
                className="inline-flex rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
              >
                Add FDP Record
              </Link>
            )
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between text-xs font-medium text-slate-600">
            <span>
              Showing <strong>{filteredRecords.length}</strong> record(s)
            </span>
            <span>
              Filtered Duration Total: <strong>{formatHours(filteredHours)}</strong>
            </span>
          </div>
          <FdpTable
            records={filteredRecords}
            showFaculty={!isFacultyRole}
            onEdit={canMutate ? (rec) => setEditingFdp(rec) : undefined}
            onDelete={canMutate ? (rec) => setDeletingFdp(rec) : undefined}
            onApprove={isAdmin ? handleApprove : undefined}
            onReject={isAdmin ? handleReject : undefined}
            onPreviewDocument={(doc) => setPreviewDoc(doc)}
          />
        </div>
      )}

      <Modal
        open={Boolean(editingFdp)}
        title="Edit FDP Record"
        onClose={() => setEditingFdp(null)}
      >
        {editingFdp && (
          <FdpForm
            key={editingFdp.id}
            facultyList={data?.facultyList || []}
            initialValues={editingFdp}
            isFacultySelfService={isFacultyRole}
            allowCertificateUpload
            submitLabel="Update FDP Record"
            onSubmit={handleUpdate}
            onCancel={() => setEditingFdp(null)}
          />
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingFdp)}
        title="Delete FDP Record"
        message={
          deletingFdp
            ? `Are you sure you want to delete "${deletingFdp.program_name}"?`
            : ''
        }
        loading={deleteLoading}
        onConfirm={handleDelete}
        onCancel={() => setDeletingFdp(null)}
      />

      <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  )
}
