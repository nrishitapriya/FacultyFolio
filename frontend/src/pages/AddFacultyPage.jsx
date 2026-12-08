import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { facultyService } from '../services/facultyService'
import { PageHeader } from '../components/layout/PageHeader'
import { SuccessBanner } from '../components/layout/StatusBanner'
import { FacultyForm } from '../components/faculty/FacultyForm'

export function AddFacultyPage() {
  const [createdFaculty, setCreatedFaculty] = useState(null)

  const handleCreate = async (payload) => {
    const created = await facultyService.create(payload)
    setCreatedFaculty(created)
  }

  return (
    <div>
      <PageHeader
        eyebrow="Directory"
        title="Add Faculty Member"
        description="Register a faculty profile with a unique employee ID for FDP tracking and appraisal reporting."
        actions={
          <Link
            to="/faculty"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Directory
          </Link>
        }
      />

      {createdFaculty && (
        <SuccessBanner
          message={`Added ${createdFaculty.faculty_name} (${createdFaculty.employee_id}).`}
          onDismiss={() => setCreatedFaculty(null)}
        />
      )}

      {createdFaculty && (
        <div className="mb-5 flex flex-wrap gap-2">
          <Link
            to={`/faculty/${createdFaculty.id}`}
            className="inline-flex rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
          >
            Open {createdFaculty.faculty_name}&apos;s Profile →
          </Link>
          <Link
            to={`/fdps/add?facultyId=${createdFaculty.id}`}
            className="inline-flex rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100"
          >
            + Add FDP for {createdFaculty.faculty_name}
          </Link>
        </div>
      )}

      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <FacultyForm submitLabel="Register Faculty" onSubmit={handleCreate} />
      </div>
    </div>
  )
}
