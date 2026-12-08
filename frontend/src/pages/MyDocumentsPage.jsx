import { useMemo, useState } from 'react'
import { Download, Eye, FileText, Trash2, UploadCloud } from 'lucide-react'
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
import { ConfirmModal } from '../components/layout/ConfirmModal'
import { DocumentPreviewModal } from '../components/documents/DocumentPreviewModal'

const DOC_TYPES = [
  'FDP_CERTIFICATE',
  'WORKSHOP_CERTIFICATE',
  'CONFERENCE_CERTIFICATE',
  'PUBLICATION_PDF',
  'AWARD_CERTIFICATE',
  'CERTIFICATION',
  'OTHER',
]

export function MyDocumentsPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [documents, facultyList] = await Promise.all([
      documentService.getAll(),
      isAdmin ? facultyService.getAll() : Promise.resolve([]),
    ])
    return { documents, facultyList }
  }, [isAdmin])

  const [title, setTitle] = useState('')
  const [docType, setDocType] = useState('FDP_CERTIFICATE')
  const [targetFacultyId, setTargetFacultyId] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [uploading, setUploading] = useState(false)

  const [facultyFilter, setFacultyFilter] = useState('')
  const [previewDoc, setPreviewDoc] = useState(null)
  const [deletingDoc, setDeletingDoc] = useState(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [actionError, setActionError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const filteredDocs = useMemo(() => {
    return (data?.documents || []).filter((doc) => {
      if (facultyFilter && String(doc.faculty_id) !== String(facultyFilter)) return false
      return true
    })
  }, [data, facultyFilter])

  const handleUpload = async (e) => {
    e.preventDefault()
    setActionError('')
    setSuccessMsg('')

    if (!selectedFile) {
      setActionError('Please choose a PDF, JPG, or PNG file to upload.')
      return
    }
    if (isAdmin && !targetFacultyId) {
      setActionError('Please select a faculty member for this document.')
      return
    }

    setUploading(true)
    try {
      const uploaded = await documentService.upload({
        file: selectedFile,
        title: title.trim() || selectedFile.name,
        document_type: docType,
        faculty_id: isAdmin ? Number(targetFacultyId) : undefined,
      })
      setSuccessMsg(`Uploaded "${uploaded.original_filename}" securely.`)
      setTitle('')
      setSelectedFile(null)
      await reload()
    } catch (err) {
      setActionError(err.message || 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const handleDownload = async (doc) => {
    setActionError('')
    try {
      const blob = await documentService.fetchFileBlob(doc.id, true)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = doc.original_filename || `document_${doc.id}`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch (err) {
      setActionError(err.message || 'Download failed.')
    }
  }

  const handleDelete = async () => {
    if (!deletingDoc) return
    setDeleteLoading(true)
    setActionError('')
    try {
      await documentService.remove(deletingDoc.id)
      setSuccessMsg(`Deleted "${deletingDoc.original_filename}".`)
      setDeletingDoc(null)
      await reload()
    } catch (err) {
      setActionError(err.message || 'Unable to delete document.')
      setDeletingDoc(null)
    } finally {
      setDeleteLoading(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Certificate Vault"
        title={isAdmin ? 'Faculty Certificates & Documents' : 'My Documents'}
        description="Upload, preview, and download verified PDF, JPG, and PNG certificates."
      />

      <SuccessBanner message={successMsg} onDismiss={() => setSuccessMsg('')} />
      <ErrorBanner message={error || actionError} onRetry={error ? reload : undefined} />

      <form
        onSubmit={handleUpload}
        className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <h2 className="mb-4 text-base font-semibold text-slate-900">
          Upload Certificate or Supporting Document
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {isAdmin && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Faculty Member <span className="text-rose-500">*</span>
              </label>
              <select
                value={targetFacultyId}
                onChange={(e) => setTargetFacultyId(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              >
                <option value="">Select faculty...</option>
                {(data?.facultyList || []).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.faculty_name} ({f.employee_id})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Document Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., AICTE FDP Certificate"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            >
              {DOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              File (PDF, JPG, PNG · max 5 MB)
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:border-sky-400">
              <UploadCloud className="h-4 w-4 shrink-0 text-sky-600" />
              <span className="truncate">
                {selectedFile ? selectedFile.name : 'Choose file...'}
              </span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={uploading}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
          >
            <UploadCloud className="h-4 w-4" />
            {uploading ? 'Uploading...' : 'Upload Document'}
          </button>
        </div>
      </form>

      {isAdmin && (data?.facultyList || []).length > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Filter by Faculty:
          </span>
          <select
            value={facultyFilter}
            onChange={(e) => setFacultyFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          >
            <option value="">All Faculty</option>
            {data.facultyList.map((f) => (
              <option key={f.id} value={f.id}>
                {f.faculty_name} ({f.employee_id})
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading uploaded documents..." />
      ) : filteredDocs.length === 0 ? (
        <EmptyState
          title="No uploaded documents yet"
          description="Upload PDF, JPG, or PNG certificates above or attach them directly when adding FDP records."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Document</th>
                  {isAdmin && <th className="px-5 py-3.5">Faculty</th>}
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Size</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredDocs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-sky-50/40">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2 font-medium text-slate-900">
                        <FileText className="h-4 w-4 shrink-0 text-sky-600" />
                        <span>{doc.title}</span>
                      </div>
                      <div className="text-xs text-slate-500">{doc.original_filename}</div>
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3.5 text-slate-600">
                        {doc.faculty_name || `Faculty #${doc.faculty_id}`}
                      </td>
                    )}
                    <td className="px-5 py-3.5">
                      <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-700 ring-1 ring-teal-200">
                        {doc.document_type.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {Math.max(1, Math.round(doc.file_size_bytes / 1024))} KB
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingDoc(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />

      <ConfirmModal
        open={Boolean(deletingDoc)}
        title="Delete Document"
        message={deletingDoc ? `Delete "${deletingDoc.original_filename}" permanently?` : ''}
        loading={deleteLoading}
        onConfirm={handleDelete}
        onCancel={() => setDeletingDoc(null)}
      />
    </div>
  )
}
