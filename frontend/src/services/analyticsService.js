import api from './api'

export const analyticsService = {
  async getPerformance(params = {}) {
    const cleanParams = {}
    if (params.department?.trim()) cleanParams.department = params.department.trim()
    if (params.period_type) cleanParams.period_type = params.period_type
    if (params.year) cleanParams.year = Number(params.year)
    if (params.start_date) cleanParams.start_date = params.start_date
    if (params.end_date) cleanParams.end_date = params.end_date
    if (params.search?.trim()) cleanParams.search = params.search.trim()

    const { data } = await api.get('/api/analytics/performance', { params: cleanParams })
    return data
  },
}
