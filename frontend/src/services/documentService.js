import api from './api'

export const documentService = {
  async getAll(params = {}) {
    const cleanParams = {}
    if (params.faculty_id) cleanParams.faculty_id = Number(params.faculty_id)
    if (params.fdp_record_id) cleanParams.fdp_record_id = Number(params.fdp_record_id)
    if (params.activity_id) cleanParams.activity_id = Number(params.activity_id)
    const { data } = await api.get('/api/documents', { params: cleanParams })
    return data
  },

  async upload({
    file,
    title,
    document_type = 'CERTIFICATE',
    faculty_id,
    fdp_record_id,
    activity_id,
  }) {
    const formData = new FormData()
    formData.append('file', file)
    if (title?.trim()) formData.append('title', title.trim())
    if (document_type) formData.append('document_type', document_type)
    if (faculty_id) formData.append('faculty_id', String(faculty_id))
    if (fdp_record_id) formData.append('fdp_record_id', String(fdp_record_id))
    if (activity_id) formData.append('activity_id', String(activity_id))

    const { data } = await api.post('/api/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return data
  },

  async fetchFileBlob(documentId, download = false) {
    const response = await api.get(`/api/documents/${documentId}/file`, {
      params: { download },
      responseType: 'blob',
    })
    return response.data
  },

  async remove(documentId) {
    const { data } = await api.delete(`/api/documents/${documentId}`)
    return data
  },
}
