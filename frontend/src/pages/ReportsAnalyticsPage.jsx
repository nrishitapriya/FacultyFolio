import { useEffect, useMemo, useState } from 'react'
import {
  Archive,
  BarChart3,
  BookOpen,
  Building2,
  CheckSquare,
  Clock,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Files,
  RefreshCw,
  Sparkles,
  Square,
  UserCheck,
  Users,
} from 'lucide-react'
import { analyticsService } from '../services/analyticsService'
import { ragService } from '../services/ragService'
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

const REPORT_MODES = [
  {
    id: 'single',
    title: 'Mode A: Single Faculty Report',
    subtitle:
      'Individual PDF & Excel, Certificate & Program Summary, month-wise stats, and RAG AI summary for one faculty member.',
    icon: UserCheck,
  },
  {
    id: 'bulk',
    title: 'Mode B: Bulk Individual Reports',
    subtitle:
      'Separate individual PDFs/Excels (ZIP), ONE Combined PDF (with per-faculty page breaks), or Combined multi-sheet Excel for selected faculty.',
    icon: Files,
  },
  {
    id: 'college',
    title: 'Mode C: Consolidated College Report',
    subtitle:
      'Institution-wide analytical PDF & Excel covering all faculty, departments, categories, monthly trends, and RAG College Insights.',
    icon: Building2,
  },
]

const INITIAL_FILTERS = {
  department: '',
  period_type: 'all',
  year: '',
  start_date: '',
  end_date: '',
  search: '',
}

