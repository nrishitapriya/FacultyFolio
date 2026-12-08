import api from './api'

export const facultyService = {
  async getAll(params = {}) {
    const cleanParams = {}
    if (params.department?.trim()) cleanParams.department = params.department.trim()
    if (params.search?.trim()) cleanParams.search = params.search.trim()
    const { data } = await api.get('/api/faculty', { params: cleanParams })
    return data
  },

  async getMe() {
    const { data } = await api.get('/api/faculty/me')
    return data
  },

  async updateMe(payload) {
    const { data } = await api.put('/api/faculty/me', payload)
    return data
  },

  async getById(facultyId) {
    const { data } = await api.get(`/api/faculty/${facultyId}`)
    return data
  },

  async create(payload) {
    const { data } = await api.post('/api/faculty', payload)
    return data
  },

  async update(facultyId, payload) {
    const { data } = await api.put(`/api/faculty/${facultyId}`, payload)
    return data
  },

  async remove(facultyId) {
    const { data } = await api.delete(`/api/faculty/${facultyId}`)
    return data
  },
}
