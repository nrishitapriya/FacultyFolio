import { useMemo, useState } from 'react'
import { Download, FileJson, FileSpreadsheet, FileText, History, Printer, Sparkles } from 'lucide-react'
import { facultyService } from '../services/facultyService'
import { fdpService } from '../services/fdpService'
import { reportService } from '../services/reportService'
import { aiSummaryService } from '../services/aiSummaryService'
import { useAsyncData } from '../hooks/useAsyncData'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/layout/PageHeader'
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import { FdpTable } from '../components/fdp/FdpTable'
import { FacultyHeaderCard } from '../components/faculty/FacultyHeaderCard'
import { Modal } from '../components/layout/Modal'
import {
  buildFacultyLeaderboard,
  groupFdpsByCategory,
  groupFdpsByYear,
} from '../utils/aggregation'
import { downloadTextFile, exportRowsToCsv, formatHours } from '../utils/formatters'

export function ReportsPage() {
  const { user } = useAuth()
  const isFacultyRole = user?.role === 'FACULTY'

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [facultyList, fdpRecords, history] = await Promise.all([
      facultyService.getAll(),
      fdpService.getAll(),
      reportService.getHistory(),
    ])
    return { facultyList, fdpRecords, history }
  }, [])

  const [selectedFacultyId, setSelectedFacultyId] = useState('')
  const [selectedYear, setSelectedYear] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [pdfDownloading, setPdfDownloading] = useState(false)
  const [excelDownloading, setExcelDownloading] = useState(false)
  const [aiGenerating, setAiGenerating] = useState(false)
  const [viewedHistoryItem, setViewedHistoryItem] = useState(null)
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const effectiveFacultyId = isFacultyRole
    ? String(user?.faculty_id || '')
    : selectedFacultyId

  const categories = useMemo(() => {
    const set = new Set((data?.fdpRecords || []).map((r) => r.category).filter(Boolean))
    return Array.from(set).sort()
  }, [data])

  const years = useMemo(() => {
    const set = new Set((data?.fdpRecords || []).map((r) => r.year).filter(Boolean))
    return Array.from(set).sort((a, b) => b - a)
  }, [data])

  const filteredRecords = useMemo(() => {
    return (data?.fdpRecords || []).filter((rec) => {
      if (effectiveFacultyId && String(rec.faculty_id) !== String(effectiveFacultyId)) {
        return false
      }
      if (selectedYear && String(rec.year) !== String(selectedYear)) return false
      if (selectedCategory && rec.category !== selectedCategory) return false
      return true
    })
  }, [data, effectiveFacultyId, selectedYear, selectedCategory])

  const selectedFacultyObj = useMemo(() => {
    if (!effectiveFacultyId) return null
    const base = (data?.facultyList || []).find(
      (f) => String(f.id) === String(effectiveFacultyId),
    )
    if (!base) return null
    const hours = filteredRecords.reduce(
      (sum, rec) => sum + Number(rec.duration_hours || 0),
      0,
    )
    return {
      ...base,
      total_fdp_count: filteredRecords.length,
      total_fdp_hours: hours,
    }
  }, [data, effectiveFacultyId, filteredRecords])

  const categoryBreakdown = useMemo(
    () => groupFdpsByCategory(filteredRecords),
    [filteredRecords],
  )
  const yearBreakdown = useMemo(() => groupFdpsByYear(filteredRecords), [filteredRecords])
  const facultySummaryRows = useMemo(
    () => buildFacultyLeaderboard(data?.facultyList || [], filteredRecords),
    [data, filteredRecords],
  )

  const handleDownloadPdf = async () => {
    const targetId = effectiveFacultyId || data?.facultyList?.[0]?.id
    if (!targetId) return
    setPdfDownloading(true)
    setActionError('')
    try {
      await reportService.downloadPdf(targetId, selectedYear)
      setSuccessMsg('Generated and downloaded PDF appraisal report.')
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to generate PDF report.')
    } finally {
      setPdfDownloading(false)
    }
  }

  const handleDownloadExcel = async () => {
    const targetId = effectiveFacultyId || data?.facultyList?.[0]?.id
    if (!targetId) return
    setExcelDownloading(true)
    setActionError('')
    try {
      await reportService.downloadExcel(targetId, selectedYear)
      setSuccessMsg('Generated and downloaded Excel performance report.')
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to generate Excel report.')
    } finally {
      setExcelDownloading(false)
    }
  }

  const handleGenerateAiSummary = async () => {
    const targetId = effectiveFacultyId || data?.facultyList?.[0]?.id
    if (!targetId) return
    setAiGenerating(true)
    setActionError('')
    try {
      const res = await aiSummaryService.generateFacultySummary(targetId, {
        year: selectedYear || 'all',
        tone: 'appraisal',
      })
      setSuccessMsg(
        res.ai_source === 'groq'
          ? 'Generated Groq AI appraisal summary and saved to history.'
          : 'Generated structured appraisal summary and saved to history.',
      )
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to generate AI appraisal summary.')
    } finally {
      setAiGenerating(false)
    }
  }

  const handleExportCsv = () => {
    exportRowsToCsv(
      [
        { key: 'id', label: 'Record ID' },
        { key: 'faculty_name', label: 'Faculty Name' },
        { key: 'program_name', label: 'Program Name' },
        { key: 'category', label: 'Category' },
        { key: 'duration_hours', label: 'Duration (Hours)' },
        { key: 'start_date', label: 'Start Date' },
        { key: 'end_date', label: 'End Date' },
        { key: 'year', label: 'Year' },
        { key: 'organizer', label: 'Organizer' },
      ],
      filteredRecords,
      selectedFacultyObj
        ? `fdp_report_${selectedFacultyObj.employee_id}.csv`
        : 'fdp_consolidated_report.csv',
    )
  }

  const handleExportJson = () => {
    const reportPayload = {
      generated_at: new Date().toISOString(),
      scope: {
        faculty_id: effectiveFacultyId || 'all',
        year: selectedYear || 'all',
        category: selectedCategory || 'all',
      },
      total_records: filteredRecords.length,
      total_hours: Number(
        filteredRecords
          .reduce((sum, r) => sum + Number(r.duration_hours || 0), 0)
          .toFixed(2),
      ),
      category_breakdown: categoryBreakdown,
      year_breakdown: yearBreakdown,
      records: filteredRecords,
    }
    downloadTextFile(
      JSON.stringify(reportPayload, null, 2),
      selectedFacultyObj
        ? `fdp_report_${selectedFacultyObj.employee_id}.json`
        : 'fdp_consolidated_report.json',
      'application/json;charset=utf-8',
    )
  }

  const canDownloadIndividualPdf = Boolean(effectiveFacultyId || isFacultyRole)

  return (
    <div>
      <div className="no-print">
        <PageHeader
          eyebrow="Appraisal Exports"
          title={isFacultyRole ? 'My Reports' : 'Consolidated Reports'}
          description={
            isFacultyRole
              ? 'Generate AI-powered appraisal summaries, download PDF reports, and review previously generated reports.'
              : 'Generate individual PDF appraisal reports, AI summaries, or institutional exports.'
          }
          actions={
            <>
              {canDownloadIndividualPdf && (
                <>
                  <button
                    type="button"
                    disabled={aiGenerating}
                    onClick={handleGenerateAiSummary}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-sm font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4 text-teal-600" />
                    {aiGenerating ? 'Generating...' : 'Generate AI Summary'}
                  </button>
                  <button
                    type="button"
                    disabled={excelDownloading}
                    onClick={handleDownloadExcel}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-teal-600" />
                    {excelDownloading ? 'Exporting Excel...' : 'Export Excel'}
                  </button>
                  <button
                    type="button"
                    disabled={pdfDownloading}
                    onClick={handleDownloadPdf}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
                  >
                    <FileText className="h-4 w-4" />
                    {pdfDownloading ? 'Building PDF...' : 'Download PDF Report'}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredRecords.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-4 w-4 text-teal-600" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                disabled={filteredRecords.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <FileJson className="h-4 w-4 text-sky-600" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-4 w-4" />
                Print View
              </button>
            </>
          }
        />

        <div
          className={`mb-6 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs ${
            isFacultyRole ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
          }`}
        >
          {!isFacultyRole && (
            <select
              value={selectedFacultyId}
              onChange={(e) => setSelectedFacultyId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            >
              <option value="">All Faculty (Select one for Individual PDF)</option>
              {(data?.facultyList || []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.faculty_name} ({f.employee_id})
                </option>
              ))}
            </select>
          )}

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          >
            <option value="">All Years</option>
            {years.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        </div>
      </div>

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      {loading ? (
        <LoadingState label="Generating report..." />
      ) : (data?.fdpRecords || []).length === 0 && (data?.history || []).length === 0 ? (
        <EmptyState
          title="No records to report"
          description="Add FDP records first to generate PDF and AI appraisal reports."
        />
      ) : (
        <div className="print-only-full space-y-6">
          {selectedFacultyObj && <FacultyHeaderCard faculty={selectedFacultyObj} />}

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-700">
                Category Summary
              </h3>
              {categoryBreakdown.length === 0 ? (
                <p className="text-sm text-slate-500">No records in scope.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {categoryBreakdown.map((item) => (
                    <li key={item.category} className="flex items-center justify-between py-2">
                      <span className="font-medium text-slate-800">{item.category}</span>
                      <span className="text-slate-600">
                        {item.fdp_count} program(s) ·{' '}
                        <strong className="text-teal-700">
                          {formatHours(item.total_hours)}
                        </strong>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-700">
                Year-wise Summary
              </h3>
              {yearBreakdown.length === 0 ? (
                <p className="text-sm text-slate-500">No records in scope.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {yearBreakdown.map((item) => (
                    <li key={item.year} className="flex items-center justify-between py-2">
                      <span className="font-medium text-slate-800">{item.year}</span>
                      <span className="text-slate-600">
                        {item.fdp_count} program(s) ·{' '}
                        <strong className="text-sky-700">
                          {formatHours(item.total_hours)}
                        </strong>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {!effectiveFacultyId && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-700">
                  Faculty-wise Consolidation
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Faculty Member</th>
                      <th className="px-5 py-3">Employee ID</th>
                      <th className="px-5 py-3">Department</th>
                      <th className="px-5 py-3">Programs</th>
                      <th className="px-5 py-3">Total Hours</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {facultySummaryRows.map((row) => (
                      <tr key={row.id}>
                        <td className="px-5 py-3 font-medium text-slate-900">
                          {row.faculty_name}
                        </td>
                        <td className="px-5 py-3 font-mono text-xs text-slate-600">
                          {row.employee_id}
                        </td>
                        <td className="px-5 py-3 text-slate-600">{row.department}</td>
                        <td className="px-5 py-3 text-slate-700">{row.fdp_count}</td>
                        <td className="px-5 py-3 font-semibold text-teal-700">
                          {formatHours(row.total_hours)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div>
            <h3 className="mb-3 text-base font-semibold text-slate-900">
              Detailed Program Register ({filteredRecords.length})
            </h3>
            {filteredRecords.length === 0 ? (
              <EmptyState
                title="No matching records"
                description="Adjust the faculty, category, or year filter."
              />
            ) : (
              <FdpTable records={filteredRecords} showFaculty={!effectiveFacultyId} />
            )}
          </div>

          <div className="no-print rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <History className="h-4 w-4 text-sky-600" />
              <h3 className="text-base font-semibold text-slate-900">
                Previously Generated Reports ({(data?.history || []).length})
              </h3>
            </div>
            {(data?.history || []).length === 0 ? (
              <p className="text-sm text-slate-500">
                No reports generated yet. Use Download PDF Report or Generate AI Summary above.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.history.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{item.report_title}</p>
                      <p className="text-xs text-slate-500">
                        {item.report_type} · {item.total_fdp_count} FDPs ·{' '}
                        {formatHours(item.total_fdp_hours)} · {item.total_activities} activities ·{' '}
                        {new Date(item.created_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 self-start">
                      <button
                        type="button"
                        onClick={() => setViewedHistoryItem(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-50"
                      >
                        View Summary
                      </button>
                      {item.has_file && (
                        <button
                          type="button"
                          onClick={() =>
                            reportService.downloadStoredReport(item.id, item.file_name || `Report_${item.id}`)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-100"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <Modal
        open={Boolean(viewedHistoryItem)}
        title={viewedHistoryItem?.report_title || 'Generated Report'}
        onClose={() => setViewedHistoryItem(null)}
        maxWidth="max-w-2xl"
      >
        {viewedHistoryItem && (
          <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-800">
            {viewedHistoryItem.summary_text}
          </pre>
        )}
      </Modal>
    </div>
  )
}
