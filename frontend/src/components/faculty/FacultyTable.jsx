import { Link } from 'react-router-dom'
import { Eye, Pencil, Trash2, Mail, Building2 } from 'lucide-react'

export function FacultyTable({ facultyList, onEdit, onDelete }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-3.5">Faculty Member</th>
              <th className="px-5 py-3.5">Employee ID</th>
              <th className="px-5 py-3.5">Department</th>
              <th className="px-5 py-3.5">Designation</th>
              <th className="px-5 py-3.5">Email</th>
              <th className="px-5 py-3.5">Registration</th>
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {facultyList.map((faculty) => (
              <tr key={faculty.id} className="transition hover:bg-sky-50/40">
                <td className="px-5 py-3.5 font-medium text-slate-900">
                  <Link
                    to={`/faculty/${faculty.id}`}
                    className="text-sky-700 hover:text-teal-700 hover:underline"
                  >
                    {faculty.faculty_name}
                  </Link>
                </td>
                <td className="px-5 py-3.5">
                  <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700">
                    {faculty.employee_id}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-teal-600" />
                    {faculty.department}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-slate-600">{faculty.designation}</td>
                <td className="px-5 py-3.5 text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    {faculty.email}
                  </span>
                </td>
                <td className="px-5 py-3.5 whitespace-nowrap">
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                      faculty.registration_method === 'COLLEGE_PASSWORD'
                        ? 'bg-teal-50 text-teal-700 ring-teal-200'
                        : 'bg-slate-100 text-slate-700 ring-slate-200'
                    }`}
                  >
                    {faculty.registration_method === 'COLLEGE_PASSWORD'
                      ? 'Self-Registered'
                      : 'Admin Added'}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <Link
                      to={`/faculty/${faculty.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Profile
                    </Link>
                    {onEdit && (
                      <button
                        type="button"
                        onClick={() => onEdit(faculty)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    )}
                    {onDelete && (
                      <button
                        type="button"
                        onClick={() => onDelete(faculty)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
