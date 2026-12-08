import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  FilePlus2,
  FileSpreadsheet,
  FolderOpen,
  Sparkles,
} from 'lucide-react'
import { dashboardService } from '../services/dashboardService'
import { facultyService } from '../services/facultyService'
import { useAsyncData } from '../hooks/useAsyncData'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/layout/PageHeader'
import { StatCard } from '../components/layout/StatCard'
import { EmptyState, ErrorBanner, LoadingState } from '../components/layout/StatusBanner'
import { FacultyHeaderCard } from '../components/faculty/FacultyHeaderCard'
import { CategoryHoursChart } from '../components/charts/CategoryHoursChart'
import { YearTrendChart } from '../components/charts/YearTrendChart'
import { FdpTable } from '../components/fdp/FdpTable'
import { DocumentPreviewModal } from '../components/documents/DocumentPreviewModal'
import { formatHours } from '../utils/formatters'

export function FacultyDashboardPage() {
  const { user } = useAuth()
  const [previewDoc, setPreviewDoc] = useState(null)

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [summary, profile] = await Promise.all([
      dashboardService.getSummary(),
      facultyService.getMe(),
    ])
    return { summary, profile }
  }, [user?.faculty_id])

  return (
    <div>
      <PageHeader
        eyebrow="Personal Appraisal Workspace"
        title={`Welcome, ${user?.full_name || 'Faculty Member'}`}
        description="Manage your FDP records, academic achievements, uploaded certificates, AI appraisal summary, and PDF reports."
        actions={
          <>
            <Link
              to="/fdps/add"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <FilePlus2 className="h-4 w-4 text-sky-600" />
              Add FDP Record
            </Link>
            <Link
              to="/ai-summary"
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-sm font-medium text-teal-700 hover:bg-teal-100"
            >
              <Sparkles className="h-4 w-4" />
              AI Summary
            </Link>
            <Link
              to="/reports"
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700"
            >
              <FileSpreadsheet className="h-4 w-4" />
              My Reports
            </Link>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={reload} />

      {loading ? (
        <LoadingState label="Loading your personal FDP profile..." />
      ) : data ? (
        <div className="space-y-6">
          <FacultyHeaderCard faculty={data.profile} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total FDPs"
              value={data.summary.total_fdp_count}
              subtitle="Approved & included in reports"
              icon={BookOpen}
              accent="sky"
            />
            <StatCard
              title="Training Hours"
              value={formatHours(data.summary.total_fdp_hours)}
              subtitle="Across all categories"
              icon={Clock}
              accent="teal"
            />
            <StatCard
              title="Achievements"
              value={data.summary.total_activities}
              subtitle="Workshops, conferences, awards"
              icon={Award}
              accent="indigo"
            />
            <StatCard
              title="Documents"
              value={data.summary.total_documents}
              subtitle="Uploaded certificates & proofs"
              icon={FolderOpen}
              accent="cyan"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50/50 px-5 py-3.5">
              <span className="flex items-center gap-2 text-sm font-semibold text-teal-900">
                <CheckCircle2 className="h-4 w-4 text-teal-600" />
                Active FDP Records: {data.summary.approved_fdp_count}
              </span>
              <span className="text-xs font-semibold text-teal-700">
                {data.summary.pending_fdp_count > 0
                  ? `${data.summary.pending_fdp_count} legacy pending`
                  : 'Directly included in reports'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-sm">
              <span className="font-medium text-slate-700">Quick Self-Service:</span>
              <div className="flex gap-3 text-xs font-semibold">
                <Link to="/my-profile" className="text-sky-700 hover:underline">
                  Edit Profile
                </Link>
                <Link to="/my-profile#change-password" className="text-indigo-700 hover:underline">
                  Change Password
                </Link>
                <Link to="/my-achievements" className="text-teal-700 hover:underline">
                  Add Achievement
                </Link>
                <Link to="/my-documents" className="text-sky-700 hover:underline">
                  Upload Certificate
                </Link>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <CategoryHoursChart
              data={data.summary.category_stats}
              variant="pie"
              title="My Category Distribution"
            />
            <YearTrendChart
              data={data.summary.year_stats}
              title="My Year-wise Participation"
            />
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Recent FDP Activities</h2>
              <Link
                to="/fdps"
                className="text-sm font-medium text-sky-700 hover:underline"
              >
                Manage All My FDPs →
              </Link>
            </div>
            {data.profile.fdp_records.length === 0 ? (
              <EmptyState
                title="No FDP records logged yet"
                description="Add your first Faculty Development Program record and upload your certificate."
                action={
                  <Link
                    to="/fdps/add"
                    className="inline-flex rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
                  >
                    + Add FDP Record
                  </Link>
                }
              />
            ) : (
              <FdpTable
                records={data.profile.fdp_records.slice(0, 6)}
                showFaculty={false}
                onPreviewDocument={(doc) => setPreviewDoc(doc)}
              />
            )}
          </div>
        </div>
      ) : null}

      <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  )
}
