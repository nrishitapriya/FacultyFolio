import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { facultyService } from '../services/facultyService'
import { fdpService } from '../services/fdpService'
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
import { FdpForm } from '../components/fdp/FdpForm'

export function AddFdpPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const isFacultyRole = user?.role === 'FACULTY'

  const [searchParams] = useSearchParams()
  const preselectedFacultyId = searchParams.get('facultyId') || ''

  const { data: facultyList, loading, error, reload } = useAsyncData(
    () => (isAdmin ? facultyService.getAll() : Promise.resolve([])),
    [isAdmin],
  )
  const [createdFdp, setCreatedFdp] = useState(null)

  const handleCreate = async (payload, certificateFile) => {
    const created = await fdpService.create(payload)
    if (certificateFile) {
      await documentService.upload({
        file: certificateFile,
        title: created.program_name,
        document_type: 'FDP_CERTIFICATE',
        faculty_id: isAdmin ? created.faculty_id : undefined,
        fdp_record_id: created.id,
      })
    }
    setCreatedFdp(created)
  }

  return (
    <div>
      <PageHeader
        eyebrow="Programs"
        title="Add FDP Record"
        description={
          isFacultyRole
            ? 'Submit a Faculty Development Program or training record with an optional certificate upload.'
            : 'Log a Faculty Development Program, workshop, seminar, or course for an existing faculty member.'
        }
        actions={
          <Link
            to="/fdps"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            {isFacultyRole ? 'My FDP Records' : 'All FDP Records'}
          </Link>
        }
      />

      <ErrorBanner message={error} onRetry={reload} />

      {createdFdp && (
        <SuccessBanner
          message={`Saved "${createdFdp.program_name}" (${createdFdp.duration_hours} hrs). It is immediately reflected in dashboard and reports.`}
          onDismiss={() => setCreatedFdp(null)}
        />
      )}

      {createdFdp && (
        <div className="mb-5 flex flex-wrap gap-2">
          <Link
            to={isFacultyRole ? '/my-dashboard' : `/faculty/${createdFdp.faculty_id}`}
            className="inline-flex rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
          >
            {isFacultyRole ? 'Return to My Dashboard →' : 'View Faculty Profile →'}
          </Link>
          <Link
            to="/fdps"
            className="inline-flex rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100"
          >
            Browse FDP Records
          </Link>
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading faculty list..." />
      ) : isAdmin && (facultyList || []).length === 0 ? (
        <EmptyState
          title="No faculty members registered yet"
          description="You must register at least one faculty member before logging FDP records."
          action={
            <Link
              to="/faculty/add"
              className="inline-flex rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
            >
              Add Faculty First
            </Link>
          }
        />
      ) : (
        <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <FdpForm
            facultyList={facultyList || []}
            defaultFacultyId={preselectedFacultyId}
            isFacultySelfService={isFacultyRole}
            allowCertificateUpload
            submitLabel="Save FDP Record"
            onSubmit={handleCreate}
          />
        </div>
      )}
    </div>
  )
}
