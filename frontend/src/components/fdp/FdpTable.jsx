import { Link } from 'react-router-dom'
import { Calendar, CheckCircle2, Clock, FileText, Pencil, Trash2, XCircle } from 'lucide-react'
import { formatDate, formatHours } from '../../utils/formatters'

const STATUS_BADGES = {
  APPROVED: 'bg-teal-50 text-teal-700 ring-teal-200',
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-200',
  REJECTED: 'bg-rose-50 text-rose-700 ring-rose-200',
}

export function FdpTable({
  records,
  showFaculty = true,
  onEdit,
  onDelete,
  onApprove,
  onReject,
  onPreviewDocument,
}) {
  const hasActions = Boolean(onEdit || onDelete || onApprove || onReject)

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-3.5">Program Name</th>
              {showFaculty && <th className="px-5 py-3.5">Faculty</th>}
              <th className="px-5 py-3.5">Category</th>
              <th className="px-5 py-3.5">Duration</th>
              <th className="px-5 py-3.5">Schedule</th>
              <th className="px-5 py-3.5">Year</th>
              <th className="px-5 py-3.5">Organizer</th>
              <th className="px-5 py-3.5">Status</th>
              <th className="px-5 py-3.5">Certificate</th>
              {hasActions && <th className="px-5 py-3.5 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {records.map((rec) => {
              const status = rec.approval_status || 'APPROVED'
              const docs = rec.documents || []
              return (
                <tr key={rec.id} className="transition hover:bg-sky-50/40">
                  <td className="max-w-xs px-5 py-3.5">
                    <div className="font-medium text-slate-900">{rec.program_name}</div>
                    {rec.description && (
                      <div className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                        {rec.description}
                      </div>
                    )}
                  </td>
                  {showFaculty && (
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/faculty/${rec.faculty_id}`}
                        className="font-medium text-sky-700 hover:text-teal-700 hover:underline"
                      >
                        {rec.faculty_name || `Faculty #${rec.faculty_id}`}
                      </Link>
                    </td>
                  )}
                  <td className="px-5 py-3.5">
                    <span className="inline-flex rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700 ring-1 ring-sky-200/80">
                      {rec.category}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap text-slate-700">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Clock className="h-3.5 w-3.5 text-sky-600" />
                      {formatHours(rec.duration_hours)}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {formatDate(rec.start_date)} – {formatDate(rec.end_date)}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 font-medium text-slate-700">{rec.year}</td>
                  <td className="px-5 py-3.5 text-slate-600">{rec.organizer}</td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
                        STATUS_BADGES[status] || STATUS_BADGES.APPROVED
                      }`}
                    >
                      {status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5">
                    {docs.length === 0 ? (
                      <span className="text-xs text-slate-400">None</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {docs.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => onPreviewDocument && onPreviewDocument(doc)}
                            className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800 hover:bg-teal-100"
                          >
                            <FileText className="h-3 w-3" />
                            View
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  {hasActions && (
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {onApprove && status !== 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => onApprove(rec)}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-100"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve
                          </button>
                        )}
                        {onReject && status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => onReject(rec)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        )}
                        {onEdit && (
                          <button
                            type="button"
                            onClick={() => onEdit(rec)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        )}
                        {onDelete && (
                          <button
                            type="button"
                            onClick={() => onDelete(rec)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
