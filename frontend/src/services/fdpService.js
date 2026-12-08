import api from './api'

export const fdpService = {
  async getAll(params = {}) {
    const cleanParams = {}
    if (params.category?.trim()) cleanParams.category = params.category.trim()
    if (params.department?.trim()) cleanParams.department = params.department.trim()
    if (params.year) cleanParams.year = Number(params.year)
    if (params.start_date) cleanParams.start_date = params.start_date
    if (params.end_date) cleanParams.end_date = params.end_date
    if (params.faculty_id) cleanParams.faculty_id = Number(params.faculty_id)
    if (params.approval_status) cleanParams.approval_status = params.approval_status
    const { data } = await api.get('/api/fdps', { params: cleanParams })
    return data
  },

  async getByFaculty(facultyId) {
    const { data } = await api.get(`/api/fdps/faculty/${facultyId}`)
    return data
  },

  async getById(recordId) {
    const { data } = await api.get(`/api/fdps/${recordId}`)
    return data
  },

  async create(payload) {
    const { data } = await api.post('/api/fdps', payload)
    return data
  },

  async update(recordId, payload) {
    const { data } = await api.put(`/api/fdps/${recordId}`, payload)
    return data
  },

  async approve(recordId) {
    const { data } = await api.post(`/api/fdps/${recordId}/approve`)
    return data
  },

  async reject(recordId) {
    const { data } = await api.post(`/api/fdps/${recordId}/reject`)
    return data
  },

  async remove(recordId) {
    const { data } = await api.delete(`/api/fdps/${recordId}`)
    return data
  },
}
