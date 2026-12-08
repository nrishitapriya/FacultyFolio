import { Link } from 'react-router-dom'
import { BookOpen, Clock, Layers, Users, Upload, UserPlus, FilePlus2 } from 'lucide-react'
import { dashboardService } from '../services/dashboardService'
import { fdpService } from '../services/fdpService'
import { useAsyncData } from '../hooks/useAsyncData'
import { PageHeader } from '../components/layout/PageHeader'
import { StatCard } from '../components/layout/StatCard'
import { EmptyState, ErrorBanner, LoadingState } from '../components/layout/StatusBanner'
import { CategoryHoursChart } from '../components/charts/CategoryHoursChart'
import { YearTrendChart } from '../components/charts/YearTrendChart'
import { FdpTable } from '../components/fdp/FdpTable'
import { formatHours } from '../utils/formatters'

export function DashboardPage() {
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [summary, recentFdps] = await Promise.all([
      dashboardService.getSummary(),
      fdpService.getAll(),
    ])
    return { summary, recentFdps: recentFdps.slice(0, 6) }
  }, [])

  return (
    <div>
      <PageHeader
        eyebrow="Academic Overview"
        title="Faculty Development Dashboard"
        description="Consolidated institution-wide metrics across faculty members, FDP categories, durations, and years."
        actions={
          <>
            <Link
              to="/bulk-upload"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4 text-teal-600" />
              Bulk Upload
            </Link>
            <Link
              to="/faculty/add"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <UserPlus className="h-4 w-4 text-sky-600" />
              Add Faculty
            </Link>
            <Link
              to="/fdps/add"
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700"
            >
              <FilePlus2 className="h-4 w-4" />
              Add FDP Record
            </Link>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={reload} />

      {loading ? (
        <LoadingState label="Loading dashboard metrics..." />
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Total Faculty"
              value={data.summary.total_faculty}
              subtitle="Registered profiles"
              icon={Users}
              accent="sky"
            />
            <StatCard
              title="Total FDP Records"
              value={data.summary.total_fdp_count}
              subtitle="Logged development programs"
              icon={BookOpen}
              accent="teal"
            />
            <StatCard
              title="Total FDP Hours"
              value={formatHours(data.summary.total_fdp_hours)}
              subtitle="Verified training duration"
              icon={Clock}
              accent="cyan"
            />
            <StatCard
              title="Categories Active"
              value={data.summary.category_stats.length}
              subtitle="Distinct program types"
              icon={Layers}
              accent="indigo"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <CategoryHoursChart data={data.summary.category_stats} variant="bar" />
            <YearTrendChart data={data.summary.year_stats} />
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Recent FDP Records</h2>
                <p className="text-xs text-slate-500">
                  Latest Faculty Development Programs recorded in the system
                </p>
              </div>
              <Link
                to="/fdps"
                className="text-sm font-medium text-sky-700 hover:text-teal-700 hover:underline"
              >
                View all records →
              </Link>
            </div>

            {data.recentFdps.length === 0 ? (
              <EmptyState
                title="No FDP records yet"
                description="Register faculty members and add their FDP records or upload a CSV to populate the dashboard."
                action={
                  <Link
                    to="/fdps/add"
                    className="inline-flex rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
                  >
                    Add First FDP Record
                  </Link>
                }
              />
            ) : (
              <FdpTable records={data.recentFdps} showFaculty />
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
