import { useEffect, useState } from 'react'
import { Eye, EyeOff, KeyRound, Lock, Save } from 'lucide-react'
import { facultyService } from '../services/facultyService'
import { authService } from '../services/authService'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/layout/PageHeader'
import {
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import { FacultyHeaderCard } from '../components/faculty/FacultyHeaderCard'

export function MyProfilePage() {
  const { user } = useAuth()
  const [profile, setProfile] = useState(null)
  const [form, setForm] = useState({
    faculty_name: '',
    designation: '',
    email: '',
    phone: '',
    qualification: '',
    specialization: '',
    experience_years: '',
    bio: '',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  // Account Settings -> Change Password state (authenticated only)
  const [pwForm, setPwForm] = useState({
    current_password: '',
    new_password: '',
    confirm_new_password: '',
  })
  const [showCurPw, setShowCurPw] = useState(false)
  const [showNewPw, setShowNewPw] = useState(false)
  const [showConfirmPw, setShowConfirmPw] = useState(false)
  const [pwSaving, setPwSaving] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwSuccess, setPwSuccess] = useState('')

  const loadMyProfile = async () => {
    setLoading(true)
    setError('')
    try {
      const detail = await facultyService.getMe()
      setProfile(detail)
      setForm({
        faculty_name: detail.faculty_name || '',
        designation: detail.designation || '',
        email: detail.email || '',
        phone: detail.phone || '',
        qualification: detail.qualification || '',
        specialization: detail.specialization || '',
        experience_years:
          detail.experience_years !== null && detail.experience_years !== undefined
            ? String(detail.experience_years)
            : '',
        bio: detail.bio || '',
      })
    } catch (err) {
      setError(err.message || 'Unable to load your profile.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadMyProfile()
  }, [])

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSuccessMsg('')

    if (!form.faculty_name.trim() || !form.designation.trim() || !form.email.trim()) {
      setError('Full name, designation, and email are required.')
      return
    }

    const expVal =
      form.experience_years.trim() === '' ? null : Number(form.experience_years)
    if (expVal !== null && (!Number.isFinite(expVal) || expVal < 0 || expVal > 70)) {
      setError('Experience years must be between 0 and 70.')
      return
    }

    setSaving(true)
    try {
      await facultyService.updateMe({
        faculty_name: form.faculty_name.trim(),
        designation: form.designation.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        qualification: form.qualification.trim() || null,
        specialization: form.specialization.trim() || null,
        experience_years: expVal,
        bio: form.bio.trim() || null,
      })
      setSuccessMsg('Your personal and professional profile details have been updated.')
      await loadMyProfile()
    } catch (err) {
      setError(err.message || 'Unable to update your profile.')
    } finally {
      setSaving(false)
    }
  }

  const handlePwSubmit = async (event) => {
    event.preventDefault()
    setPwError('')
    setPwSuccess('')

    if (!pwForm.current_password) {
      setPwError('Current Password is required.')
      return
    }
    if (pwForm.new_password.length < 8) {
      setPwError('New Password must contain at least 8 characters.')
      return
    }
    if (pwForm.new_password !== pwForm.confirm_new_password) {
      setPwError('New Password and Confirm New Password do not match.')
      return
    }
    if (pwForm.new_password === pwForm.current_password) {
      setPwError('New password must be different from your current password.')
      return
    }

    setPwSaving(true)
    try {
      const res = await authService.changePassword(pwForm)
      setPwSuccess(res.message || 'Password updated successfully.')
      setPwForm({ current_password: '', new_password: '', confirm_new_password: '' })
      setShowCurPw(false)
      setShowNewPw(false)
      setShowConfirmPw(false)
    } catch (err) {
      setPwError(err.message || 'Unable to update your password.')
    } finally {
      setPwSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Faculty Self-Service"
        title="My Profile"
        description="View your institutional assignment and update your permitted personal and professional profile details."
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error} onRetry={loadMyProfile} />

      {loading ? (
        <LoadingState label="Loading your profile..." />
      ) : profile ? (
        <div className="space-y-6">
          <FacultyHeaderCard faculty={profile} />

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Personal &amp; Professional Details
                </h3>
                <p className="text-xs text-slate-500">
                  Employee ID, department, and role permissions are managed by your College
                  Administrator.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                Role: {user?.role}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-100 bg-slate-50 p-4 sm:grid-cols-3">
                <div>
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Employee ID (Locked)
                  </span>
                  <p className="mt-1 font-mono text-sm font-semibold text-slate-800">
                    {profile.employee_id}
                  </p>
                </div>
                <div>
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Department (Locked)
                  </span>
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    {profile.department}
                  </p>
                </div>
                <div>
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Account Status
                  </span>
                  <p className="mt-1 text-sm font-semibold text-teal-700">
                    {user?.approval_status || 'APPROVED'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="me-name"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="me-name"
                    name="faculty_name"
                    type="text"
                    required
                    value={form.faculty_name}
                    onChange={handleChange}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="me-designation"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    Designation <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="me-designation"
                    name="designation"
                    type="text"
                    required
                    value={form.designation}
                    onChange={handleChange}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="me-email"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    Contact Email <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="me-email"
                    name="email"
                    type="email"
                    required
                    value={form.email}
                    onChange={handleChange}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="me-phone"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    Phone Number
                  </label>
                  <input
                    id="me-phone"
                    name="phone"
                    type="text"
                    maxLength={30}
                    value={form.phone}
                    onChange={handleChange}
                    placeholder="e.g., +91 98765 43210"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="me-qualification"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    Highest Qualification
                  </label>
                  <input
                    id="me-qualification"
                    name="qualification"
                    type="text"
                    maxLength={150}
                    value={form.qualification}
                    onChange={handleChange}
                    placeholder="e.g., Ph.D. in Computer Science"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="me-experience"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    Teaching / Research Experience (Years)
                  </label>
                  <input
                    id="me-experience"
                    name="experience_years"
                    type="number"
                    step="0.5"
                    min="0"
                    max="70"
                    value={form.experience_years}
                    onChange={handleChange}
                    placeholder="e.g., 8.5"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="me-specialization"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    Area of Specialization
                  </label>
                  <input
                    id="me-specialization"
                    name="specialization"
                    type="text"
                    maxLength={200}
                    value={form.specialization}
                    onChange={handleChange}
                    placeholder="e.g., Machine Learning, Distributed Systems, Cloud Security"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="me-bio"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    Professional Bio / Appraisal Statement
                  </label>
                  <textarea
                    id="me-bio"
                    name="bio"
                    rows={3}
                    maxLength={2000}
                    value={form.bio}
                    onChange={handleChange}
                    placeholder="Brief academic summary, research interests, and teaching focus..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {saving ? 'Saving Changes...' : 'Save Profile Changes'}
                </button>
              </div>
            </form>
          </div>

          <div
            id="change-password"
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Account Settings — Change Password
                </h3>
                <p className="text-xs text-slate-500">
                  Update your personal account password securely while signed in.
                </p>
              </div>
              <KeyRound className="h-5 w-5 text-teal-600" />
            </div>

            <SuccessBanner message={pwSuccess} onDismiss={() => setPwSuccess('')} />
            <ErrorBanner message={pwError} />

            <form onSubmit={handlePwSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="cp-current"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    Current Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="cp-current"
                      type={showCurPw ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={pwForm.current_password}
                      onChange={(e) =>
                        setPwForm((prev) => ({ ...prev, current_password: e.target.value }))
                      }
                      placeholder="Enter current password"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-3.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurPw((prev) => !prev)}
                      className="absolute top-2 right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      aria-label={showCurPw ? 'Hide current password' : 'Show current password'}
                    >
                      {showCurPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="cp-new"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    New Password (min 8 chars) <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="cp-new"
                      type={showNewPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={pwForm.new_password}
                      onChange={(e) =>
                        setPwForm((prev) => ({ ...prev, new_password: e.target.value }))
                      }
                      placeholder="Enter new password"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-3.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw((prev) => !prev)}
                      className="absolute top-2 right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                    >
                      {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="cp-confirm"
                    className="mb-1.5 block text-sm font-medium text-slate-700"
                  >
                    Confirm New Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="cp-confirm"
                      type={showConfirmPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={pwForm.confirm_new_password}
                      onChange={(e) =>
                        setPwForm((prev) => ({ ...prev, confirm_new_password: e.target.value }))
                      }
                      placeholder="Confirm new password"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-3.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPw((prev) => !prev)}
                      className="absolute top-2 right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      aria-label={
                        showConfirmPw ? 'Hide confirm new password' : 'Show confirm new password'
                      }
                    >
                      {showConfirmPw ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-3">
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" />
                  {pwSaving ? 'Updating Password...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  )
}
