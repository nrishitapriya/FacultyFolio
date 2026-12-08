import api from './api'

export const aiSummaryService = {
  async getFacultyPreview(facultyId, { year, tone = 'appraisal' } = {}) {
    const params = { tone }
    if (year && year !== 'all') params.year = Number(year)
    const { data } = await api.get(`/api/ai-summary/faculty/${facultyId}`, { params })
    return data
  },

  async generateFacultySummary(facultyId, { year, tone = 'appraisal' } = {}) {
    const params = { tone }
    if (year && year !== 'all') params.year = Number(year)
    const { data } = await api.post(`/api/ai-summary/faculty/${facultyId}/generate`, null, {
      params,
    })
    return data
  },
}
