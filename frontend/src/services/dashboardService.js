import api from './api'

export const dashboardService = {
  async getSummary() {
    const { data } = await api.get('/api/dashboard')
    return data
  },

  async getCategoryStats() {
    const { data } = await api.get('/api/dashboard/categories')
    return data
  },

  async getYearStats() {
    const { data } = await api.get('/api/dashboard/years')
    return data
  },

  async checkHealth() {
    const { data } = await api.get('/health')
    return data
  },
}
