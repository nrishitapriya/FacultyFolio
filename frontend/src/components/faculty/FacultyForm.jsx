import { useState } from 'react'
import { ErrorBanner } from '../layout/StatusBanner'

const INITIAL_FORM = {
  faculty_name: '',
  employee_id: '',
  department: '',
  designation: '',
  email: '',
}

const DESIGNATION_SUGGESTIONS = [
  'Professor',
  'Associate Professor',
  'Assistant Professor',
  'Lecturer',
  'Visiting Faculty',
]

export function FacultyForm({
  initialValues = null,
  submitLabel = 'Save Faculty',
  onSubmit,
  onCancel,
}) {
  const [form, setForm] = useState(() => ({
    ...INITIAL_FORM,
    ...(initialValues || {}),
  }))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    const trimmed = {
      faculty_name: form.faculty_name.trim(),
      employee_id: form.employee_id.trim(),
      department: form.department.trim(),
      designation: form.designation.trim(),
      email: form.email.trim(),
    }

    if (Object.values(trimmed).some((val) => !val)) {
      setError('All faculty fields are required.')
      return
    }

    setSubmitting(true)
    try {
      await onSubmit(trimmed)
      if (!initialValues) {
        setForm(INITIAL_FORM)
      }
    } catch (err) {
      setError(err.message || 'Unable to save faculty member.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label
            htmlFor="faculty_name"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Faculty Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="faculty_name"
            name="faculty_name"
            type="text"
            required
            maxLength={150}
            value={form.faculty_name}
            onChange={handleChange}
            placeholder="e.g., Dr. Ananya Rao"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="employee_id"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Employee ID <span className="text-rose-500">*</span>
          </label>
          <input
            id="employee_id"
            name="employee_id"
            type="text"
            required
            maxLength={50}
            value={form.employee_id}
            onChange={handleChange}
            placeholder="e.g., FAC101"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">
            Institutional Email <span className="text-rose-500">*</span>
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            maxLength={150}
            value={form.email}
            onChange={handleChange}
            placeholder="e.g., ananya.rao@college.edu"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="department"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Department <span className="text-rose-500">*</span>
          </label>
          <input
            id="department"
            name="department"
            type="text"
            required
            maxLength={100}
            value={form.department}
            onChange={handleChange}
            placeholder="e.g., Computer Science"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="designation"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Designation <span className="text-rose-500">*</span>
          </label>
          <input
            id="designation"
            name="designation"
            type="text"
            list="designation-options"
            required
            maxLength={100}
            value={form.designation}
            onChange={handleChange}
            placeholder="e.g., Associate Professor"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
          <datalist id="designation-options">
            {DESIGNATION_SUGGESTIONS.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>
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
