import { CalendarRange, RotateCcw } from 'lucide-react'

export function PeriodFilterBar({
  filters,
  onChange,
  departments = [],
  years = [],
  institutionSettings = null,
  showDepartment = true,
  showSearch = false,
  onReset,
}) {
  const enableFy = institutionSettings?.enable_financial_year ?? true
  const curAyLabel = institutionSettings?.current_academic_year_label || 'Current AY'
  const prevAyLabel = institutionSettings?.previous_academic_year_label || 'Previous AY'
  const needsYearPicker =
    filters.period_type === 'academic_year' ||
    filters.period_type === 'calendar_year' ||
    filters.period_type === 'financial_year'

  const yearChoices = years.length > 0 ? years : [new Date().getFullYear(), new Date().getFullYear() - 1]

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
          <CalendarRange className="h-3.5 w-3.5 text-sky-600" />
          Report Filters &amp; Time Period
        </span>
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-sky-700"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Filters
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {showDepartment && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Department</label>
            <select
              value={filters.department || ''}
              onChange={(e) => onChange({ ...filters, department: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            >
              <option value="">All Departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Time Period</label>
          <select
            value={filters.period_type || 'all'}
            onChange={(e) => {
              const nextType = e.target.value
              const defaultYear =
                nextType === 'academic_year'
                  ? institutionSettings?.current_academic_year || new Date().getFullYear()
                  : new Date().getFullYear()
              onChange({
                ...filters,
                period_type: nextType,
                year:
                  nextType === 'academic_year' ||
                  nextType === 'calendar_year' ||
                  nextType === 'financial_year'
                    ? filters.year || String(defaultYear)
                    : '',
              })
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">All Recorded Periods</option>
            <option value="current_academic_year">
              Current Academic Year ({curAyLabel})
            </option>
            <option value="previous_academic_year">
              Previous Academic Year ({prevAyLabel})
            </option>
            <option value="academic_year">Select Academic Year</option>
            <option value="calendar_year">Select Calendar Year</option>
            {enableFy && <option value="financial_year">Select Financial Year</option>}
            <option value="custom">Custom Date Range</option>
          </select>
        </div>

        {needsYearPicker && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              {filters.period_type === 'calendar_year' ? 'Calendar Year' : 'Start Year'}
            </label>
            <select
              value={filters.year || ''}
              onChange={(e) => onChange({ ...filters, year: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            >
              {yearChoices.map((yr) => (
                <option key={yr} value={yr}>
                  {filters.period_type === 'calendar_year' ? yr : `${yr}-${yr + 1}`}
                </option>
              ))}
            </select>
          </div>
        )}

        {filters.period_type === 'custom' && (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Start Date</label>
              <input
                type="date"
                value={filters.start_date || ''}
                onChange={(e) => onChange({ ...filters, start_date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">End Date</label>
              <input
                type="date"
                value={filters.end_date || ''}
                onChange={(e) => onChange({ ...filters, end_date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </>
        )}

        {showSearch && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Search Name / Employee ID
            </label>
            <input
              type="text"
              value={filters.search || ''}
              onChange={(e) => onChange({ ...filters, search: e.target.value })}
              placeholder="e.g. FAC101 or Dr. Sharma"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>
        )}
      </div>
    </div>
  )
}
