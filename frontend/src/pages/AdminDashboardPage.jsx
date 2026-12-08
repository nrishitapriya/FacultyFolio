import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  Award,
  BookOpen,
  Building2,
  Clock,
  FileSpreadsheet,
  FileText,
  Files,
  Layers,
  RefreshCw,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react'
import { analyticsService } from '../services/analyticsService'
import { settingsService } from '../services/settingsService'
import { useAsyncData } from '../hooks/useAsyncData'
import { PageHeader } from '../components/layout/PageHeader'
import { StatCard } from '../components/layout/StatCard'
import { EmptyState, ErrorBanner, LoadingState } from '../components/layout/StatusBanner'
import { PeriodFilterBar } from '../components/reports/PeriodFilterBar'
import { PerformanceChartsGrid } from '../components/charts/PerformanceChartsGrid'
import { formatHours } from '../utils/formatters'

const INITIAL_FILTERS = {
  department: '',
  period_type: 'all',
  year: '',
  start_date: '',
  end_date: '',
  search: '',
}

export function AdminDashboardPage() {
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [sortField, setSortField] = useState('total_training_hours')
  const [sortDir, setSortDir] = useState('desc')

  const { data: settings } = useAsyncData(() => settingsService.getInstitution(), [])

  const { data: analytics, loading, error, reload } = useAsyncData(
    () => analyticsService.getPerformance(filters),
    [
      filters.department,
      filters.period_type,
      filters.year,
      filters.start_date,
      filters.end_date,
      filters.search,
    ],
  )

  const sortedFacultyRows = useMemo(() => {
    const rows = [...(analytics?.faculty_overview || [])]
    rows.sort((a, b) => {
      const av = a[sortField]
      const bv = b[sortField]
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av
      }
      return sortDir === 'asc'
        ? String(av || '').localeCompare(String(bv || ''))
        : String(bv || '').localeCompare(String(av || ''))
    })
    return rows
  }, [analytics, sortField, sortDir])

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir(field === 'faculty_name' || field === 'department' ? 'asc' : 'desc')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={settings?.institution_name || 'Administrator Console'}
        title="College-Wide Faculty Performance Dashboard"
        description="Dynamic college-wide analytics across departments, approved FDP participation, and report generation."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={reload}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Records
            </button>
            <Link
              to="/reports/bulk?action=all"
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700"
            >
              <Files className="h-4 w-4" />
              Generate All Faculty Individual Reports
            </Link>
          </div>
        }
      />

      {/* Faculty Performance Reports Quick Actions Hub (Phase 11 / Req H) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Faculty Performance Reports — Quick Actions
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <Link
            to="/reports/individual"
            className="flex items-center gap-2.5 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:border-sky-300 hover:bg-sky-50"
          >
            <FileText className="h-4 w-4 shrink-0 text-sky-600" />
            Generate Individual Faculty Report
          </Link>
          <Link
            to="/reports/bulk"
            className="flex items-center gap-2.5 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:border-teal-300 hover:bg-teal-50"
          >
            <Users className="h-4 w-4 shrink-0 text-teal-600" />
            Generate Reports for Selected Faculty
          </Link>
          <Link
            to="/reports/bulk?action=all"
            className="flex items-center gap-2.5 rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-sm font-semibold text-sky-800 hover:bg-sky-100"
          >
            <Files className="h-4 w-4 shrink-0 text-sky-700" />
            Generate All Faculty Individual Reports
          </Link>
          <Link
            to="/reports/department?mode=bulk"
            className="flex items-center gap-2.5 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:border-teal-300 hover:bg-teal-50"
          >
            <Building2 className="h-4 w-4 shrink-0 text-teal-600" />
            Generate Department-wise Individual Reports
          </Link>
          <Link
            to="/reports/department"
            className="flex items-center gap-2.5 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:border-sky-300 hover:bg-sky-50"
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-sky-600" />
            Generate Consolidated Department Report
          </Link>
          <Link
            to="/reports/college"
            className="flex items-center gap-2.5 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:border-teal-300 hover:bg-teal-50"
          >
            <Award className="h-4 w-4 shrink-0 text-teal-600" />
            Generate Consolidated College Report
          </Link>
        </div>
      </div>

      <PeriodFilterBar
        filters={filters}
        onChange={setFilters}
        departments={analytics?.available_departments || []}
        years={analytics?.available_years || []}
        institutionSettings={settings}
        showDepartment
        showSearch
        onReset={() => setFilters(INITIAL_FILTERS)}
      />

      <ErrorBanner message={error} onRetry={reload} />

      {loading ? (
        <LoadingState label="Computing live college-wide performance metrics..." />
      ) : analytics ? (
        <>
          <div className="rounded-lg border border-sky-100 bg-sky-50/60 px-4 py-2.5 text-xs text-sky-900">
            Active Scope:{' '}
            <strong>
              {analytics.selected_department
                ? `${analytics.selected_department} Department`
                : 'All Departments'}
            </strong>{' '}
            · Period: <strong>{analytics.resolved_period.period_label}</strong> · Approved FDP records only.
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total Faculty Members"
              value={analytics.total_faculty}
              subtitle="In selected scope"
              icon={Users}
              accent="sky"
            />
            <StatCard
              title="Total Approved FDP Records"
              value={analytics.total_approved_fdps}
              subtitle="Verified records only"
              icon={BookOpen}
              accent="teal"
            />
            <StatCard
              title="Total Training Hours"
              value={formatHours(analytics.total_training_hours)}
              subtitle="Verified FDP duration"
              icon={Clock}
              accent="cyan"
            />
            <StatCard
              title="Total Departments"
              value={analytics.total_departments}
              subtitle="From database profiles"
              icon={Building2}
              accent="indigo"
            />
            <StatCard
              title="Faculty Participation"
              value={analytics.total_faculty_participation}
              subtitle="With ≥ 1 approved FDP"
              icon={UserCheck}
              accent="teal"
            />
            <StatCard
              title="Avg FDPs / Faculty"
              value={analytics.avg_fdps_per_faculty}
              subtitle="Completed average"
              icon={Layers}
              accent="sky"
            />
            <StatCard
              title="Avg Training Hours / Faculty"
              value={formatHours(analytics.avg_hours_per_faculty)}
              subtitle="Hours per faculty member"
              icon={TrendingUp}
              accent="cyan"
            />
            <StatCard
              title="Highest Participation"
              value={analytics.highest_participation?.employee_id || '—'}
              subtitle={
                analytics.highest_participation
                  ? `${analytics.highest_participation.faculty_name} (${analytics.highest_participation.total_hours} hrs)`
                  : 'No records'
              }
              icon={Activity}
              accent="indigo"
            />
          </div>

          <PerformanceChartsGrid analytics={analytics} />

          {/* Faculty Performance Table (Phase 2.3) */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Faculty Performance Overview ({sortedFacultyRows.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Click column headers to sort, or open any faculty member&apos;s individual performance report directly.
                </p>
              </div>
            </div>

            {sortedFacultyRows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No matching faculty found"
                  description="Adjust the department, search, or date filters above."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th
                        onClick={() => handleSort('faculty_name')}
                        className="cursor-pointer px-4 py-3 hover:text-sky-700"
                      >
                        Faculty Name
                      </th>
                      <th className="px-4 py-3">Employee ID</th>
                      <th
                        onClick={() => handleSort('department')}
                        className="cursor-pointer px-4 py-3 hover:text-sky-700"
                      >
                        Department
                      </th>
                      <th className="px-4 py-3">Designation</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Registration</th>
                      <th
                        onClick={() => handleSort('total_fdps')}
                        className="cursor-pointer px-4 py-3 hover:text-sky-700"
                      >
                        Total FDPs
                      </th>
                      <th
                        onClick={() => handleSort('total_training_hours')}
                        className="cursor-pointer px-4 py-3 hover:text-sky-700"
                      >
                        Training Hours
                      </th>
                      <th className="px-4 py-3">Workshops</th>
                      <th className="px-4 py-3">Seminars</th>
                      <th className="px-4 py-3">Conferences</th>
                      <th className="px-4 py-3">Certifications</th>
                      <th className="px-4 py-3 text-right">Individual Report</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {sortedFacultyRows.map((row) => (
                      <tr key={row.faculty_id} className="hover:bg-sky-50/40">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {row.faculty_name}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {row.employee_id}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.department}</td>
                        <td className="px-4 py-3 text-slate-600">{row.designation}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{row.email}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                              row.registration_method === 'COLLEGE_PASSWORD'
                                ? 'bg-teal-50 text-teal-700 ring-teal-200'
                                : 'bg-slate-100 text-slate-700 ring-slate-200'
                            }`}
                          >
                            {row.registration_method === 'COLLEGE_PASSWORD'
                              ? 'Self-Registered'
                              : 'Admin Added'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{row.total_fdps}</td>
                        <td className="px-4 py-3 font-semibold text-teal-700">
                          {formatHours(row.total_training_hours)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{row.workshops}</td>
                        <td className="px-4 py-3 text-slate-600">{row.seminars}</td>
                        <td className="px-4 py-3 text-slate-600">{row.conferences}</td>
                        <td className="px-4 py-3 text-slate-600">{row.certifications}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Link
                            to={`/reports/individual?facultyId=${row.faculty_id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Open Report
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}
