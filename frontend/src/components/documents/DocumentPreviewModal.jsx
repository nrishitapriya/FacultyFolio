import { useEffect, useState } from 'react'
import { Download, FileText } from 'lucide-react'
import { documentService } from '../../services/documentService'
import { Modal } from '../layout/Modal'
import { ErrorBanner, LoadingState } from '../layout/StatusBanner'

export function DocumentPreviewModal({ doc, onClose }) {
  const [objectUrl, setObjectUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!doc) return undefined
    let active = true
    let createdUrl = ''

    setLoading(true)
    setError('')
    setObjectUrl('')

    documentService
      .fetchFileBlob(doc.id, false)
      .then((blob) => {
        if (!active) return
        createdUrl = URL.createObjectURL(blob)
        setObjectUrl(createdUrl)
      })
      .catch((err) => {
        if (!active) return
        setError(err.message || 'Unable to load document preview.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [doc])

  const handleDownload = async () => {
    if (!doc) return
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
      setError(err.message || 'Failed to download document.')
    }
  }

  return (
    <Modal
      open={Boolean(doc)}
      title={doc ? doc.title || doc.original_filename : 'Document Preview'}
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      {doc && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
              <FileText className="h-4 w-4 text-sky-600" />
              {doc.original_filename} ({Math.max(1, Math.round(doc.file_size_bytes / 1024))} KB)
            </span>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-700"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </button>
          </div>

          <ErrorBanner message={error} />

          {loading ? (
            <LoadingState label="Loading document preview..." />
          ) : objectUrl ? (
            doc.content_type === 'application/pdf' ? (
              <iframe
                src={objectUrl}
                title={doc.original_filename}
                className="h-[65vh] w-full rounded-lg border border-slate-200"
              />
            ) : (
              <div className="flex max-h-[65vh] items-center justify-center overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3">
                <img
                  src={objectUrl}
                  alt={doc.title || doc.original_filename}
                  className="max-h-[60vh] rounded object-contain"
                />
              </div>
            )
          ) : null}
        </div>
      )}
    </Modal>
  )
}
