import api from './api'

export const activityService = {
  async getAll(params = {}) {
    const cleanParams = {}
    if (params.activity_type) cleanParams.activity_type = params.activity_type
    if (params.year) cleanParams.year = Number(params.year)
    if (params.faculty_id) cleanParams.faculty_id = Number(params.faculty_id)
    if (params.search?.trim()) cleanParams.search = params.search.trim()
    const { data } = await api.get('/api/activities', { params: cleanParams })
    return data
  },

  async create(payload) {
    const { data } = await api.post('/api/activities', payload)
    return data
  },

  async update(activityId, payload) {
    const { data } = await api.put(`/api/activities/${activityId}`, payload)
    return data
  },

  async remove(activityId) {
    const { data } = await api.delete(`/api/activities/${activityId}`)
    return data
  },
}
