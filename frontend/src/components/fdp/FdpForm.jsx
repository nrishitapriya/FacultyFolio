import { useState } from 'react'
import { Upload } from 'lucide-react'
import { ErrorBanner } from '../layout/StatusBanner'

export const FDP_CATEGORIES = [
  'Faculty Development Program',
  'Workshop',
  'Seminar',
  'Conference',
  'Faculty Orientation Programme',
  'Refresher Course',
  'Online Course / Certification',
  'Other',
]

export function FdpForm({
  facultyList = [],
  initialValues = null,
  defaultFacultyId = '',
  isFacultySelfService = false,
  allowCertificateUpload = false,
  submitLabel = 'Save FDP Record',
  onSubmit,
  onCancel,
}) {
  const currentYear = new Date().getFullYear()
  const [form, setForm] = useState(() => ({
    faculty_id: initialValues?.faculty_id
      ? String(initialValues.faculty_id)
      : defaultFacultyId
        ? String(defaultFacultyId)
        : '',
    program_name: initialValues?.program_name || '',
    category: initialValues?.category || 'Faculty Development Program',
    duration_hours: initialValues?.duration_hours ?? '',
    start_date: initialValues?.start_date || '',
    end_date: initialValues?.end_date || '',
    year: initialValues?.year ?? currentYear,
    organizer: initialValues?.organizer || '',
    description: initialValues?.description || '',
  }))
  const [certificateFile, setCertificateFile] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((prev) => {
      const next = { ...prev, [name]: value }
      if (name === 'start_date' && value) {
        const parsedYear = Number(value.slice(0, 4))
        if (!Number.isNaN(parsedYear) && parsedYear >= 1950) {
          next.year = parsedYear
        }
        if (!prev.end_date || prev.end_date < value) {
          next.end_date = value
        }
      }
      return next
    })
  }

  const handleFileChange = (event) => {
    const file = event.target.files?.[0] || null
    if (!file) {
      setCertificateFile(null)
      return
    }
    const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png']
    if (file.type && !allowed.includes(file.type.toLowerCase())) {
      setError('Certificate must be a PDF, JPG, or PNG file.')
      event.target.value = ''
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Certificate file size must be 5 MB or less.')
      event.target.value = ''
      return
    }
    setError('')
    setCertificateFile(file)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    const facultyId = isFacultySelfService ? undefined : Number(form.faculty_id)
    const durationHours = Number(form.duration_hours)
    const year = Number(form.year)

    if (!isFacultySelfService && (!facultyId || facultyId <= 0)) {
      setError('Please select a faculty member.')
      return
    }
    if (!form.program_name.trim() || !form.category.trim() || !form.organizer.trim()) {
      setError('Program name, category, and organizer are required.')
      return
    }
    if (!Number.isFinite(durationHours) || durationHours <= 0 || durationHours > 2000) {
      setError('Duration hours must be greater than 0 and at most 2000.')
      return
    }
    if (!form.start_date || !form.end_date) {
      setError('Start date and end date are required.')
      return
    }
    if (form.end_date < form.start_date) {
      setError('End date cannot be earlier than start date.')
      return
    }

    const startYear = Number(form.start_date.slice(0, 4))
    const endYear = Number(form.end_date.slice(0, 4))
    if (year < startYear || year > endYear) {
      setError(`Year must fall between ${startYear} and ${endYear}.`)
      return
    }

    const payload = {
      program_name: form.program_name.trim(),
      category: form.category.trim(),
      duration_hours: durationHours,
      start_date: form.start_date,
      end_date: form.end_date,
      year,
      organizer: form.organizer.trim(),
      description: form.description.trim() || null,
    }
    if (!isFacultySelfService) {
      payload.faculty_id = facultyId
    }

    setSubmitting(true)
    try {
      await onSubmit(payload, certificateFile)
      if (!initialValues) {
        setForm({
          faculty_id: defaultFacultyId ? String(defaultFacultyId) : '',
          program_name: '',
          category: 'Faculty Development Program',
          duration_hours: '',
          start_date: '',
          end_date: '',
          year: currentYear,
          organizer: '',
          description: '',
        })
        setCertificateFile(null)
      }
    } catch (err) {
      setError(err.message || 'Unable to save FDP record.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {!isFacultySelfService && (
          <div className="sm:col-span-2">
            <label
              htmlFor="faculty_id"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Faculty Member <span className="text-rose-500">*</span>
            </label>
            <select
              id="faculty_id"
              name="faculty_id"
              required
              value={form.faculty_id}
              onChange={handleChange}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
            >
              <option value="">Select faculty member...</option>
              {facultyList.map((faculty) => (
                <option key={faculty.id} value={faculty.id}>
                  {faculty.faculty_name} ({faculty.employee_id}) — {faculty.department}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="sm:col-span-2">
          <label
            htmlFor="program_name"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            FDP / Training Program Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="program_name"
            name="program_name"
            type="text"
            required
            maxLength={255}
            value={form.program_name}
            onChange={handleChange}
            placeholder="e.g., Generative AI & Cloud Native Architectures"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="category" className="mb-1.5 block text-sm font-medium text-slate-700">
            FDP Category <span className="text-rose-500">*</span>
          </label>
          <select
            id="category"
            name="category"
            required
            value={
              FDP_CATEGORIES.includes(form.category) ? form.category : 'Other'
            }
            onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          >
            {FDP_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="duration_hours"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Duration (Hours) <span className="text-rose-500">*</span>
          </label>
          <input
            id="duration_hours"
            name="duration_hours"
            type="number"
            step="0.5"
            min="0.5"
            max="2000"
            required
            value={form.duration_hours}
            onChange={handleChange}
            placeholder="e.g., 30"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="start_date"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Start Date <span className="text-rose-500">*</span>
          </label>
          <input
            id="start_date"
            name="start_date"
            type="date"
            required
            value={form.start_date}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="end_date" className="mb-1.5 block text-sm font-medium text-slate-700">
            End Date <span className="text-rose-500">*</span>
          </label>
          <input
            id="end_date"
            name="end_date"
            type="date"
            required
            value={form.end_date}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="year" className="mb-1.5 block text-sm font-medium text-slate-700">
            Academic Year <span className="text-rose-500">*</span>
          </label>
          <input
            id="year"
            name="year"
            type="number"
            min="1950"
            max="2100"
            required
            value={form.year}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="organizer"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Organizer / Institution <span className="text-rose-500">*</span>
          </label>
          <input
            id="organizer"
            name="organizer"
            type="text"
            required
            maxLength={200}
            value={form.organizer}
            onChange={handleChange}
            placeholder="e.g., AICTE ATAL, NPTEL, IIT Madras"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="description"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Description / Key Outcomes
          </label>
          <textarea
            id="description"
            name="description"
            rows={3}
            maxLength={2000}
            value={form.description}
            onChange={handleChange}
            placeholder="Topics covered, skills gained, or appraisal relevance..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        {allowCertificateUpload && (
          <div className="sm:col-span-2">
            <label
              htmlFor="fdp-certificate-file"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Certificate Upload (PDF, JPG, PNG — max 5 MB, optional)
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs text-slate-600 hover:border-sky-400 hover:bg-sky-50/40">
              <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                <Upload className="h-4 w-4 text-sky-600" />
                {certificateFile
                  ? `${certificateFile.name} (${Math.round(certificateFile.size / 1024)} KB)`
                  : 'Choose PDF, JPG, or PNG certificate file...'}
              </span>
              <input
                id="fdp-certificate-file"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
        >
          {submitting ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  )
}
