import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, FilePlus2, Sparkles } from 'lucide-react'
import { facultyService } from '../services/facultyService'
import { fdpService } from '../services/fdpService'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/layout/PageHeader'
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import { FacultyHeaderCard } from '../components/faculty/FacultyHeaderCard'
import { FdpFilters } from '../components/fdp/FdpFilters'
import { FdpTable } from '../components/fdp/FdpTable'
import { FdpForm } from '../components/fdp/FdpForm'
import { Modal } from '../components/layout/Modal'
import { ConfirmModal } from '../components/layout/ConfirmModal'
import { CategoryHoursChart } from '../components/charts/CategoryHoursChart'
import { YearTrendChart } from '../components/charts/YearTrendChart'
import { groupFdpsByCategory, groupFdpsByYear } from '../utils/aggregation'

export function FacultyProfilePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const isFacultyRole = user?.role === 'FACULTY'

  const [facultyList, setFacultyList] = useState([])
  const [selectedId, setSelectedId] = useState(id || '')
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const [filters, setFilters] = useState({ search: '', category: '', year: '', faculty_id: '' })
  const [editingFdp, setEditingFdp] = useState(null)
  const [deletingFdp, setDeletingFdp] = useState(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  useEffect(() => {
    if (id) setSelectedId(id)
  }, [id])

  const loadProfileData = async (targetId) => {
    setLoading(true)
    setError('')
    try {
      const allFaculty = await facultyService.getAll()
      setFacultyList(allFaculty)

      const resolvedId = targetId || (allFaculty[0] ? String(allFaculty[0].id) : '')
      if (!resolvedId) {
        setProfile(null)
        setSelectedId('')
        return
      }
      setSelectedId(resolvedId)
      const detail = await facultyService.getById(resolvedId)
      setProfile(detail)
    } catch (err) {
      setError(err.message || 'Failed to load faculty profile.')
      setProfile(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadProfileData(id || selectedId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const handleFacultySwitch = (newId) => {
    if (!newId) return
    navigate(`/faculty/${newId}`)
  }

  const categories = useMemo(() => {
    const set = new Set((profile?.fdp_records || []).map((r) => r.category).filter(Boolean))
    return Array.from(set).sort()
  }, [profile])

  const years = useMemo(() => {
    const set = new Set((profile?.fdp_records || []).map((r) => r.year).filter(Boolean))
    return Array.from(set).sort((a, b) => b - a)
  }, [profile])

  const filteredRecords = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    return (profile?.fdp_records || []).filter((rec) => {
      if (filters.category && rec.category !== filters.category) return false
      if (filters.year && String(rec.year) !== String(filters.year)) return false
      if (!q) return true
      return (
        rec.program_name.toLowerCase().includes(q) ||
        rec.organizer.toLowerCase().includes(q)
      )
    })
  }, [profile, filters])

  const categoryStats = useMemo(
    () => groupFdpsByCategory(filteredRecords),
    [filteredRecords],
  )
  const yearStats = useMemo(() => groupFdpsByYear(filteredRecords), [filteredRecords])

  const handleUpdateFdp = async (payload) => {
    await fdpService.update(editingFdp.id, payload)
    setEditingFdp(null)
    setSuccessMsg(`Updated "${payload.program_name}".`)
    await loadProfileData(selectedId)
  }

  const handleDeleteFdp = async () => {
    if (!deletingFdp) return
    setDeleteLoading(true)
    try {
      await fdpService.remove(deletingFdp.id)
      setSuccessMsg(`Deleted "${deletingFdp.program_name}".`)
      setDeletingFdp(null)
      await loadProfileData(selectedId)
    } catch (err) {
      setError(err.message || 'Unable to delete FDP record.')
      setDeletingFdp(null)
    } finally {
      setDeleteLoading(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Individual Appraisal Profile"
        title="Faculty Profile"
        description="Inspect an individual faculty member's consolidated FDPs organized by category, duration, and year."
        actions={
          <>
            {!isFacultyRole && (
              <Link
                to="/faculty"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                Directory
              </Link>
            )}
            {profile && (
              <>
                <Link
                  to={`/ai-summary?facultyId=${profile.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-sm font-medium text-teal-700 hover:bg-teal-100"
                >
                  <Sparkles className="h-4 w-4" />
                  AI Summary
                </Link>
                {isAdmin && (
                  <Link
                    to={`/fdps/add?facultyId=${profile.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700"
                  >
                    <FilePlus2 className="h-4 w-4" />
                    Add FDP
                  </Link>
                )}
              </>
            )}
          </>
        }
      />

      {!isFacultyRole && facultyList.length > 0 && (
        <div className="mb-5 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <label htmlFor="profile-faculty-select" className="text-sm font-medium text-slate-700">
            Select Faculty Member:
          </label>
          <select
            id="profile-faculty-select"
            value={selectedId}
            onChange={(e) => handleFacultySwitch(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none sm:w-96"
          >
            {facultyList.map((f) => (
              <option key={f.id} value={f.id}>
                {f.faculty_name} ({f.employee_id}) — {f.department}
              </option>
            ))}
          </select>
        </div>
      )}

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error} onRetry={() => loadProfileData(selectedId)} />

      {loading ? (
        <LoadingState label="Loading faculty profile..." />
      ) : !profile ? (
        <EmptyState
          title="No faculty profile available"
          description="Add a faculty member first to view their consolidated FDP appraisal profile."
          action={
            isAdmin && (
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
        <div className="space-y-6">
          <FacultyHeaderCard faculty={profile} />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <CategoryHoursChart
              data={categoryStats}
              variant="pie"
              title="Individual Category Breakdown"
            />
            <YearTrendChart data={yearStats} title="Individual Year-wise Activity" />
          </div>

          <div>
            <h3 className="mb-3 text-lg font-semibold text-slate-900">
              FDP Participation History ({filteredRecords.length})
            </h3>
            <FdpFilters
              filters={filters}
              onChange={(key, val) => setFilters((prev) => ({ ...prev, [key]: val }))}
              onReset={() => setFilters({ search: '', category: '', year: '', faculty_id: '' })}
              categories={categories}
              years={years}
              showFacultyFilter={false}
            />

            {filteredRecords.length === 0 ? (
              <EmptyState
                title="No FDP records match these filters"
                description="Add a new FDP record for this faculty member or clear active filters."
                action={
                  isAdmin && (
                    <Link
                      to={`/fdps/add?facultyId=${profile.id}`}
                      className="inline-flex rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
                    >
                      + Add FDP Record
                    </Link>
                  )
                }
              />
            ) : (
              <FdpTable
                records={filteredRecords}
                showFaculty={false}
                onEdit={isAdmin ? (rec) => setEditingFdp(rec) : undefined}
                onDelete={isAdmin ? (rec) => setDeletingFdp(rec) : undefined}
              />
            )}
          </div>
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
            facultyList={facultyList}
            initialValues={editingFdp}
            submitLabel="Update FDP Record"
            onSubmit={handleUpdateFdp}
            onCancel={() => setEditingFdp(null)}
          />
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingFdp)}
        title="Delete FDP Record"
        message={
          deletingFdp
            ? `Delete "${deletingFdp.program_name}" from ${profile?.faculty_name}'s record?`
            : ''
        }
        loading={deleteLoading}
        onConfirm={handleDeleteFdp}
        onCancel={() => setDeletingFdp(null)}
      />
    </div>
  )
}
