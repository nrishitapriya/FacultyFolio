import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Archive,
  Award,
  BookOpen,
  Building2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Files,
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

export function DepartmentReportsPage() {
  const [filters, setFilters] = useState({
    department: '',
    period_type: 'all',
    year: '',
    start_date: '',
    end_date: '',
  })
  const [busyPdf, setBusyPdf] = useState(false)
  const [busyExcel, setBusyExcel] = useState(false)
  const [busyZip, setBusyZip] = useState(false)
  const [bulkResult, setBulkResult] = useState(null)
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

  useEffect(() => {
    if (!filters.department && analytics?.available_departments?.length > 0) {
      setFilters((prev) => ({ ...prev, department: analytics.available_departments[0] }))
    }
  }, [analytics, filters.department])

  const selectedDept = filters.department

  const handleConsolidatedPdf = async () => {
    if (!selectedDept) return
    setBusyPdf(true)
    setActionError('')
    try {
      const name = await reportService.downloadConsolidatedPdf({
        ...filters,
        department: selectedDept,
      })
      setSuccessMsg(`Downloaded consolidated ${selectedDept} PDF: ${name}`)
    } catch (err) {
      setActionError(err.message || 'Failed to build consolidated department PDF.')
    } finally {
      setBusyPdf(false)
    }
  }

  const handleConsolidatedExcel = async () => {
    if (!selectedDept) return
    setBusyExcel(true)
    setActionError('')
    try {
      const name = await reportService.downloadConsolidatedExcel({
        ...filters,
        department: selectedDept,
      })
      setSuccessMsg(`Downloaded consolidated ${selectedDept} Excel workbook: ${name}`)
    } catch (err) {
      setActionError(err.message || 'Failed to build consolidated department Excel.')
    } finally {
      setBusyExcel(false)
    }
  }

  const handleDepartmentIndividualZip = async () => {
    if (!selectedDept) return
    setBusyZip(true)
    setActionError('')
    setBulkResult(null)
    try {
      const res = await reportService.runBulkAtomic({
        scope: 'department',
        department: selectedDept,
        period_type: filters.period_type || 'all',
        year: filters.year ? Number(filters.year) : null,
        start_date: filters.start_date || null,
        end_date: filters.end_date || null,
        include_pdf: true,
        include_excel: true,
      })
      setBulkResult(res)
      setSuccessMsg(
        `Generated ${res.success_count} separate individual faculty reports for ${selectedDept} Department.`,
      )
    } catch (err) {
      setActionError(err.message || 'Failed to generate department individual ZIP.')
    } finally {
      setBusyZip(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Phase 4 — Department-wise Performance Reports"
        title={selectedDept ? `${selectedDept} Department Reports` : 'Department Performance Reports'}
        description="Analyze any department dynamically from database records, download consolidated department PDF/Excel reports, or generate separate individual faculty reports + ZIP."
        actions={
          selectedDept && (
            <>
              <button
                type="button"
                disabled={busyPdf}
                onClick={handleConsolidatedPdf}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <FileText className="h-4 w-4 text-sky-600" />
                {busyPdf ? 'Building PDF...' : 'Consolidated Dept PDF'}
              </button>
              <button
                type="button"
                disabled={busyExcel}
                onClick={handleConsolidatedExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-4 w-4 text-teal-600" />
                {busyExcel ? 'Exporting...' : 'Consolidated Dept Excel'}
              </button>
              <button
                type="button"
                disabled={busyZip}
                onClick={handleDepartmentIndividualZip}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
              >
                <Files className="h-4 w-4" />
                {busyZip ? 'Generating...' : 'Dept Individual Reports + ZIP'}
              </button>
            </>
          )
        }
      />

      <PeriodFilterBar
        filters={filters}
        onChange={setFilters}
        departments={analytics?.available_departments || []}
        years={analytics?.available_years || []}
        institutionSettings={settings}
        showDepartment
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      {bulkResult && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {selectedDept} Individual Reports Batch ({bulkResult.success_count} faculty)
              </h3>
              <p className="text-xs text-slate-600">
                Each faculty member has a separate PDF and Excel file. Download individually or as one ZIP.
              </p>
            </div>
            {bulkResult.zip_report_id && (
              <button
                type="button"
                onClick={() =>
                  reportService.downloadStoredReport(
                    bulkResult.zip_report_id,
                    bulkResult.zip_filename,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
              >
                <Archive className="h-4 w-4" />
                Download {selectedDept} ZIP
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {bulkResult.items.map((item) => (
              <div
                key={item.faculty_id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
              >
                <span className="font-medium text-slate-800">
                  {item.faculty_name} ({item.employee_id})
                </span>
                {item.pdf_report_id && (
                  <button
                    type="button"
                    onClick={() =>
                      reportService.downloadStoredReport(item.pdf_report_id, item.pdf_filename)
                    }
                    className="inline-flex items-center gap-0.5 font-semibold text-sky-700 hover:underline"
                  >
                    <Download className="h-3 w-3" /> PDF
                  </button>
                )}
                {item.excel_report_id && (
                  <button
                    type="button"
                    onClick={() =>
                      reportService.downloadStoredReport(item.excel_report_id, item.excel_filename)
                    }
                    className="inline-flex items-center gap-0.5 font-semibold text-teal-700 hover:underline"
                  >
                    <Download className="h-3 w-3" /> XLSX
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <LoadingState label="Computing department performance metrics..." />
      ) : !analytics || analytics.faculty_overview.length === 0 ? (
        <EmptyState
          title="No department records found"
          description="Select an available department from the database or adjust the selected period."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Department Faculty"
              value={analytics.total_faculty}
              icon={Users}
              accent="sky"
            />
            <StatCard
              title="Approved FDPs"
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
              title="Avg FDPs / Hours per Faculty"
              value={`${analytics.avg_fdps_per_faculty} / ${analytics.avg_hours_per_faculty}h`}
              icon={TrendingUp}
              accent="indigo"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-teal-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                Highest Participation
              </p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {analytics.highest_participation
                  ? `${analytics.highest_participation.faculty_name} (${analytics.highest_participation.employee_id})`
                  : 'N/A'}
              </p>
              <p className="text-xs text-slate-600">
                {analytics.highest_participation
                  ? `${analytics.highest_participation.fdp_count} FDPs · ${formatHours(analytics.highest_participation.total_hours)}`
                  : ''}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Lowest Participation
              </p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {analytics.lowest_participation
                  ? `${analytics.lowest_participation.faculty_name} (${analytics.lowest_participation.employee_id})`
                  : 'N/A'}
              </p>
              <p className="text-xs text-slate-600">
                {analytics.lowest_participation
                  ? `${analytics.lowest_participation.fdp_count} FDPs · ${formatHours(analytics.lowest_participation.total_hours)}`
                  : ''}
              </p>
            </div>
          </div>

          <PerformanceChartsGrid analytics={analytics} />

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Building2 className="h-4 w-4 text-sky-600" />
                Faculty-wise Comparison ({analytics.faculty_overview.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Faculty</th>
                    <th className="px-4 py-3">Employee ID</th>
                    <th className="px-4 py-3">Designation</th>
                    <th className="px-4 py-3">Approved FDPs</th>
                    <th className="px-4 py-3">Training Hours</th>
                    <th className="px-4 py-3 text-right">Individual Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.faculty_overview.map((f) => (
                    <tr key={f.faculty_id}>
                      <td className="px-4 py-3 font-medium text-slate-900">{f.faculty_name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{f.employee_id}</td>
                      <td className="px-4 py-3 text-slate-600">{f.designation}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{f.total_fdps}</td>
                      <td className="px-4 py-3 font-semibold text-teal-700">
                        {formatHours(f.total_training_hours)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/reports/individual?facultyId=${f.faculty_id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline"
                        >
                          <Award className="h-3.5 w-3.5" />
                          Open Individual
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
