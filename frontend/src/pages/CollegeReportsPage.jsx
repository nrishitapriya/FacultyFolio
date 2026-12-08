import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BookOpen,
  Building2,
  Clock,
  FileSpreadsheet,
  FileText,
  TrendingUp,
  Users,
} from 'lucide-react'
import { analyticsService } from '../services/analyticsService'
import { reportService } from '../services/reportService'
import { settingsService } from '../services/settingsService'
import { useAsyncData } from '../hooks/useAsyncData'
import { PageHeader } from '../components/layout/PageHeader'
import { StatCard } from '../components/layout/StatCard'
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import { PeriodFilterBar } from '../components/reports/PeriodFilterBar'
import { PerformanceChartsGrid } from '../components/charts/PerformanceChartsGrid'
import { formatHours } from '../utils/formatters'

const INITIAL_FILTERS = {
  department: '',
  period_type: 'all',
  year: '',
  start_date: '',
  end_date: '',
}

export function CollegeReportsPage() {
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [busyPdf, setBusyPdf] = useState(false)
  const [busyExcel, setBusyExcel] = useState(false)
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const { data: settings } = useAsyncData(() => settingsService.getInstitution(), [])
  const { data: analytics, loading, error, reload } = useAsyncData(
    () => analyticsService.getPerformance(filters),
    [
      filters.department,
      filters.period_type,
      filters.year,
      filters.start_date,
      filters.end_date,
    ],
  )

  const handleDownloadCollegePdf = async () => {
    setBusyPdf(true)
    setActionError('')
    try {
      const name = await reportService.downloadConsolidatedPdf(filters)
      setSuccessMsg(`Downloaded Consolidated College PDF: ${name}`)
    } catch (err) {
      setActionError(err.message || 'Unable to generate consolidated college PDF.')
    } finally {
      setBusyPdf(false)
    }
  }

  const handleDownloadCollegeExcel = async () => {
    setBusyExcel(true)
    setActionError('')
    try {
      const name = await reportService.downloadConsolidatedExcel(filters)
      setSuccessMsg(`Downloaded 6-sheet Consolidated Excel Workbook: ${name}`)
    } catch (err) {
      setActionError(err.message || 'Unable to generate consolidated college Excel.')
    } finally {
      setBusyExcel(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Mode C — Consolidated College-wide Report"
        title="Consolidated College-Wide Report"
        description="One combined institutional appraisal workbook & PDF across all departments and faculty. (Use Bulk Individual Reports if you need separate files per faculty.)"
        actions={
          <>
            <button
              type="button"
              disabled={busyExcel}
              onClick={handleDownloadCollegeExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4 text-teal-600" />
              {busyExcel ? 'Building Workbook...' : 'Consolidated Excel (6 Sheets)'}
            </button>
            <button
              type="button"
              disabled={busyPdf}
              onClick={handleDownloadCollegePdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
            >
              <FileText className="h-4 w-4" />
              {busyPdf ? 'Building PDF...' : 'Consolidated College PDF'}
            </button>
          </>
        }
      />

      <PeriodFilterBar
        filters={filters}
        onChange={setFilters}
        departments={analytics?.available_departments || []}
        years={analytics?.available_years || []}
        institutionSettings={settings}
        showDepartment
        onReset={() => setFilters(INITIAL_FILTERS)}
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      {loading ? (
        <LoadingState label="Aggregating consolidated institutional report..." />
      ) : !analytics || analytics.faculty_overview.length === 0 ? (
        <EmptyState
          title="No institutional records found"
          description="Adjust the selected filters or add faculty/FDP records."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Total Faculty" value={analytics.total_faculty} icon={Users} accent="sky" />
            <StatCard
              title="Approved FDP Records"
              value={analytics.total_approved_fdps}
              icon={BookOpen}
              accent="teal"
            />
            <StatCard
              title="Total Training Hours"
              value={formatHours(analytics.total_training_hours)}
              icon={Clock}
              accent="cyan"
            />
            <StatCard
              title="Avg FDPs / Avg Hours"
              value={`${analytics.avg_fdps_per_faculty} / ${analytics.avg_hours_per_faculty}h`}
              icon={TrendingUp}
              accent="indigo"
            />
          </div>

          {/* Department-wise Comparison Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Building2 className="h-4 w-4 text-sky-600" />
                Department-wise Comparison ({analytics.department_stats.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Faculty Count</th>
                    <th className="px-4 py-3">Participating</th>
                    <th className="px-4 py-3">Approved FDPs</th>
                    <th className="px-4 py-3">Total Hours</th>
                    <th className="px-4 py-3">Avg FDPs / Faculty</th>
                    <th className="px-4 py-3">Avg Hours / Faculty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.department_stats.map((d) => (
                    <tr key={d.department}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{d.department}</td>
                      <td className="px-4 py-3 text-slate-700">{d.faculty_count}</td>
                      <td className="px-4 py-3 text-slate-700">{d.participating_faculty}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{d.fdp_count}</td>
                      <td className="px-4 py-3 font-semibold text-teal-700">
                        {formatHours(d.total_hours)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{d.avg_fdps_per_faculty}</td>
                      <td className="px-4 py-3 text-slate-600">{formatHours(d.avg_hours_per_faculty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <PerformanceChartsGrid analytics={analytics} />

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            Need separate individual reports per faculty instead of one consolidated file?{' '}
            <Link to="/reports/bulk" className="font-semibold text-sky-700 hover:underline">
              Open Bulk Individual Reports →
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
