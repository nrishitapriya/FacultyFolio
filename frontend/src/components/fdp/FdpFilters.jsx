import { Filter, RotateCcw, Search } from 'lucide-react'

export function FdpFilters({
  filters,
  onChange,
  onApply,
  onReset,
  categories = [],
  departments = [],
  facultyList = [],
  showFacultyFilter = true,
  dateError = '',
}) {
  return (
    <div className="mb-5 space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-500">
            Search Program / Organizer
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => onChange('search', e.target.value)}
              placeholder="Search program, organizer, or faculty..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
            />
          </div>
        </div>

        {showFacultyFilter && (
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500">Faculty</label>
            <select
              value={filters.faculty_id}
              onChange={(e) => onChange('faculty_id', e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
            >
              <option value="">All Faculty</option>
              {facultyList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.faculty_name}
                </option>
              ))}
            </select>
          </div>
        )}

        {departments.length > 0 && (
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500">Department</label>
            <select
              value={filters.department}
              onChange={(e) => onChange('department', e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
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
          <label className="mb-1 block text-[11px] font-medium text-slate-500">Category</label>
          <select
            value={filters.category}
            onChange={(e) => onChange('category', e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500">Start Date</label>
          <input
            type="date"
            value={filters.start_date}
            onChange={(e) => onChange('start_date', e.target.value)}
            aria-label="Start Date"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500">End Date</label>
          <input
            type="date"
            value={filters.end_date}
            onChange={(e) => onChange('end_date', e.target.value)}
            aria-label="End Date"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {dateError ? (
          <p className="text-xs font-medium text-rose-600">{dateError}</p>
        ) : (
          <p className="text-xs text-slate-500">
            Shows FDP records whose Start/End dates overlap the selected custom date range.
          </p>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear Filter
          </button>
          <button
            type="button"
            onClick={onApply}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
          >
            <Filter className="h-3.5 w-3.5" />
            Apply Filter
          </button>
        </div>
      </div>
    </div>
  )
}
