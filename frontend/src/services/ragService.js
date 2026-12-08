import api from './api'

function buildParams(period = {}) {
  const params = {}
  if (period.department?.trim()) params.department = period.department.trim()
  if (period.period_type) params.period_type = period.period_type
  if (period.year) params.year = Number(period.year)
  if (period.start_date) params.start_date = period.start_date
  if (period.end_date) params.end_date = period.end_date
  return params
}

export const ragService = {
  async getStatus() {
    const { data } = await api.get('/api/rag/status')
    return data
  },

  async reindex(facultyId = null) {
    const params = facultyId ? { faculty_id: Number(facultyId) } : {}
    const { data } = await api.post('/api/rag/reindex', null, { params })
    return data
  },

  async getFacultySummary(facultyId, period = {}) {
    const { data } = await api.post(
      `/api/rag/faculty/${facultyId}/summary`,
      null,
      { params: buildParams(period) },
    )
    return data
  },

  async getCollegeInsights(period = {}) {
    const { data } = await api.post('/api/rag/college-insights', null, {
      params: buildParams(period),
    })
    return data
  },
}
