import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { ErrorBanner } from '../layout/StatusBanner'

export function UserForm({
  facultyList = [],
  initialValues = null,
  submitLabel = 'Save User',
  onSubmit,
  onCancel,
}) {
  const isEditing = Boolean(initialValues)
  const [form, setForm] = useState(() => ({
    full_name: initialValues?.full_name || '',
    email: initialValues?.email || '',
    password: '',
    role: initialValues?.role || 'FACULTY',
    department: initialValues?.department || '',
    faculty_id: initialValues?.faculty_id ? String(initialValues.faculty_id) : '',
    is_active: initialValues?.is_active ?? true,
  }))
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target
    setForm((prev) => {
      const next = { ...prev, [name]: type === 'checkbox' ? checked : value }
      if (name === 'faculty_id' && value) {
        const matched = facultyList.find((f) => String(f.id) === String(value))
        if (matched) {
          next.department = matched.department
          if (!prev.full_name.trim()) next.full_name = matched.faculty_name
          if (!prev.email.trim()) next.email = matched.email
        }
      }
      if (name === 'role' && value === 'ADMIN') {
        next.faculty_id = ''
      }
      return next
    })
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    if (!form.full_name.trim() || !form.email.trim()) {
      setError('Full name and email are required.')
      return
    }
    if (!isEditing && form.password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (isEditing && form.password && form.password.length < 8) {
      setError('New password must be at least 8 characters.')
      return
    }
    if (form.role === 'FACULTY' && !form.department.trim() && !form.faculty_id) {
      setError('Select a linked faculty profile or enter a department for Faculty accounts.')
      return
    }

    const payload = {
      full_name: form.full_name.trim(),
      email: form.email.trim().toLowerCase(),
      role: form.role,
      department: form.department.trim() || null,
      faculty_id: form.faculty_id ? Number(form.faculty_id) : null,
      is_active: Boolean(form.is_active),
    }
    if (form.password) {
      payload.password = form.password
    }

    setSubmitting(true)
    try {
      await onSubmit(payload)
    } catch (err) {
      setError(err.message || 'Unable to save user account.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="user_role" className="mb-1.5 block text-sm font-medium text-slate-700">
            Role <span className="text-rose-500">*</span>
          </label>
          <select
            id="user_role"
            name="role"
            value={form.role}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          >
            <option value="FACULTY">FACULTY</option>
            <option value="ADMIN">ADMIN</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="user_faculty_id"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Linked Faculty Profile {form.role === 'FACULTY' ? '(Recommended)' : '(Optional)'}
          </label>
          <select
            id="user_faculty_id"
            name="faculty_id"
            value={form.faculty_id}
            onChange={handleChange}
            disabled={form.role === 'ADMIN'}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-100"
          >
            <option value="">None (Unlinked)</option>
            {facultyList.map((f) => (
              <option key={f.id} value={f.id}>
                {f.faculty_name} ({f.employee_id}) — {f.department}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="user_full_name"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Full Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="user_full_name"
            name="full_name"
            type="text"
            required
            value={form.full_name}
            onChange={handleChange}
            placeholder="e.g., Dr. Kavita Nair"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="user_email" className="mb-1.5 block text-sm font-medium text-slate-700">
            Login Email <span className="text-rose-500">*</span>
          </label>
          <input
            id="user_email"
            name="email"
            type="email"
            required
            value={form.email}
            onChange={handleChange}
            placeholder="e.g., kavita.nair@college.edu"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="user_department"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Department
          </label>
          <input
            id="user_department"
            name="department"
            type="text"
            value={form.department}
            onChange={handleChange}
            placeholder={form.role === 'ADMIN' ? 'Optional for Admin' : 'e.g., Computer Science'}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="user_password"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            {isEditing ? 'New Password (leave blank to keep)' : 'Password'}{' '}
            {!isEditing && <span className="text-rose-500">*</span>}
          </label>
          <div className="relative">
            <input
              id="user_password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              required={!isEditing}
              minLength={isEditing ? undefined : 8}
              value={form.password}
              onChange={handleChange}
              placeholder="Minimum 8 characters"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute top-2 right-2 rounded p-1 text-slate-400 hover:text-slate-600"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          name="is_active"
          checked={form.is_active}
          onChange={handleChange}
          className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
        />
        Account is active (allow login)
      </label>

      <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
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
