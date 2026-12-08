import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Archive,
  CheckSquare,
  Download,
  FileSpreadsheet,
  FileText,
  Files,
  RefreshCw,
  Square,
  Users,
} from 'lucide-react'
import { analyticsService } from '../services/analyticsService'
import { reportService } from '../services/reportService'
import { settingsService } from '../services/settingsService'
import { useAsyncData } from '../hooks/useAsyncData'
import { PageHeader } from '../components/layout/PageHeader'
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import { PeriodFilterBar } from '../components/reports/PeriodFilterBar'
import { formatHours } from '../utils/formatters'

const INITIAL_FILTERS = {
  department: '',
  period_type: 'all',
  year: '',
  start_date: '',
  end_date: '',
  search: '',
}

export function BulkIndividualReportsPage() {
  const [searchParams] = useSearchParams()
  const autoRunAll = searchParams.get('action') === 'all'
  const autoTriggeredRef = useRef(false)

  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [selectedIds, setSelectedIds] = useState([])
  const [includePdf, setIncludePdf] = useState(true)
  const [includeExcel, setIncludeExcel] = useState(true)

  const [running, setRunning] = useState(false)
  const [progressState, setProgressState] = useState(null)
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
      filters.search,
    ],
  )

  const facultyRows = useMemo(() => analytics?.faculty_overview || [], [analytics])
  const allVisibleIds = useMemo(() => facultyRows.map((f) => f.faculty_id), [facultyRows])

  const allSelected =
    allVisibleIds.length > 0 && allVisibleIds.every((id) => selectedIds.includes(id))

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([])
    } else {
      setSelectedIds(allVisibleIds)
    }
  }

  const toggleOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const runBulkGeneration = async (scopeMode, overrideDepartment = null) => {
    if (!includePdf && !includeExcel) {
      setActionError('Enable at least one output format (Individual PDF and/or Excel).')
      return
    }
    if (scopeMode === 'selected' && selectedIds.length === 0) {
      setActionError('Select at least one faculty member using the checkboxes below.')
      return
    }

    setActionError('')
    setSuccessMsg('')
    setRunning(true)

    try {
      const prep = await reportService.prepareBulk({
        scope: scopeMode,
        faculty_ids: scopeMode === 'selected' ? selectedIds : [],
        department: overrideDepartment ?? (filters.department || null),
        period_type: filters.period_type || 'all',
        year: filters.year ? Number(filters.year) : null,
        start_date: filters.start_date || null,
        end_date: filters.end_date || null,
        include_pdf: includePdf,
        include_excel: includeExcel,
      })

      const initialItems = prep.targets.map((t) => ({
        faculty_id: t.faculty_id,
        faculty_name: t.faculty_name,
        employee_id: t.employee_id,
        department: t.department,
        status: 'PENDING',
        pdf_report_id: null,
        pdf_filename: null,
        excel_report_id: null,
        excel_filename: null,
        fdp_count: 0,
        total_hours: 0,
        error_message: null,
      }))

      setProgressState({
        batch_id: prep.batch_id,
        scope: prep.scope,
        department: prep.department,
        period_label: prep.period_label,
        date_from: prep.date_from,
        date_to: prep.date_to,
        total_selected: prep.total_selected,
        generated_count: 0,
        remaining_count: prep.total_selected,
        success_count: 0,
        failed_count: 0,
        zip_report_id: null,
        zip_filename: null,
        items: initialItems,
      })

      const collectedReportIds = []
      const updatedItems = [...initialItems]

      for (let i = 0; i < prep.targets.length; i += 1) {
        const target = prep.targets[i]
        let itemResult
        try {
          itemResult = await reportService.generateBulkFacultyItem(prep.batch_id, target.faculty_id, {
            period_type: filters.period_type || 'all',
            year: filters.year || '',
            start_date: filters.start_date || '',
            end_date: filters.end_date || '',
            include_pdf: includePdf,
            include_excel: includeExcel,
          })
        } catch (err) {
          itemResult = {
            faculty_id: target.faculty_id,
            faculty_name: target.faculty_name,
            employee_id: target.employee_id,
            department: target.department,
            status: 'FAILED',
            error_message: err.message || 'Generation error',
          }
        }

        updatedItems[i] = itemResult
        if (itemResult.pdf_report_id) collectedReportIds.push(itemResult.pdf_report_id)
        if (itemResult.excel_report_id) collectedReportIds.push(itemResult.excel_report_id)

        const doneCount = i + 1
        const okCount = updatedItems.filter((x) => x.status === 'COMPLETED').length
        const failCount = updatedItems.filter((x) => x.status === 'FAILED').length

        setProgressState((prev) => ({
          ...prev,
          generated_count: doneCount,
          remaining_count: prep.total_selected - doneCount,
          success_count: okCount,
          failed_count: failCount,
          items: [...updatedItems],
        }))
      }

      const zipRes = await reportService.finalizeBulkZip({
        batch_id: prep.batch_id,
        scope: prep.scope,
        department: prep.department,
        period_label: prep.period_label,
        date_from: prep.date_from,
        date_to: prep.date_to,
        report_ids: collectedReportIds,
        include_excel: includeExcel,
      })

      setProgressState((prev) => ({
        ...prev,
        zip_report_id: zipRes.zip_report_id,
        zip_filename: zipRes.zip_filename,
      }))
      setSuccessMsg(
        `Generated separate individual reports for ${updatedItems.filter((x) => x.status === 'COMPLETED').length} of ${prep.total_selected} faculty members.`,
      )
    } catch (err) {
      setActionError(err.message || 'Bulk individual report generation failed.')
    } finally {
      setRunning(false)
    }
  }

  useEffect(() => {
    if (autoRunAll && !autoTriggeredRef.current && analytics?.faculty_overview?.length > 0 && !running) {
      autoTriggeredRef.current = true
      setSelectedIds(analytics.faculty_overview.map((f) => f.faculty_id))
      runBulkGeneration('all')
    }
  }, [autoRunAll, analytics]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleRetryOne = async (facultyId) => {
    if (!progressState) return
    setActionError('')
    try {
      const retried = await reportService.generateBulkFacultyItem(
        progressState.batch_id,
        facultyId,
        {
          period_type: filters.period_type || 'all',
          year: filters.year || '',
          start_date: filters.start_date || '',
          end_date: filters.end_date || '',
          include_pdf: includePdf,
          include_excel: includeExcel,
        },
      )
      const nextItems = progressState.items.map((item) =>
        item.faculty_id === facultyId ? retried : item,
      )
      const allIds = []
      nextItems.forEach((item) => {
        if (item.pdf_report_id) allIds.push(item.pdf_report_id)
        if (item.excel_report_id) allIds.push(item.excel_report_id)
      })
      const zipRes = await reportService.finalizeBulkZip({
        batch_id: progressState.batch_id,
        scope: progressState.scope,
        department: progressState.department,
        period_label: progressState.period_label,
        date_from: progressState.date_from,
        date_to: progressState.date_to,
        report_ids: allIds,
        include_excel: includeExcel,
      })
      setProgressState((prev) => ({
        ...prev,
        success_count: nextItems.filter((x) => x.status === 'COMPLETED').length,
        failed_count: nextItems.filter((x) => x.status === 'FAILED').length,
        zip_report_id: zipRes.zip_report_id,
        zip_filename: zipRes.zip_filename,
        items: nextItems,
      }))
    } catch (err) {
      setActionError(err.message || 'Retry failed for selected faculty member.')
    }
  }

  const pct =
    progressState && progressState.total_selected > 0
      ? Math.round((progressState.generated_count / progressState.total_selected) * 100)
      : 0

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Mode B — Bulk Individual Faculty Reports"
        title="Bulk Individual Faculty Performance Reports"
        description="Generate a separate PDF and Excel performance report for every selected faculty member — never combined into one file — and download individually or together as one ZIP archive."
        actions={
          <button
            type="button"
            disabled={running || !facultyRows.length}
            onClick={() => runBulkGeneration('all')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
          >
            <Files className="h-4 w-4" />
            Generate All Faculty Individual Reports
          </button>
        }
      />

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

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-5">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={includePdf}
              onChange={(e) => setIncludePdf(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-sky-600"
            />
            Generate Separate Individual PDFs
          </label>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={includeExcel}
              onChange={(e) => setIncludeExcel(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-600"
            />
            Generate Separate Individual Excel Files (Include in ZIP)
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={running || selectedIds.length === 0}
            onClick={() => runBulkGeneration('selected')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            <Users className="h-4 w-4" />
            Generate Individual Reports ({selectedIds.length} selected)
          </button>
          {filters.department && (
            <button
              type="button"
              disabled={running}
              onClick={() => runBulkGeneration('department', filters.department)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
            >
              Generate {filters.department} Individual Reports
            </button>
          )}
        </div>
      </div>

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      {/* Progress & Download Results Panel */}
      {progressState && (
        <div className="space-y-4 rounded-xl border border-sky-200 bg-sky-50/40 p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Bulk Generation Progress — {progressState.period_label}
              </h2>
              <p className="text-xs text-slate-600">
                Total Selected: <strong>{progressState.total_selected}</strong> · Generated:{' '}
                <strong>{progressState.generated_count}</strong> · Remaining:{' '}
                <strong>{progressState.remaining_count}</strong> · Successful:{' '}
                <strong className="text-teal-700">{progressState.success_count}</strong> · Failed:{' '}
                <strong className="text-rose-700">{progressState.failed_count}</strong>
              </p>
            </div>
            {progressState.zip_report_id && (
              <button
                type="button"
                onClick={() =>
                  reportService.downloadStoredReport(
                    progressState.zip_report_id,
                    progressState.zip_filename,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700"
              >
                <Archive className="h-4 w-4" />
                Download All Reports as ZIP
              </button>
            )}
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-600 to-teal-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3.5 py-2.5">Faculty Member</th>
                  <th className="px-3.5 py-2.5">Emp ID</th>
                  <th className="px-3.5 py-2.5">Dept</th>
                  <th className="px-3.5 py-2.5">FDPs / Hours</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Individual Downloads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {progressState.items.map((item) => (
                  <tr key={item.faculty_id}>
                    <td className="px-3.5 py-2.5 font-medium text-slate-900">
                      {item.faculty_name}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-600">
                      {item.employee_id}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-600">{item.department}</td>
                    <td className="px-3.5 py-2.5 text-slate-700">
                      {item.fdp_count} FDPs · {formatHours(item.total_hours)}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 font-semibold ${
                          item.status === 'COMPLETED'
                            ? 'bg-teal-50 text-teal-700'
                            : item.status === 'FAILED'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {item.pdf_report_id && (
                          <button
                            type="button"
                            onClick={() =>
                              reportService.downloadStoredReport(
                                item.pdf_report_id,
                                item.pdf_filename,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2 py-1 font-semibold text-sky-700 hover:bg-sky-100"
                          >
                            <Download className="h-3 w-3" />
                            PDF
                          </button>
                        )}
                        {item.excel_report_id && (
                          <button
                            type="button"
                            onClick={() =>
                              reportService.downloadStoredReport(
                                item.excel_report_id,
                                item.excel_filename,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-teal-200 bg-teal-50 px-2 py-1 font-semibold text-teal-700 hover:bg-teal-100"
                          >
                            <FileSpreadsheet className="h-3 w-3" />
                            Excel
                          </button>
                        )}
                        {item.status === 'FAILED' && (
                          <button
                            type="button"
                            onClick={() => handleRetryOne(item.faculty_id)}
                            className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Retry
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Faculty Selection Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Select Faculty Members ({facultyRows.length} eligible)
            </h3>
            <p className="text-xs text-slate-500">
              {selectedIds.length} faculty selected. Faculty with zero FDPs still receive an individual report stating no records exist for the selected period.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {allSelected ? (
                <>
                  <Square className="h-3.5 w-3.5 text-slate-500" />
                  Clear Selection
                </>
              ) : (
                <>
                  <CheckSquare className="h-3.5 w-3.5 text-sky-600" />
                  Select All ({facultyRows.length})
                </>
              )}
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Clear ({selectedIds.length})
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading eligible faculty..." />
          </div>
        ) : facultyRows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching faculty found"
              description="Adjust department or search filters above."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                  </th>
                  <th className="px-4 py-3">Faculty Name</th>
                  <th className="px-4 py-3">Employee ID</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">Total FDPs</th>
                  <th className="px-4 py-3">Training Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {facultyRows.map((row) => {
                  const checked = selectedIds.includes(row.faculty_id)
                  return (
                    <tr
                      key={row.faculty_id}
                      className={checked ? 'bg-sky-50/50' : 'hover:bg-slate-50'}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOne(row.faculty_id)}
                          className="h-4 w-4 rounded border-slate-300 text-sky-600"
                        />
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{row.faculty_name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {row.employee_id}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{row.department}</td>
                      <td className="px-4 py-3 text-slate-600">{row.designation}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{row.total_fdps}</td>
                      <td className="px-4 py-3 font-semibold text-teal-700">
                        {formatHours(row.total_training_hours)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
