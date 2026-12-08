import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { facultyService } from '../services/facultyService'
import { aiSummaryService } from '../services/aiSummaryService'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/layout/PageHeader'
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  SuccessBanner,
} from '../components/layout/StatusBanner'
import { FacultyHeaderCard } from '../components/faculty/FacultyHeaderCard'
import { AiSummaryPanel } from '../components/ai/AiSummaryPanel'

export function AiSummaryPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const isFacultyRole = user?.role === 'FACULTY'

  const [searchParams] = useSearchParams()
  const initialFacultyId = isFacultyRole
    ? String(user?.faculty_id || '')
    : searchParams.get('facultyId') || ''

  const [facultyList, setFacultyList] = useState([])
  const [selectedId, setSelectedId] = useState(initialFacultyId)
  const [selectedProfile, setSelectedProfile] = useState(null)
  const [summaryData, setSummaryData] = useState(null)
  const [selectedYear, setSelectedYear] = useState('all')
  const [tone, setTone] = useState('appraisal')
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const loadSummaryForFaculty = async (targetId, yearVal, toneVal) => {
    const [detail, preview] = await Promise.all([
      facultyService.getById(targetId),
      aiSummaryService.getFacultyPreview(targetId, { year: yearVal, tone: toneVal }),
    ])
    setSelectedProfile(detail)
    setSummaryData(preview)
  }

  const loadInitial = async (targetId) => {
    setLoading(true)
    setError('')
    try {
      const list = await facultyService.getAll()
      setFacultyList(list)
      const resolvedId = targetId || (list[0] ? String(list[0].id) : '')
      setSelectedId(resolvedId)
      if (!resolvedId) {
        setSelectedProfile(null)
        setSummaryData(null)
        return
      }
      await loadSummaryForFaculty(resolvedId, selectedYear, tone)
    } catch (err) {
      setError(err.message || 'Failed to load faculty summary data.')
      setSelectedProfile(null)
      setSummaryData(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadInitial(initialFacultyId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFacultyId])

  const handleFilterUpdate = async (nextId, nextYear, nextTone) => {
    if (!nextId) return
    setLoading(true)
    setError('')
    setSuccessMsg('')
    try {
      await loadSummaryForFaculty(nextId, nextYear, nextTone)
    } catch (err) {
      setError(err.message || 'Failed to load appraisal summary.')
    } finally {
      setLoading(false)
    }
  }

  const handleGenerateAi = async () => {
    if (!selectedId) return
    setGenerating(true)
    setError('')
    setSuccessMsg('')
    try {
      const generated = await aiSummaryService.generateFacultySummary(selectedId, {
        year: selectedYear,
        tone,
      })
      setSummaryData(generated)
      setSuccessMsg(
        generated.ai_source === 'groq' && !generated.used_fallback
          ? `Generated Groq AI (${generated.groq_model}) appraisal summary and saved it to Reports history.`
          : `Groq AI unavailable (${generated.model_error || 'fallback active'}). Generated structured fallback summary instead.`,
      )
    } catch (err) {
      setError(err.message || 'Unable to generate AI appraisal summary.')
    } finally {
      setGenerating(false)
    }
  }

  const availableYears = useMemo(() => {
    const set = new Set((selectedProfile?.fdp_records || []).map((r) => r.year).filter(Boolean))
    return Array.from(set).sort((a, b) => b - a)
  }, [selectedProfile])

  return (
    <div>
      <PageHeader
        eyebrow="GenAI Appraisal Module"
        title={isFacultyRole ? 'My AI Appraisal Summary' : 'AI Appraisal Summary'}
        description="Generate role-authorized faculty appraisal narratives using Groq AI (openai/gpt-oss-120b) from verified FDP and achievement records."
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error} onRetry={() => loadInitial(selectedId)} />

      {facultyList.length > 0 && (
        <div
          className={`mb-6 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs ${
            isFacultyRole ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
          }`}
        >
          {!isFacultyRole && (
            <div>
              <label
                htmlFor="ai-faculty-select"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500"
              >
                Faculty Member
              </label>
              <select
                id="ai-faculty-select"
                value={selectedId}
                onChange={(e) => {
                  const nextId = e.target.value
                  setSelectedId(nextId)
                  setSelectedYear('all')
                  handleFilterUpdate(nextId, 'all', tone)
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              >
                {facultyList.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.faculty_name} ({f.employee_id})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="ai-year-select"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500"
            >
              Appraisal Year
            </label>
            <select
              id="ai-year-select"
              value={selectedYear}
              onChange={(e) => {
                const nextYear = e.target.value
                setSelectedYear(nextYear)
                handleFilterUpdate(selectedId, nextYear, tone)
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ai-tone-select"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500"
            >
              Summary Format
            </label>
            <select
              id="ai-tone-select"
              value={tone}
              onChange={(e) => {
                const nextTone = e.target.value
                setTone(nextTone)
                handleFilterUpdate(selectedId, selectedYear, nextTone)
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            >
              <option value="appraisal">Annual Appraisal Report</option>
              <option value="executive">Executive Highlights</option>
              <option value="accreditation">NAAC / NBA Accreditation Brief</option>
            </select>
          </div>
        </div>
      )}

      {loading ? (
        <LoadingState label="Preparing appraisal summary data..." />
      ) : !selectedProfile || !summaryData ? (
        <EmptyState
          title="No faculty records available"
          description="No permitted faculty profile is available for appraisal summary preview."
          action={
            isAdmin && (
              <Link
                to="/faculty/add"
                className="inline-flex rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
              >
                Add Faculty Member
              </Link>
            )
          }
        />
      ) : (
        <div className="space-y-6">
          <FacultyHeaderCard faculty={selectedProfile} />
          <AiSummaryPanel
            summaryData={summaryData}
            generating={generating}
            onGenerateAi={handleGenerateAi}
          />
        </div>
      )}
    </div>
  )
}
