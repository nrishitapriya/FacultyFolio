import { BadgeCheck, Building2, Clock, BookOpen, Mail, User } from 'lucide-react'
import { formatHours } from '../../utils/formatters'

export function FacultyHeaderCard({ faculty }) {
  if (!faculty) return null

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-600 to-teal-600 text-lg font-bold text-white shadow-sm">
            {faculty.faculty_name
              .split(' ')
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0].toUpperCase())
              .join('')}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-slate-900">{faculty.faculty_name}</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-sky-700 ring-1 ring-sky-200">
                <BadgeCheck className="h-3.5 w-3.5" />
                {faculty.employee_id}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <User className="h-4 w-4 text-sky-600" />
                {faculty.designation}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-teal-600" />
                {faculty.department}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-4 w-4 text-slate-400" />
                {faculty.email}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:w-auto">
          <div className="rounded-xl border border-sky-100 bg-sky-50/70 px-4 py-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-700">
              <BookOpen className="h-3.5 w-3.5" />
              Total FDPs
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {faculty.total_fdp_count ?? 0}
            </p>
          </div>
          <div className="rounded-xl border border-teal-100 bg-teal-50/70 px-4 py-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-700">
              <Clock className="h-3.5 w-3.5" />
              Total Hours
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {formatHours(faculty.total_fdp_hours)}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
