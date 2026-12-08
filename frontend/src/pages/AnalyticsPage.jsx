import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart3, Clock, Layers, Award } from 'lucide-react'
import { facultyService } from '../services/facultyService'
import { fdpService } from '../services/fdpService'
import { useAsyncData } from '../hooks/useAsyncData'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/layout/PageHeader'
import { StatCard } from '../components/layout/StatCard'
import { EmptyState, ErrorBanner, LoadingState } from '../components/layout/StatusBanner'
import { CategoryHoursChart } from '../components/charts/CategoryHoursChart'
import { YearTrendChart } from '../components/charts/YearTrendChart'
import { DurationDistributionChart } from '../components/charts/DurationDistributionChart'
import {
  buildFacultyLeaderboard,
  groupByDepartment,
  groupDurationBuckets,
  groupFdpsByCategory,
  groupFdpsByYear,
} from '../utils/aggregation'
import { formatHours } from '../utils/formatters'

export function AnalyticsPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [facultyList, fdpRecords] = await Promise.all([
      facultyService.getAll(),
      fdpService.getAll(),
    ])
    return { facultyList, fdpRecords }
  }, [])

  const [selectedYear, setSelectedYear] = useState('')
  const [selectedDepartment, setSelectedDepartment] = useState('')

  const departments = useMemo(() => {
    const set = new Set((data?.facultyList || []).map((f) => f.department).filter(Boolean))
    return Array.from(set).sort()
  }, [data])

  const years = useMemo(() => {
    const set = new Set((data?.fdpRecords || []).map((r) => r.year).filter(Boolean))
    return Array.from(set).sort((a, b) => b - a)
  }, [data])

  const filteredFaculty = useMemo(() => {
    if (!selectedDepartment) return data?.facultyList || []
    return (data?.facultyList || []).filter((f) => f.department === selectedDepartment)
  }, [data, selectedDepartment])

  const filteredRecords = useMemo(() => {
    const allowedIds = new Set(filteredFaculty.map((f) => f.id))
    return (data?.fdpRecords || []).filter((rec) => {
      if (selectedDepartment && !allowedIds.has(rec.faculty_id)) return false
      if (selectedYear && String(rec.year) !== String(selectedYear)) return false
      return true
    })
  }, [data, filteredFaculty, selectedDepartment, selectedYear])

  const categoryStats = useMemo(
    () => groupFdpsByCategory(filteredRecords),
    [filteredRecords],
  )
  const yearStats = useMemo(() => groupFdpsByYear(filteredRecords), [filteredRecords])
  const durationBuckets = useMemo(
    () => groupDurationBuckets(filteredRecords),
    [filteredRecords],
  )
  const leaderboard = useMemo(
    () => buildFacultyLeaderboard(filteredFaculty, filteredRecords).slice(0, 8),
    [filteredFaculty, filteredRecords],
  )
  const departmentSummary = useMemo(
    () => groupByDepartment(filteredFaculty, filteredRecords),
    [filteredFaculty, filteredRecords],
  )

  const totalHours = useMemo(
    () => filteredRecords.reduce((sum, rec) => sum + Number(rec.duration_hours || 0), 0),
    [filteredRecords],
  )
  const avgHours = filteredRecords.length > 0 ? totalHours / filteredRecords.length : 0

  return (
    <div>
      <PageHeader
        eyebrow="Insights"
        title="FDP Analytics"
        description="Interactive charts breaking down faculty development hours by category, year, duration, and contributor."
      />

      <ErrorBanner message={error} onRetry={reload} />

      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <select
          value={selectedDepartment}
          onChange={(e) => setSelectedDepartment(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          value={selectedYear}
          onChange={(e) => setSelectedYear(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
        >
          <option value="">All Years</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        {(selectedDepartment || selectedYear) && (
          <button
            type="button"
            onClick={() => {
              setSelectedDepartment('')
              setSelectedYear('')
            }}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Reset Filters
          </button>
        )}
      </div>

      {loading ? (
        <LoadingState label="Computing analytics..." />
      ) : (data?.fdpRecords || []).length === 0 ? (
        <EmptyState
          title="No analytics data available yet"
          description="Add faculty profiles and FDP records to explore category, year, and duration charts."
          action={
            isAdmin && (
              <Link
                to="/fdps/add"
                className="inline-flex rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
              >
                Add FDP Record
              </Link>
            )
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Filtered Programs"
              value={filteredRecords.length}
              icon={BarChart3}
              accent="sky"
            />
            <StatCard
              title="Filtered Total Hours"
              value={formatHours(totalHours)}
              icon={Clock}
              accent="teal"
            />
            <StatCard
              title="Avg Hours / FDP"
              value={formatHours(avgHours)}
              icon={Layers}
              accent="cyan"
            />
            <StatCard
              title="Top Category"
              value={categoryStats[0]?.category || '—'}
              subtitle={
                categoryStats[0] ? formatHours(categoryStats[0].total_hours) : undefined
              }
              icon={Award}
              accent="indigo"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <CategoryHoursChart data={categoryStats} variant="bar" />
            <CategoryHoursChart
              data={categoryStats}
              variant="pie"
              title="Category Share by Hours"
            />
            <YearTrendChart data={yearStats} />
            <DurationDistributionChart data={durationBuckets} />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-base font-semibold text-slate-900">
              Department-wise Faculty &amp; FDP Summary
            </h3>
            <p className="mb-4 text-xs text-slate-500">
              Faculty count, FDP participation, and total verified hours by department
            </p>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Faculty Count</th>
                    <th className="px-4 py-3">FDP Count</th>
                    <th className="px-4 py-3">Total Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {departmentSummary.map((dept) => (
                    <tr key={dept.department} className="hover:bg-sky-50/40">
                      <td className="px-4 py-3 font-medium text-slate-900">{dept.department}</td>
                      <td className="px-4 py-3 text-slate-700">{dept.faculty_count}</td>
                      <td className="px-4 py-3 text-slate-700">{dept.fdp_count}</td>
                      <td className="px-4 py-3 font-semibold text-teal-700">
                        {formatHours(dept.total_hours)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-base font-semibold text-slate-900">
              Faculty Participation Leaderboard
            </h3>
            <p className="mb-4 text-xs text-slate-500">
              Ranked by total verified FDP hours within the selected scope
            </p>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Faculty Member</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">FDP Count</th>
                    <th className="px-4 py-3">Total Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leaderboard.map((item) => (
                    <tr key={item.id} className="hover:bg-sky-50/40">
                      <td className="px-4 py-3 font-medium">
                        <Link
                          to={`/faculty/${item.id}`}
                          className="text-sky-700 hover:underline"
                        >
                          {item.faculty_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.department}</td>
                      <td className="px-4 py-3 text-slate-700">{item.fdp_count}</td>
                      <td className="px-4 py-3 font-semibold text-teal-700">
                        {formatHours(item.total_hours)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
