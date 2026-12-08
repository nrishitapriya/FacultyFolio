import { useEffect, useState } from 'react'
import { Building2, ImagePlus, Save, Trash2 } from 'lucide-react'
import { settingsService } from '../services/settingsService'
import { useAsyncData } from '../hooks/useAsyncData'
import { PageHeader } from '../components/layout/PageHeader'
import { ErrorBanner, LoadingState, SuccessBanner } from '../components/layout/StatusBanner'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export function SettingsPage() {
  const { data: settings, loading, error, reload } = useAsyncData(
    () => settingsService.getInstitution(),
    [],
  )

  const [institutionName, setInstitutionName] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [institutionAddress, setInstitutionAddress] = useState('')
  const [ayMonth, setAyMonth] = useState(6)
  const [ayDay, setAyDay] = useState(1)
  const [enableFy, setEnableFy] = useState(true)
  const [logoUrl, setLogoUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  useEffect(() => {
    if (!settings) return
    setInstitutionName(settings.institution_name || '')
    setContactEmail(settings.contact_email || '')
    setContactPhone(settings.contact_phone || '')
    setInstitutionAddress(settings.institution_address || '')
    setAyMonth(settings.academic_year_start_month || 6)
    setAyDay(settings.academic_year_start_day || 1)
    setEnableFy(Boolean(settings.enable_financial_year))

    let active = true
    let objectUrl = ''
    if (settings.has_logo) {
      settingsService
        .fetchLogoUrl()
        .then((url) => {
          if (active) {
            objectUrl = url
            setLogoUrl(url)
          }
        })
        .catch(() => {
          if (active) setLogoUrl('')
        })
    } else {
      setLogoUrl('')
    }
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [settings])

  const handleSave = async (e) => {
    e.preventDefault()
    setActionError('')
    setSuccessMsg('')
    setSaving(true)
    try {
      await settingsService.updateInstitution({
        institution_name: institutionName.trim(),
        contact_email: contactEmail.trim(),
        contact_phone: contactPhone.trim(),
        institution_address: institutionAddress.trim(),
        academic_year_start_month: Number(ayMonth),
        academic_year_start_day: Number(ayDay),
        enable_financial_year: enableFy,
      })
      setSuccessMsg('Institutional settings and academic year boundaries saved.')
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to save settings.')
    } finally {
      setSaving(false)
    }
  }

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setActionError('')
    setSuccessMsg('')
    setUploadingLogo(true)
    try {
      await settingsService.uploadLogo(file)
      setSuccessMsg('Institution logo updated cleanly and will appear on generated PDFs.')
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to upload institution logo.')
    } finally {
      setUploadingLogo(false)
      e.target.value = ''
    }
  }

  const handleDeleteLogo = async () => {
    setActionError('')
    try {
      await settingsService.deleteLogo()
      setLogoUrl('')
      setSuccessMsg('Institution logo removed.')
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to remove institution logo.')
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="System Configuration"
        title="Institution & Reporting Settings"
        description="Configure college branding for generated PDFs/Excels and define institutional academic year boundaries."
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      {loading ? (
        <LoadingState label="Loading institutional configuration..." />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleSave}
            className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Building2 className="h-5 w-5 text-sky-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Institution Name &amp; Academic Year Rules
              </h2>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                College / Institution Name
              </label>
              <input
                type="text"
                required
                value={institutionName}
                onChange={(e) => setInstitutionName(e.target.value)}
                placeholder="Enter official institution name"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">
                Appears on the public landing page footer, PDF report headers, consolidated Excel summaries, and dashboards.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Public Contact Email (Optional)
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="e.g. info@institution.edu"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Public Contact Phone (Optional)
                </label>
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Enter official contact number"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Institution Address (Optional)
              </label>
              <input
                type="text"
                value={institutionAddress}
                onChange={(e) => setInstitutionAddress(e.target.value)}
                placeholder="Enter campus address for the public footer"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Academic Year Start Month
                </label>
                <select
                  value={ayMonth}
                  onChange={(e) => setAyMonth(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                >
                  {MONTHS.map((m, idx) => (
                    <option key={m} value={idx + 1}>
                      {m} ({idx + 1})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Academic Year Start Day
                </label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={ayDay}
                  onChange={(e) => setAyDay(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 p-3.5 text-xs text-slate-700">
              Active computed Academic Year:{' '}
              <strong>{settings?.current_academic_year_label}</strong> · Previous Academic Year:{' '}
              <strong>{settings?.previous_academic_year_label}</strong>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-800">
              <input
                type="checkbox"
                checked={enableFy}
                onChange={(e) => setEnableFy(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <span>Enable Financial Year (April 1 – March 31) filter in Analytics &amp; Reports</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Institutional Settings'}
            </button>
          </form>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">Institution Logo</h2>
            <p className="text-xs text-slate-500">
              Upload a PNG or JPG logo (max 2 MB) to embed in official PDF appraisal reports.
            </p>

            <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Institution Logo"
                  className="max-h-32 max-w-full object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">No logo uploaded</span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100">
                <ImagePlus className="h-3.5 w-3.5" />
                {uploadingLogo ? 'Uploading...' : logoUrl ? 'Replace Logo' : 'Upload Logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleLogoUpload}
                  disabled={uploadingLogo}
                  className="hidden"
                />
              </label>

              {logoUrl && (
                <button
                  type="button"
                  onClick={handleDeleteLogo}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