export function ReportsAnalyticsPage() {
  const [reportMode, setReportMode] = useState('bulk')
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [singleFacultyId, setSingleFacultyId] = useState('')
  const [selectedIds, setSelectedIds] = useState([])
  const [includeExcelInZip, setIncludeExcelInZip] = useState(true)

  const [singlePreview, setSinglePreview] = useState(null)
  const [ragSummary, setRagSummary] = useState(null)
  const [collegeRag, setCollegeRag] = useState(null)
  const [busyAction, setBusyAction] = useState(false)
  const [bulkProgress, setBulkProgress] = useState(null)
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

  useEffect(() => {
    if (!singleFacultyId && facultyRows.length > 0) {
      setSingleFacultyId(String(facultyRows[0].faculty_id))
    } else if (
      singleFacultyId &&
      facultyRows.length > 0 &&
      !facultyRows.some((f) => String(f.faculty_id) === String(singleFacultyId))
    ) {
      setSingleFacultyId(String(facultyRows[0].faculty_id))
    }
  }, [facultyRows, singleFacultyId])

  useEffect(() => {
    if (reportMode !== 'single' || !singleFacultyId) return
    let active = true
    reportService
      .previewIndividual(singleFacultyId, filters)
      .then((res) => {
        if (active) setSinglePreview(res)
      })
      .catch(() => {
        if (active) setSinglePreview(null)
      })
    setRagSummary(null)
    return () => {
      active = false
    }
  }, [
    reportMode,
    singleFacultyId,
    filters.period_type,
    filters.year,
    filters.start_date,
    filters.end_date,
  ])

  const selectAll = () => setSelectedIds(allVisibleIds)
  const deselectAll = () => setSelectedIds([])
  const toggleOne = (id) =>
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )

  const buildPeriodPayload = () => ({
    department: filters.department || null,
    period_type: filters.period_type || 'all',
    year: filters.year ? Number(filters.year) : null,
    start_date: filters.start_date || null,
    end_date: filters.end_date || null,
  })

  const handleGenerateSingle = async (format) => {
    if (!singleFacultyId) {
      setActionError('Select a faculty member first.')
      return
    }
    setBusyAction(true)
    setActionError('')
    setSuccessMsg('')
    try {
      if (format === 'pdf') {
        const name = await reportService.downloadPdf(singleFacultyId, filters)
        setSuccessMsg(`Generated Single Faculty PDF: ${name}`)
      } else if (format === 'excel') {
        const name = await reportService.downloadExcel(singleFacultyId, filters)
        setSuccessMsg(`Generated Single Faculty Excel: ${name}`)
      } else if (format === 'rag') {
        const res = await ragService.getFacultySummary(singleFacultyId, filters)
        setRagSummary(res)
        if (!res.used_fallback && res.ai_source === 'groq_rag') {
          setSuccessMsg(
            `Generated RAG summary via ${res.groq_model || 'Groq'} (${res.chunk_count_retrieved} retrieved chunks via ${res.embedding_model}).`,
          )
        } else {
          setActionError(
            `Groq RAG generation did not run (${res.model_error || 'fallback active'}). Displayed grounded retrieval fallback from ${res.chunk_count_retrieved} chunk(s).`,
          )
        }
      }
    } catch (err) {
      setActionError(err.message || 'Unable to generate single faculty report.')
    } finally {
      setBusyAction(false)
    }
  }

  const handleGenerateBulkZip = async () => {
    if (selectedIds.length === 0) {
      setActionError('Select at least one faculty member first.')
      return
    }
    setBusyAction(true)
    setActionError('')
    setSuccessMsg('')
    try {
      const prep = await reportService.prepareBulk({
        scope: 'selected',
        faculty_ids: selectedIds,
        ...buildPeriodPayload(),
        include_pdf: true,
        include_excel: includeExcelInZip,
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

      setBulkProgress({
        batch_id: prep.batch_id,
        period_label: prep.period_label,
        date_from: prep.date_from,
        date_to: prep.date_to,
        total_selected: prep.total_selected,
        generated_count: 0,
        success_count: 0,
        failed_count: 0,
        zip_report_id: null,
        zip_filename: null,
        items: initialItems,
      })

      const collectedIds = []
      const updated = [...initialItems]

      for (let idx = 0; idx < prep.targets.length; idx += 1) {
        const target = prep.targets[idx]
        let stepRes
        try {
          stepRes = await reportService.generateBulkFacultyItem(prep.batch_id, target.faculty_id, {
            ...filters,
            include_pdf: true,
            include_excel: includeExcelInZip,
          })
        } catch (err) {
          stepRes = {
            faculty_id: target.faculty_id,
            faculty_name: target.faculty_name,
            employee_id: target.employee_id,
            department: target.department,
            status: 'FAILED',
            error_message: err.message || 'Generation failed',
          }
        }
        updated[idx] = stepRes
        if (stepRes.pdf_report_id) collectedIds.push(stepRes.pdf_report_id)
        if (stepRes.excel_report_id) collectedIds.push(stepRes.excel_report_id)

        setBulkProgress((prev) => ({
          ...prev,
          generated_count: idx + 1,
          success_count: updated.filter((x) => x.status === 'COMPLETED').length,
          failed_count: updated.filter((x) => x.status === 'FAILED').length,
          items: [...updated],
        }))
      }

      const zipRes = await reportService.finalizeBulkZip({
        batch_id: prep.batch_id,
        scope: 'selected',
        department: filters.department || null,
        period_label: prep.period_label,
        date_from: prep.date_from,
        date_to: prep.date_to,
        report_ids: collectedIds,
        include_excel: includeExcelInZip,
      })

      setBulkProgress((prev) => ({
        ...prev,
        zip_report_id: zipRes.zip_report_id,
        zip_filename: zipRes.zip_filename,
      }))
      const okCount = updated.filter((x) => x.status === 'COMPLETED').length
      const failCount = updated.filter((x) => x.status === 'FAILED').length
      setSuccessMsg(
        `Generated ${okCount} separate individual report set(s) out of ${prep.total_selected} selected faculty${
          failCount > 0 ? ` (${failCount} failed)` : ''
        }.`,
      )
    } catch (err) {
      setActionError(err.message || 'Bulk ZIP generation failed.')
    } finally {
      setBusyAction(false)
    }
  }

  const handleRetryFailedItem = async (facultyId) => {
    if (!bulkProgress) return
    setActionError('')
    try {
      const retried = await reportService.generateBulkFacultyItem(
        bulkProgress.batch_id,
        facultyId,
        {
          ...filters,
          include_pdf: true,
          include_excel: includeExcelInZip,
        },
      )
      const nextItems = bulkProgress.items.map((it) =>
        it.faculty_id === facultyId ? retried : it,
      )
      const ids = []
      nextItems.forEach((it) => {
        if (it.pdf_report_id) ids.push(it.pdf_report_id)
        if (it.excel_report_id) ids.push(it.excel_report_id)
      })
      const zipRes = await reportService.finalizeBulkZip({
        batch_id: bulkProgress.batch_id,
        scope: 'selected',
        department: filters.department || null,
        period_label: bulkProgress.period_label,
        date_from: bulkProgress.date_from,
        date_to: bulkProgress.date_to,
        report_ids: ids,
        include_excel: includeExcelInZip,
      })
      setBulkProgress((prev) => ({
        ...prev,
        success_count: nextItems.filter((x) => x.status === 'COMPLETED').length,
        failed_count: nextItems.filter((x) => x.status === 'FAILED').length,
        zip_report_id: zipRes.zip_report_id,
        zip_filename: zipRes.zip_filename,
        items: nextItems,
      }))
    } catch (err) {
      setActionError(err.message || 'Retry failed for faculty member.')
    }
  }

  const handleCombinedSelected = async (format) => {
    if (selectedIds.length === 0) {
      setActionError('Select at least one faculty member first.')
      return
    }
    setBusyAction(true)
    setActionError('')
    setSuccessMsg('')
    try {
      const payload = {
        scope: 'selected',
        faculty_ids: selectedIds,
        ...buildPeriodPayload(),
      }
      if (format === 'pdf') {
        const name = await reportService.postConsolidatedPdf(payload)
        setSuccessMsg(
          `Downloaded ONE Combined PDF (${selectedIds.length} faculty sections): ${name}`,
        )
      } else if (format === 'combined-excel') {
        const name = await reportService.postCombinedExcel(payload)
        setSuccessMsg(
          `Downloaded Combined Excel Workbook (separate worksheet per faculty): ${name}`,
        )
      }
    } catch (err) {
      setActionError(err.message || 'Combined report generation failed.')
    } finally {
      setBusyAction(false)
    }
  }

  const handleCollegeAction = async (actionType) => {
    setBusyAction(true)
    setActionError('')
    setSuccessMsg('')
    try {
      if (actionType === 'pdf') {
        const name = await reportService.downloadConsolidatedPdf(buildPeriodPayload())
        setSuccessMsg(`Downloaded Consolidated College PDF: ${name}`)
      } else if (actionType === 'excel') {
        const name = await reportService.downloadConsolidatedExcel(buildPeriodPayload())
        setSuccessMsg(`Downloaded Consolidated College Excel Workbook: ${name}`)
      } else if (actionType === 'rag') {
        const res = await ragService.getCollegeInsights(buildPeriodPayload())
        setCollegeRag(res)
        if (!res.used_fallback && res.ai_source === 'groq_rag') {
          setSuccessMsg(
            `Generated RAG Institution Insights via ${res.groq_model || 'Groq'} (${res.chunk_count_retrieved} retrieved chunks).`,
          )
        } else {
          setActionError(
            `Groq RAG generation did not run (${res.model_error || 'fallback active'}). Displayed grounded retrieval fallback from ${res.chunk_count_retrieved} institutional chunk(s).`,
          )
        }
      }
    } catch (err) {
      setActionError(err.message || 'Consolidated College report action failed.')
    } finally {
      setBusyAction(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty Reports"
        title="Faculty Reports & RAG GenAI Studio"
        description="Generate Single Faculty reports, Bulk Individual ZIPs, ONE Combined PDF/Excel for selected faculty, or Consolidated College-wide analytics with ChromaDB RAG insights."
      />

      {/* Mode Switcher */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {REPORT_MODES.map((mode) => {
          const Icon = mode.icon
          const active = reportMode === mode.id
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                setReportMode(mode.id)
                setActionError('')
                setSuccessMsg('')
              }}
              className={`flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                active
                  ? 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/20'
                  : 'border-slate-200 bg-white hover:border-sky-200 hover:bg-slate-50/50'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                    active ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <span className="text-sm font-bold text-slate-900">{mode.title}</span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{mode.subtitle}</p>
            </button>
          )
        })}
      </div>

      {/* Filters */}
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

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      {loading ? (
        <LoadingState label="Loading analytics & faculty records..." />
      ) : reportMode === 'single' ? (
        /* MODE A: SINGLE FACULTY REPORT */
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-5">
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Select Faculty Member ({facultyRows.length} matching)
                </label>
                <select
                  value={singleFacultyId}
                  onChange={(e) => setSingleFacultyId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
                >
                  {facultyRows.length === 0 ? (
                    <option value="">No faculty match the current filter</option>
                  ) : (
                    facultyRows.map((f) => (
                      <option key={f.faculty_id} value={f.faculty_id}>
                        {f.faculty_name} ({f.employee_id}) — {f.department}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="flex flex-wrap gap-2.5 lg:col-span-7 lg:justify-end">
                <button
                  type="button"
                  disabled={busyAction || !singleFacultyId}
                  onClick={() => handleGenerateSingle('rag')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-sm font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  Generate RAG AI Summary
                </button>
                <button
                  type="button"
                  disabled={busyAction || !singleFacultyId}
                  onClick={() => handleGenerateSingle('excel')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-4 w-4 text-teal-600" />
                  Individual Excel
                </button>
                <button
                  type="button"
                  disabled={busyAction || !singleFacultyId}
                  onClick={() => handleGenerateSingle('pdf')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
                >
                  <FileText className="h-4 w-4" />
                  Individual PDF
                </button>
              </div>
            </div>
          </div>

          {singlePreview && (
            <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {singlePreview.faculty_name} ({singlePreview.employee_id})
                  </h3>
                  <p className="text-xs text-slate-500">
                    {singlePreview.department} · {singlePreview.designation} ·{' '}
                    {singlePreview.resolved_period.period_label}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">
                  <FileCheck2 className="h-3.5 w-3.5" />
                  {singlePreview.total_certificates_uploaded || 0} Certificate(s) Uploaded
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatCard title="Approved FDPs" value={singlePreview.total_fdps} accent="sky" />
                <StatCard
                  title="Training Hours"
                  value={formatHours(singlePreview.total_training_hours)}
                  accent="teal"
                />
                <StatCard
                  title="Workshops / Seminars"
                  value={`${singlePreview.workshops} / ${singlePreview.seminars}`}
                  accent="cyan"
                />
                <StatCard
                  title="Conferences / Certs"
                  value={`${singlePreview.conferences} / ${singlePreview.certifications}`}
                  accent="indigo"
                />
              </div>

              {ragSummary && (
                <div
                  className={`space-y-2 rounded-xl border p-4 ${
                    ragSummary.used_fallback || ragSummary.ai_source !== 'groq_rag'
                      ? 'border-amber-200 bg-amber-50/50'
                      : 'border-teal-200 bg-teal-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-xs font-bold uppercase tracking-wider ${
                        ragSummary.used_fallback || ragSummary.ai_source !== 'groq_rag'
                          ? 'text-amber-900'
                          : 'text-teal-800'
                      }`}
                    >
                      {ragSummary.used_fallback || ragSummary.ai_source !== 'groq_rag'
                        ? `RAG Retrieval Fallback (Groq Not Used · ${ragSummary.embedding_model})`
                        : `Groq RAG Summary (${ragSummary.groq_model || 'openai/gpt-oss-120b'} · ${ragSummary.embedding_model})`}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {ragSummary.chunk_count_retrieved} chunk(s) retrieved from ChromaDB
                    </span>
                  </div>
                  {ragSummary.model_error && (
                    <p className="text-[11px] font-medium text-amber-800">
                      Fallback reason: {ragSummary.model_error}
                    </p>
                  )}
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
                    {ragSummary.summary_text}
                  </pre>
                  {ragSummary.retrieved_sources?.length > 0 && (
                    <div className="border-t border-teal-100 pt-2 text-[11px] text-slate-600">
                      <strong>Grounded Sources:</strong>{' '}
                      {ragSummary.retrieved_sources.map((s) => s.citation).join(' · ')}
                    </div>
                  )}
                </div>
              )}

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  FDP Programs and Certificate Summary
                </h4>
                {singlePreview.fdp_records.length === 0 ? (
                  <p className="rounded-lg bg-amber-50 p-3 text-xs font-medium text-amber-900">
                    {singlePreview.empty_period_message || 'No FDP Records Available for the Selected Period.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                      <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Program &amp; Organizer</th>
                          <th className="px-3 py-2">Dates / Hours</th>
                          <th className="px-3 py-2">Certificate Status</th>
                          <th className="px-3 py-2">Description / Outcomes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {singlePreview.fdp_records.map((rec) => (
                          <tr key={rec.id}>
                            <td className="px-3 py-2">
                              <p className="font-semibold text-slate-900">{rec.program_name}</p>
                              <p className="text-slate-500">
                                {rec.category} · {rec.organizer}
                              </p>
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {rec.start_date} to {rec.end_date} ({rec.duration_hours} hrs)
                            </td>
                            <td className="px-3 py-2">
                              {rec.certificate_available ? (
                                <span className="font-medium text-teal-700">
                                  Available:{' '}
                                  {(rec.certificate_titles?.length
                                    ? rec.certificate_titles
                                    : rec.certificate_filenames
                                  ).join(', ')}
                                </span>
                              ) : (
                                <span className="text-slate-400">Not uploaded</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {rec.description || 'Not recorded'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : reportMode === 'bulk' ? (
        /* MODE B: BULK INDIVIDUAL REPORTS (ZIP + COMBINED PDF + SEPARATE-WORKSHEET EXCEL) */
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  {selectedIds.length} Faculty Selected
                  {facultyRows.length > 0 ? ` (of ${facultyRows.length} shown)` : ''}
                </p>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={includeExcelInZip}
                    onChange={(e) => setIncludeExcelInZip(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600"
                  />
                  Include separate Excel files (.xlsx) per faculty inside the ZIP download
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busyAction || selectedIds.length === 0}
                  onClick={() => handleCombinedSelected('combined-excel')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
                >
                  <FileSpreadsheet className="h-4 w-4 text-teal-600" />
                  Combined Excel (Separate Sheets)
                </button>
                <button
                  type="button"
                  disabled={busyAction || selectedIds.length === 0}
                  onClick={() => handleCombinedSelected('pdf')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50 sm:text-sm"
                >
                  <FileText className="h-4 w-4" />
                  One Combined PDF ({selectedIds.length})
                </button>
                <button
                  type="button"
                  disabled={busyAction || selectedIds.length === 0}
                  onClick={handleGenerateBulkZip}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-50 sm:text-sm"
                >
                  <Archive className="h-4 w-4" />
                  {busyAction ? 'Processing...' : `Separate PDFs ZIP (${selectedIds.length})`}
                </button>
              </div>
            </div>
          </div>

          {bulkProgress && (
            <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Individual Reports Progress — {bulkProgress.period_label}
                  </h3>
                  <p className="text-xs text-slate-600">
                    Selected: <strong>{bulkProgress.total_selected}</strong> · Generated:{' '}
                    <strong>{bulkProgress.generated_count}</strong> · Succeeded:{' '}
                    <strong className="text-teal-700">{bulkProgress.success_count}</strong> ·
                    Failed: <strong className="text-rose-700">{bulkProgress.failed_count}</strong>
                  </p>
                </div>
                {bulkProgress.zip_report_id && (
                  <button
                    type="button"
                    onClick={() =>
                      reportService.downloadStoredReport(
                        bulkProgress.zip_report_id,
                        bulkProgress.zip_filename,
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <Archive className="h-4 w-4" />
                    Download ZIP ({bulkProgress.success_count} Faculty)
                  </button>
                )}
              </div>

              <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3.5 py-2">Faculty</th>
                      <th className="px-3.5 py-2">Emp ID</th>
                      <th className="px-3.5 py-2">Status</th>
                      <th className="px-3.5 py-2">Individual Files</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bulkProgress.items.map((item) => (
                      <tr key={item.faculty_id}>
                        <td className="px-3.5 py-2 font-medium text-slate-900">
                          {item.faculty_name}
                        </td>
                        <td className="px-3.5 py-2 font-mono text-slate-600">{item.employee_id}</td>
                        <td className="px-3.5 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              item.status === 'COMPLETED'
                                ? 'bg-teal-50 text-teal-700'
                                : item.status === 'FAILED'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {item.status}
                          </span>
                          {item.error_message && (
                            <span className="ml-2 text-rose-600">{item.error_message}</span>
                          )}
                        </td>
                        <td className="px-3.5 py-2 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {item.pdf_report_id && (
                              <button
                                type="button"
                                onClick={() =>
                                  reportService.downloadStoredReport(
                                    item.pdf_report_id,
                                    item.pdf_filename,
                                  )
                                }
                                className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                              >
                                <Download className="h-3 w-3" />
                                {item.pdf_filename}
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
                                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                              >
                                <Download className="h-3 w-3" />
                                Excel
                              </button>
                            )}
                            {item.status === 'FAILED' && (
                              <button
                                type="button"
                                onClick={() => handleRetryFailedItem(item.faculty_id)}
                                className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:underline"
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

          {/* Checkbox Selection Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Select Faculty Members ({facultyRows.length} available)
                </h3>
                <p className="text-xs text-slate-500">
                  Check individual, 15, or all faculty members to generate either separate files in ZIP or one combined PDF / Excel workbook.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAll}
                  disabled={facultyRows.length === 0}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  Select All
                </button>
                <button
                  type="button"
                  onClick={deselectAll}
                  disabled={selectedIds.length === 0}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Square className="h-3.5 w-3.5" />
                  Clear Selection
                </button>
              </div>
            </div>

            {facultyRows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No faculty match your filters"
                  description="Clear search or department filters to view eligible faculty."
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
                          onChange={allSelected ? deselectAll : selectAll}
                          className="h-4 w-4 rounded border-slate-300 text-sky-600"
                        />
                      </th>
                      <th className="px-4 py-3">Faculty Name</th>
                      <th className="px-4 py-3">Employee ID</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Designation</th>
                      <th className="px-4 py-3">Approved FDPs</th>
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
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {row.faculty_name}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">
                            {row.employee_id}
                          </td>
                          <td className="px-4 py-3 text-slate-700">{row.department}</td>
                          <td className="px-4 py-3 text-slate-600">{row.designation}</td>
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {row.total_fdps}
                          </td>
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
      ) : (
        /* MODE C: CONSOLIDATED COLLEGE REPORT */
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Institution-Wide Analytical Summary ({analytics?.selected_department || 'All Departments'})
              </h3>
              <p className="text-xs text-slate-500">
                Covers {analytics?.total_faculty || 0} faculty across{' '}
                {analytics?.total_departments || 0} departments for{' '}
                {analytics?.resolved_period?.period_label}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleCollegeAction('rag')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50 sm:text-sm"
              >
                <Sparkles className="h-4 w-4" />
                Generate RAG College Insights
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleCollegeAction('excel')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
              >
                <FileSpreadsheet className="h-4 w-4 text-teal-600" />
                Consolidated Excel
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleCollegeAction('pdf')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-50 sm:text-sm"
              >
                <BarChart3 className="h-4 w-4" />
                Consolidated College PDF
              </button>
            </div>
          </div>

          {analytics && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard title="Total Faculty" value={analytics.total_faculty} icon={Users} accent="sky" />
                <StatCard
                  title="Total Approved FDPs"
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
                  title="Departments Covered"
                  value={analytics.total_departments}
                  icon={Building2}
                  accent="indigo"
                />
              </div>

              {collegeRag && (
                <div
                  className={`space-y-2 rounded-xl border p-5 ${
                    collegeRag.used_fallback || collegeRag.ai_source !== 'groq_rag'
                      ? 'border-amber-200 bg-amber-50/50'
                      : 'border-teal-200 bg-teal-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-xs font-bold uppercase tracking-wider ${
                        collegeRag.used_fallback || collegeRag.ai_source !== 'groq_rag'
                          ? 'text-amber-900'
                          : 'text-teal-800'
                      }`}
                    >
                      {collegeRag.used_fallback || collegeRag.ai_source !== 'groq_rag'
                        ? `RAG Institutional Retrieval Fallback (Groq Not Used · ${collegeRag.embedding_model})`
                        : `Groq RAG Institution-Level Insights (${collegeRag.groq_model || 'openai/gpt-oss-120b'} · ${collegeRag.embedding_model})`}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {collegeRag.chunk_count_retrieved} institutional chunk(s) retrieved
                    </span>
                  </div>
                  {collegeRag.model_error && (
                    <p className="text-[11px] font-medium text-amber-800">
                      Fallback reason: {collegeRag.model_error}
                    </p>
                  )}
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
                    {collegeRag.summary_text}
                  </pre>
                </div>
              )}

              <PerformanceChartsGrid analytics={analytics} />
            </>
          )}
        </div>
      )}
    </div>
  )
}
