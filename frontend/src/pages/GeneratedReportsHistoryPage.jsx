import { useState } from 'react'
import { Download, Eye, History, RefreshCw, Search } from 'lucide-react'
import { reportService } from '../services/reportService'
import { useAsyncData } from '../hooks/useAsyncData'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/layout/PageHeader'
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import { Modal } from '../components/layout/Modal'
import { formatHours } from '../utils/formatters'

const TYPE_OPTIONS = [
  { value: '', label: 'All Report Types' },
  { value: 'PDF_REPORT', label: 'Individual PDF' },
  { value: 'EXCEL_REPORT', label: 'Individual Excel' },
  { value: 'BULK_INDIVIDUAL_PDF', label: 'Bulk Individual PDF' },
  { value: 'BULK_INDIVIDUAL_EXCEL', label: 'Bulk Individual Excel' },
  { value: 'BULK_ZIP', label: 'Bulk ZIP Archive' },
  { value: 'CONSOLIDATED_DEPT', label: 'Consolidated Department' },
  { value: 'CONSOLIDATED_COLLEGE', label: 'Consolidated College' },
  { value: 'AI_SUMMARY', label: 'AI Appraisal Summary' },
]

export function GeneratedReportsHistoryPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'

  const [search, setSearch] = useState('')
  const [reportType, setReportType] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [viewedItem, setViewedItem] = useState(null)
  const [retryingId, setRetryingId] = useState(null)
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const { data: items, loading, error, reload } = useAsyncData(
    () =>
      reportService.getHistory({
        search,
        report_type: reportType,
        date_from: dateFrom,
        date_to: dateTo,
      }),
    [search, reportType, dateFrom, dateTo],
  )

  const handleDownload = async (item) => {
    setActionError('')
    try {
      await reportService.downloadStoredReport(item.id, item.file_name || `Report_${item.id}`)
    } catch (err) {
      setActionError(err.message || 'Unable to download stored report file.')
    }
  }

  const handleRetry = async (item) => {
    setRetryingId(item.id)
    setActionError('')
    try {
      const updated = await reportService.retryReport(item.id)
      setSuccessMsg(`Regenerated report #${updated.id}: ${updated.report_title}`)
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to retry failed report.')
    } finally {
      setRetryingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Phase 9 — Audit & Downloads"
        title="Generated Reports History"
        description="Search, filter, preview, and securely download previously generated Individual, Bulk ZIP, Department, and College reports."
      />

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search faculty, Emp ID, title..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-sky-500 focus:outline-none"
          />
        </div>

        <select
          value={reportType}
          onChange={(e) => setReportType(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
        >
          {TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="From date"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
        />

        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="To date"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
        />
      </div>

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      {loading ? (
        <LoadingState label="Loading generated report history..." />
      ) : !items || items.length === 0 ? (
        <EmptyState
          title="No generated reports found"
          description="Generated PDFs, Excel workbooks, Bulk ZIPs, and AI summaries will be logged here."
          icon={History}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Report</th>
                  <th className="px-4 py-3">Scope / Target</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Format</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Generated At</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-sky-50/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{item.report_title}</p>
                      <p className="text-xs text-slate-500">
                        {item.report_type} · {item.total_fdp_count} FDPs ·{' '}
                        {formatHours(item.total_fdp_hours)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {item.faculty_name
                        ? `${item.faculty_name} (${item.employee_id || ''})`
                        : item.department || 'College-Wide'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {item.period_label || (item.scope_year ? `Year ${item.scope_year}` : 'All Years')}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                        {item.file_format || 'PDF'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                          item.generation_status === 'FAILED'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-teal-50 text-teal-700'
                        }`}
                      >
                        {item.generation_status || 'COMPLETED'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(item.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewedItem(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Summary
                        </button>
                        {item.has_file && (
                          <button
                            type="button"
                            onClick={() => handleDownload(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </button>
                        )}
                        {isAdmin && item.generation_status === 'FAILED' && item.faculty_id && (
                          <button
                            type="button"
                            disabled={retryingId === item.id}
                            onClick={() => handleRetry(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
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

      <Modal
        open={Boolean(viewedItem)}
        title={viewedItem?.report_title || 'Report Summary'}
        onClose={() => setViewedItem(null)}
        maxWidth="max-w-2xl"
      >
        {viewedItem && (
          <div className="space-y-3">
            {viewedItem.error_message && (
              <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
                Error: {viewedItem.error_message}
              </p>
            )}
            <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-800">
              {viewedItem.summary_text}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  )
}
