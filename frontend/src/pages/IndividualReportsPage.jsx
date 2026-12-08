import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Award,
  BookOpen,
  Clock,
  FileSpreadsheet,
  FileText,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { analyticsService } from '../services/analyticsService'
import { reportService } from '../services/reportService'
import { aiSummaryService } from '../services/aiSummaryService'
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
import { formatHours } from '../utils/formatters'

const INITIAL_FILTERS = {
  department: '',
  period_type: 'all',
  year: '',
  start_date: '',
  end_date: '',
  search: '',
}

export function IndividualReportsPage() {
  const [searchParams] = useSearchParams()
  const initialId = searchParams.get('facultyId') || ''

  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [selectedFacultyId, setSelectedFacultyId] = useState(initialId)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [downloadingExcel, setDownloadingExcel] = useState(false)
  const [generatingAi, setGeneratingAi] = useState(false)
  const [aiText, setAiText] = useState('')
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const { data: settings } = useAsyncData(() => settingsService.getInstitution(), [])
  const { data: analytics } = useAsyncData(
    () =>
      analyticsService.getPerformance({
        department: filters.department,
        search: filters.search,
      }),
    [filters.department, filters.search],
  )

  const facultyOptions = useMemo(() => analytics?.faculty_overview || [], [analytics])

  useEffect(() => {
    if (!selectedFacultyId && facultyOptions.length > 0) {
      setSelectedFacultyId(String(facultyOptions[0].faculty_id))
    } else if (
      selectedFacultyId &&
      facultyOptions.length > 0 &&
      !facultyOptions.some((f) => String(f.faculty_id) === String(selectedFacultyId))
    ) {
      setSelectedFacultyId(String(facultyOptions[0].faculty_id))
    }
  }, [facultyOptions, selectedFacultyId])

  const {
    data: preview,
    loading: loadingPreview,
    error: previewError,
    reload: reloadPreview,
  } = useAsyncData(
    () => {
      if (!selectedFacultyId) return Promise.resolve(null)
      return reportService.previewIndividual(selectedFacultyId, filters)
    },
    [
      selectedFacultyId,
      filters.period_type,
      filters.year,
      filters.start_date,
      filters.end_date,
    ],
  )

  useEffect(() => {
    setAiText('')
  }, [selectedFacultyId, filters.period_type, filters.year, filters.start_date, filters.end_date])

  const handleDownloadPdf = async () => {
    if (!selectedFacultyId) return
    setDownloadingPdf(true)
    setActionError('')
    try {
      const name = await reportService.downloadPdf(selectedFacultyId, filters)
      setSuccessMsg(`Downloaded Individual PDF: ${name}`)
    } catch (err) {
      setActionError(err.message || 'Failed to generate individual PDF report.')
    } finally {
      setDownloadingPdf(false)
    }
  }

  const handleDownloadExcel = async () => {
    if (!selectedFacultyId) return
    setDownloadingExcel(true)
    setActionError('')
    try {
      const name = await reportService.downloadExcel(selectedFacultyId, filters)
      setSuccessMsg(`Downloaded Individual Excel: ${name}`)
    } catch (err) {
      setActionError(err.message || 'Failed to export individual Excel report.')
    } finally {
      setDownloadingExcel(false)
    }
  }

  const handleGenerateAi = async () => {
    if (!selectedFacultyId) return
    setGeneratingAi(true)
    setActionError('')
    try {
      const res = await aiSummaryService.generateFacultySummary(selectedFacultyId, {
        year: filters.year || 'all',
        tone: 'appraisal',
      })
      setAiText(res.summary_text)
      setSuccessMsg(
        res.ai_source === 'groq'
          ? 'Generated Groq AI narrative summary and saved to report history.'
          : 'Generated structured appraisal narrative and saved to report history.',
      )
    } catch (err) {
      setActionError(err.message || 'Unable to generate AI appraisal narrative.')
    } finally {
      setGeneratingAi(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Mode A — Individual Faculty Report"
        title="Individual Faculty Performance Report"
        description="Search and select a single faculty member to preview analytics and export PDF or Excel appraisal reports."
        actions={
          preview && (
            <>
              <button
                type="button"
                disabled={generatingAi}
                onClick={handleGenerateAi}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-sm font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {generatingAi ? 'Generating...' : 'AI Appraisal Brief'}
              </button>
              <button
                type="button"
                disabled={downloadingExcel}
                onClick={handleDownloadExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-4 w-4 text-teal-600" />
                {downloadingExcel ? 'Exporting...' : 'Export Excel'}
              </button>
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
              >
                <FileText className="h-4 w-4" />
                {downloadingPdf ? 'Generating PDF...' : 'Download PDF'}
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
        showSearch
        onReset={() => setFilters(INITIAL_FILTERS)}
      />

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
          Select Individual Faculty Member ({facultyOptions.length} matching)
        </label>
        <select
          value={selectedFacultyId}
          onChange={(e) => setSelectedFacultyId(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
        >
          {facultyOptions.length === 0 ? (
            <option value="">No faculty match the current department/search filter</option>
          ) : (
            facultyOptions.map((f) => (
              <option key={f.faculty_id} value={f.faculty_id}>
                {f.faculty_name} — {f.employee_id} ({f.department})
              </option>
            ))
          )}
        </select>
      </div>

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={previewError || actionError} onRetry={previewError ? reloadPreview : undefined} />

      {loadingPreview ? (
        <LoadingState label="Preparing individual faculty report preview..." />
      ) : !preview ? (
        <EmptyState
          title="Select a faculty member"
          description="Choose a faculty member above to inspect and download their individual performance report."
        />
      ) : (
        <div className="space-y-6">
          {/* Header Profile Banner */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                  {preview.institution_name} · {preview.resolved_period.period_label}
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  {preview.faculty_name}{' '}
                  <span className="font-mono text-sm font-medium text-slate-500">
                    ({preview.employee_id})
                  </span>
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  {preview.designation} · {preview.department} · {preview.email}
                </p>
              </div>
              {preview.previous_comparison?.data_available && (
                <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs text-sky-900">
                  <p className="font-semibold">
                    vs {preview.previous_comparison.previous_period_label}
                  </p>
                  <p>
                    {preview.previous_comparison.fdp_delta >= 0 ? '+' : ''}
                    {preview.previous_comparison.fdp_delta} FDPs ·{' '}
                    {preview.previous_comparison.hours_delta >= 0 ? '+' : ''}
                    {preview.previous_comparison.hours_delta} hrs
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Approved FDPs" value={preview.total_fdps} icon={BookOpen} accent="sky" />
            <StatCard
              title="Training Hours"
              value={formatHours(preview.total_training_hours)}
              icon={Clock}
              accent="teal"
            />
            <StatCard
              title="Workshops / Seminars"
              value={`${preview.workshops} / ${preview.seminars}`}
              icon={TrendingUp}
              accent="cyan"
            />
            <StatCard
              title="Conferences / Certs"
              value={`${preview.conferences} / ${preview.certifications}`}
              icon={Award}
              accent="indigo"
            />
          </div>

          {preview.empty_period_message && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900">
              {preview.empty_period_message}
            </div>
          )}

          {preview.category_breakdown.length > 0 && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Category-wise Participation
                </h3>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={preview.category_breakdown}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val) => [`${val} hrs`, 'Training Hours']} />
                      <Bar dataKey="total_hours" fill="#0d9488" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Year-wise Professional Development
                </h3>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={preview.year_breakdown}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val) => [`${val} hrs`, 'Training Hours']} />
                      <Bar dataKey="total_hours" fill="#0284c7" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {preview.month_breakdown?.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
                  <h3 className="mb-3 text-sm font-semibold text-slate-900">
                    Month-wise Training Hours &amp; Participation (Jan–Dec)
                  </h3>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={preview.month_breakdown}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="month_name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip
                          formatter={(val, name) => [
                            name === 'training_hours' ? `${val} hrs` : val,
                            name === 'training_hours' ? 'Training Hours' : 'Approved FDPs',
                          ]}
                        />
                        <Bar dataKey="training_hours" name="training_hours" fill="#0891b2" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="mb-2 text-sm font-semibold text-teal-800">
                Strengths (Based on Actual Participation)
              </h3>
              {preview.strengths.length === 0 ? (
                <p className="text-xs text-slate-500">No strengths available without recorded FDPs.</p>
              ) : (
                <ul className="list-disc space-y-1.5 pl-4 text-sm text-slate-700">
                  {preview.strengths.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="mb-2 text-sm font-semibold text-slate-900">
                Areas with Limited Participation
              </h3>
              {preview.limited_participation_areas.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Participation recorded across workshops, seminars, conferences, and certifications.
                </p>
              ) : (
                <ul className="list-disc space-y-1.5 pl-4 text-sm text-slate-700">
                  {preview.limited_participation_areas.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {aiText && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 shadow-xs">
              <h3 className="mb-2 text-sm font-semibold text-teal-900">AI Appraisal Brief</h3>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800">
                {aiText}
              </pre>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Detailed Approved FDP Records ({preview.fdp_records.length})
              </h3>
            </div>
            {preview.fdp_records.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">
                No FDP Records Available for the Selected Period.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Program Title</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Organizer</th>
                      <th className="px-4 py-3">Dates</th>
                      <th className="px-4 py-3">Duration</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.fdp_records.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">{r.program_name}</td>
                        <td className="px-4 py-3 text-slate-600">{r.category}</td>
                        <td className="px-4 py-3 text-slate-600">{r.organizer}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {r.start_date} to {r.end_date}
                        </td>
                        <td className="px-4 py-3 font-semibold text-teal-700">
                          {formatHours(r.duration_hours)}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-teal-700">
                          {r.approval_status}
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
  )
}
