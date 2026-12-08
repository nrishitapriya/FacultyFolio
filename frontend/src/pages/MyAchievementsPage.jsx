import { useMemo, useState } from 'react'
import { Award, FileText, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { activityService } from '../services/activityService'
import { documentService } from '../services/documentService'
import { facultyService } from '../services/facultyService'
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
import { ConfirmModal } from '../components/layout/ConfirmModal'
import { DocumentPreviewModal } from '../components/documents/DocumentPreviewModal'
import { formatDate } from '../utils/formatters'

const ACTIVITY_TYPES = [
  { value: 'WORKSHOP', label: 'Workshops' },
  { value: 'CONFERENCE', label: 'Conferences' },
  { value: 'RESEARCH_PUBLICATION', label: 'Research Publications' },
  { value: 'AWARD_RECOGNITION', label: 'Awards & Recognitions' },
  { value: 'CERTIFICATION', label: 'Professional Certifications' },
  { value: 'SEMINAR_WEBINAR', label: 'Seminars & Webinars' },
  { value: 'FDP_CERTIFICATE', label: 'FDP Certificates' },
  { value: 'OTHER', label: 'Other Academic Achievements' },
]

function ActivityForm({
  facultyList = [],
  isAdmin = false,
  initialValues = null,
  onSubmit,
  onCancel,
}) {
  const currentYear = new Date().getFullYear()
  const [form, setForm] = useState(() => ({
    faculty_id: initialValues?.faculty_id ? String(initialValues.faculty_id) : '',
    activity_type: initialValues?.activity_type || 'WORKSHOP',
    title: initialValues?.title || '',
    organization: initialValues?.organization || '',
    role_in_activity: initialValues?.role_in_activity || '',
    level: initialValues?.level || '',
    activity_date: initialValues?.activity_date || '',
    end_date: initialValues?.end_date || '',
    year: initialValues?.year ?? currentYear,
    duration_hours: initialValues?.duration_hours ?? '',
    credential_or_doi: initialValues?.credential_or_doi || '',
    description: initialValues?.description || '',
  }))
  const [file, setFile] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => {
      const next = { ...prev, [name]: value }
      if (name === 'activity_date' && value) {
        const y = Number(value.slice(0, 4))
        if (!Number.isNaN(y) && y >= 1950) next.year = y
      }
      return next
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (isAdmin && !initialValues && !form.faculty_id) {
      setError('Please select a faculty member.')
      return
    }
    if (!form.title.trim() || !form.organization.trim() || !form.activity_date) {
      setError('Title, organization, and activity date are required.')
      return
    }
    if (form.end_date && form.end_date < form.activity_date) {
      setError('End date cannot be earlier than start date.')
      return
    }

    const payload = {
      activity_type: form.activity_type,
      title: form.title.trim(),
      organization: form.organization.trim(),
      role_in_activity: form.role_in_activity.trim() || null,
      level: form.level.trim() || null,
      activity_date: form.activity_date,
      end_date: form.end_date || null,
      year: Number(form.year),
      duration_hours: form.duration_hours ? Number(form.duration_hours) : null,
      credential_or_doi: form.credential_or_doi.trim() || null,
      description: form.description.trim() || null,
    }
    if (isAdmin && !initialValues) {
      payload.faculty_id = Number(form.faculty_id)
    }

    setSubmitting(true)
    try {
      await onSubmit(payload, file)
    } catch (err) {
      setError(err.message || 'Unable to save academic achievement.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {isAdmin && !initialValues && (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Faculty Member <span className="text-rose-500">*</span>
            </label>
            <select
              name="faculty_id"
              required
              value={form.faculty_id}
              onChange={handleChange}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            >
              <option value="">Select faculty member...</option>
              {facultyList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.faculty_name} ({f.employee_id})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Achievement / Activity Type <span className="text-rose-500">*</span>
          </label>
          <select
            name="activity_type"
            value={form.activity_type}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          >
            {ACTIVITY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Role / Capacity
          </label>
          <input
            name="role_in_activity"
            type="text"
            value={form.role_in_activity}
            onChange={handleChange}
            placeholder="e.g., Presenter, Resource Person, Author"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Title / Publication / Certification Name <span className="text-rose-500">*</span>
          </label>
          <input
            name="title"
            type="text"
            required
            value={form.title}
            onChange={handleChange}
            placeholder="e.g., IEEE International Conference on AI Systems"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Organizer / Publisher / Issuing Body <span className="text-rose-500">*</span>
          </label>
          <input
            name="organization"
            type="text"
            required
            value={form.organization}
            onChange={handleChange}
            placeholder="e.g., IEEE, Coursera, IIT Bombay"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Level / Mode
          </label>
          <input
            name="level"
            type="text"
            value={form.level}
            onChange={handleChange}
            placeholder="e.g., International, National, Online"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Date <span className="text-rose-500">*</span>
          </label>
          <input
            name="activity_date"
            type="date"
            required
            value={form.activity_date}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Year <span className="text-rose-500">*</span>
          </label>
          <input
            name="year"
            type="number"
            min="1950"
            max="2100"
            required
            value={form.year}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Duration (Hours, optional)
          </label>
          <input
            name="duration_hours"
            type="number"
            step="0.5"
            min="0.5"
            value={form.duration_hours}
            onChange={handleChange}
            placeholder="e.g., 8"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Credential ID / DOI / ISSN (optional)
          </label>
          <input
            name="credential_or_doi"
            type="text"
            value={form.credential_or_doi}
            onChange={handleChange}
            placeholder="e.g., DOI: 10.1109/..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
          <textarea
            name="description"
            rows={2}
            value={form.description}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
        </div>

        {!initialValues && (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Supporting Document (PDF, JPG, PNG — optional)
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 hover:border-sky-400">
              <span className="inline-flex items-center gap-2 font-medium">
                <Upload className="h-4 w-4 text-sky-600" />
                {file ? file.name : 'Attach certificate or proof...'}
              </span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-5 py-2 text-sm font-semibold text-white hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
        >
          {submitting ? 'Saving...' : initialValues ? 'Update Achievement' : 'Save Achievement'}
        </button>
      </div>
    </form>
  )
}

export function MyAchievementsPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [activities, facultyList] = await Promise.all([
      activityService.getAll(),
      isAdmin ? facultyService.getAll() : Promise.resolve([]),
    ])
    return { activities, facultyList }
  }, [isAdmin])

  const [typeFilter, setTypeFilter] = useState('')
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [previewDoc, setPreviewDoc] = useState(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data?.activities || []).filter((item) => {
      if (typeFilter && item.activity_type !== typeFilter) return false
      if (!q) return true
      return (
        item.title.toLowerCase().includes(q) ||
        item.organization.toLowerCase().includes(q) ||
        (item.faculty_name || '').toLowerCase().includes(q)
      )
    })
  }, [data, typeFilter, search])

  const handleCreate = async (payload, file) => {
    const created = await activityService.create(payload)
    if (file) {
      await documentService.upload({
        file,
        title: created.title,
        document_type: created.activity_type,
        faculty_id: isAdmin ? created.faculty_id : undefined,
        activity_id: created.id,
      })
    }
    setCreateOpen(false)
    setSuccessMsg(`Added "${created.title}".`)
    await reload()
  }

  const handleUpdate = async (payload) => {
    const updated = await activityService.update(editing.id, payload)
    setEditing(null)
    setSuccessMsg(`Updated "${updated.title}".`)
    await reload()
  }

  const handleDelete = async () => {
    if (!deleting) return
    setDeleteLoading(true)
    setActionError('')
    try {
      await activityService.remove(deleting.id)
      setSuccessMsg(`Deleted "${deleting.title}".`)
      setDeleting(null)
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to delete achievement.')
      setDeleting(null)
    } finally {
      setDeleteLoading(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="My Achievements & Documents"
        title={isAdmin ? 'Academic Achievements & Activities' : 'My Achievements'}
        description="Track workshops, conferences, research publications, awards, certifications, seminars, and supporting proofs."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700"
          >
            <Plus className="h-4 w-4" />
            Add Achievement
          </button>
        }
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      <div className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search title, organizer, publisher..."
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none sm:col-span-2"
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
        >
          <option value="">All Achievement Types</option>
          {ACTIVITY_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingState label="Loading academic achievements..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No academic achievements recorded yet"
          description="Add workshops, conferences, research publications, certifications, or awards with supporting documents."
          action={
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
            >
              Add First Achievement
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((item) => {
            const label =
              ACTIVITY_TYPES.find((t) => t.value === item.activity_type)?.label ||
              item.activity_type
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-700 ring-1 ring-teal-200">
                      <Award className="h-3 w-3" />
                      {label}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">{item.year}</span>
                  </div>
                  <h3 className="mt-3 text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-1 text-xs font-medium text-sky-700">
                    {item.organization}
                    {item.level ? ` · ${item.level}` : ''}
                    {item.role_in_activity ? ` · ${item.role_in_activity}` : ''}
                  </p>
                  {isAdmin && item.faculty_name && (
                    <p className="mt-1 text-xs text-slate-500">Faculty: {item.faculty_name}</p>
                  )}
                  <p className="mt-1.5 text-xs text-slate-500">
                    Date: {formatDate(item.activity_date)}
                    {item.duration_hours ? ` · ${item.duration_hours} hrs` : ''}
                    {item.credential_or_doi ? ` · Ref: ${item.credential_or_doi}` : ''}
                  </p>
                  {item.description && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(item.documents || []).map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setPreviewDoc(doc)}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100"
                      >
                        <FileText className="h-3 w-3" />
                        View Proof
                      </button>
                    ))}
                  </div>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditing(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal
        open={createOpen}
        title="Add Academic Achievement"
        onClose={() => setCreateOpen(false)}
      >
        <ActivityForm
          facultyList={data?.facultyList || []}
          isAdmin={isAdmin}
          onSubmit={handleCreate}
          onCancel={() => setCreateOpen(false)}
        />
      </Modal>

      <Modal
        open={Boolean(editing)}
        title="Edit Academic Achievement"
        onClose={() => setEditing(null)}
      >
        {editing && (
          <ActivityForm
            key={editing.id}
            facultyList={data?.facultyList || []}
            isAdmin={isAdmin}
            initialValues={editing}
            onSubmit={handleUpdate}
            onCancel={() => setEditing(null)}
          />
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleting)}
        title="Delete Achievement"
        message={deleting ? `Delete "${deleting.title}"?` : ''}
        loading={deleteLoading}
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />

      <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  )
}
