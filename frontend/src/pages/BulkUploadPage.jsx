import { useMemo, useState } from 'react'
import { Download, FileUp, UploadCloud, CheckCircle2, AlertCircle } from 'lucide-react'
import { facultyService } from '../services/facultyService'
import { fdpService } from '../services/fdpService'
import { useAsyncData } from '../hooks/useAsyncData'
import { PageHeader } from '../components/layout/PageHeader'
import {
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import {
  FACULTY_CSV_TEMPLATE,
  FDP_CSV_TEMPLATE,
  parseCsvText,
} from '../utils/csvParser'
import { downloadTextFile } from '../utils/formatters'

export function BulkUploadPage() {
  const { data: facultyList, loading, error, reload } = useAsyncData(
    () => facultyService.getAll(),
    [],
  )

  const [mode, setMode] = useState('fdp') // 'fdp' | 'faculty'
  const [csvText, setCsvText] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadReport, setUploadReport] = useState(null)
  const [uploadError, setUploadError] = useState('')

  const facultyByEmpId = useMemo(() => {
    const map = new Map()
    for (const f of facultyList || []) {
      map.set(f.employee_id.trim().toLowerCase(), f)
    }
    return map
  }, [facultyList])

  const parsedPreview = useMemo(() => {
    if (!csvText.trim()) return []
    const { rows } = parseCsvText(csvText)

    return rows.map((row) => {
      if (mode === 'faculty') {
        const payload = {
          faculty_name: (row.faculty_name || '').trim(),
          employee_id: (row.employee_id || '').trim(),
          department: (row.department || '').trim(),
          designation: (row.designation || '').trim(),
          email: (row.email || '').trim(),
        }
        const missing = Object.entries(payload)
          .filter(([, val]) => !val)
          .map(([k]) => k)
        const invalidEmail = payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)
        const issues = []
        if (missing.length > 0) issues.push(`Missing: ${missing.join(', ')}`)
        if (invalidEmail) issues.push('Invalid email')
        return {
          rowNumber: row._rowNumber,
          label: `${payload.faculty_name || '(unnamed)'} (${payload.employee_id || 'no ID'})`,
          payload,
          valid: issues.length === 0,
          issue: issues.join('; '),
        }
      }

      const empKey = (row.employee_id || '').trim().toLowerCase()
      const matchedFaculty = empKey ? facultyByEmpId.get(empKey) : null
      const resolvedFacultyId = row.faculty_id
        ? Number(row.faculty_id)
        : matchedFaculty?.id

      const durationHours = Number(row.duration_hours)
      const year = Number(row.year)
      const startDate = (row.start_date || '').trim()
      const endDate = (row.end_date || '').trim()

      const payload = {
        faculty_id: resolvedFacultyId,
        program_name: (row.program_name || '').trim(),
        category: (row.category || '').trim(),
        duration_hours: durationHours,
        start_date: startDate,
        end_date: endDate,
        year,
        organizer: (row.organizer || '').trim(),
      }

      const issues = []
      if (!resolvedFacultyId || Number.isNaN(resolvedFacultyId)) {
        issues.push(
          empKey
            ? `Unknown employee_id '${row.employee_id}'`
            : 'Missing employee_id or faculty_id',
        )
      }
      if (!payload.program_name) issues.push('Missing program_name')
      if (!payload.category) issues.push('Missing category')
      if (!payload.organizer) issues.push('Missing organizer')
      if (!Number.isFinite(durationHours) || durationHours <= 0) {
        issues.push('duration_hours must be > 0')
      }
      if (!startDate || !endDate) {
        issues.push('Missing start_date/end_date')
      } else if (endDate < startDate) {
        issues.push('end_date < start_date')
      }
      if (!Number.isInteger(year) || year < 1950 || year > 2100) {
        issues.push('Invalid year')
      }

      return {
        rowNumber: row._rowNumber,
        label: `${payload.program_name || '(untitled)'} — ${row.employee_id || resolvedFacultyId || '?'}`,
        payload,
        valid: issues.length === 0,
        issue: issues.join('; '),
      }
    })
  }, [csvText, mode, facultyByEmpId])

  const validRows = parsedPreview.filter((item) => item.valid)
  const invalidRows = parsedPreview.filter((item) => !item.valid)

  const handleFileUpload = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setCsvText(String(reader.result || ''))
      setUploadReport(null)
      setUploadError('')
    }
    reader.readAsText(file)
  }

  const handleImport = async () => {
    if (validRows.length === 0) return
    setUploading(true)
    setUploadReport(null)
    setUploadError('')

    let succeeded = 0
    const failed = []

    for (const item of validRows) {
      try {
        if (mode === 'faculty') {
          await facultyService.create(item.payload)
        } else {
          await fdpService.create(item.payload)
        }
        succeeded += 1
      } catch (err) {
        failed.push({
          rowNumber: item.rowNumber,
          label: item.label,
          reason: err.message || 'API error',
        })
      }
    }

    setUploadReport({
      totalAttempted: validRows.length,
      succeeded,
      failed,
    })
    setUploading(false)
    await reload()
  }

  return (
    <div>
      <PageHeader
        eyebrow="Batch Import"
        title="Bulk Upload"
        description="Upload CSV files to register multiple faculty members or FDP records directly into the backend database."
      />

      <ErrorBanner message={error || uploadError} onRetry={error ? reload : undefined} />

      {uploadReport && (
        <SuccessBanner
          message={`Imported ${uploadReport.succeeded} of ${uploadReport.totalAttempted} valid row(s).${
            uploadReport.failed.length > 0
              ? ` ${uploadReport.failed.length} row(s) rejected by backend validation.`
              : ''
          }`}
          onDismiss={() => setUploadReport(null)}
        />
      )}

      {loading ? (
        <LoadingState label="Loading faculty lookup table..." />
      ) : (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('fdp')
                    setUploadReport(null)
                  }}
                  className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                    mode === 'fdp'
                      ? 'bg-white text-sky-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  FDP Records CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('faculty')
                    setUploadReport(null)
                  }}
                  className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                    mode === 'faculty'
                      ? 'bg-white text-sky-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Faculty CSV
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    mode === 'fdp' ? FDP_CSV_TEMPLATE : FACULTY_CSV_TEMPLATE,
                    mode === 'fdp' ? 'fdp_upload_template.csv' : 'faculty_upload_template.csv',
                    'text/csv;charset=utf-8',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-sky-300 hover:text-sky-700"
              >
                <Download className="h-4 w-4 text-teal-600" />
                Download {mode === 'fdp' ? 'FDP' : 'Faculty'} CSV Template
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition hover:border-sky-400 hover:bg-sky-50/40">
                <UploadCloud className="h-8 w-8 text-sky-600" />
                <span className="mt-2 text-sm font-semibold text-slate-800">
                  Choose a CSV file from your computer
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  {mode === 'fdp'
                    ? 'Required columns: employee_id (or faculty_id), program_name, category, duration_hours, start_date, end_date, year, organizer'
                    : 'Required columns: faculty_name, employee_id, department, designation, email'}
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              <div>
                <label
                  htmlFor="csv-textarea"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500"
                >
                  Or paste CSV content directly
                </label>
                <textarea
                  id="csv-textarea"
                  rows={6}
                  value={csvText}
                  onChange={(e) => {
                    setCsvText(e.target.value)
                    setUploadReport(null)
                  }}
                  placeholder={mode === 'fdp' ? FDP_CSV_TEMPLATE : FACULTY_CSV_TEMPLATE}
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-slate-800 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {parsedPreview.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Validation Preview ({parsedPreview.length} rows)
                  </h3>
                  <p className="text-xs text-slate-500">
                    <span className="font-semibold text-teal-700">{validRows.length} valid</span>
                    {' · '}
                    <span className="font-semibold text-rose-600">
                      {invalidRows.length} invalid
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  disabled={uploading || validRows.length === 0}
                  onClick={handleImport}
                  className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
                >
                  <FileUp className="h-4 w-4" />
                  {uploading
                    ? 'Uploading...'
                    : `Import ${validRows.length} Valid Row${validRows.length === 1 ? '' : 's'}`}
                </button>
              </div>

              <div className="max-h-80 overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">CSV Row</th>
                      <th className="px-4 py-2.5">Record Summary</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {parsedPreview.map((item) => (
                      <tr key={item.rowNumber}>
                        <td className="px-4 py-2.5 font-mono text-slate-500">
                          #{item.rowNumber}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-800">{item.label}</td>
                        <td className="px-4 py-2.5">
                          {item.valid ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 font-semibold text-teal-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Ready
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700">
                              <AlertCircle className="h-3.5 w-3.5" />
                              {item.issue}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {uploadReport && uploadReport.failed.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
              <p className="font-semibold">Backend Rejections:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {uploadReport.failed.map((f) => (
                  <li key={`${f.rowNumber}-${f.label}`}>
                    Row #{f.rowNumber} ({f.label}): {f.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
