import api from './api'

export const authService = {
  async login(email, password, expectedRole = null) {
    const payload = { email, password }
    if (expectedRole) {
      payload.expected_role = expectedRole
    }
    const { data } = await api.post('/api/auth/login', payload)
    return data
  },

  async registerFaculty(payload) {
    const { data } = await api.post('/api/auth/register-faculty', payload)
    return data
  },

  async getCollegeRegistrationStatus() {
    const { data } = await api.get('/api/auth/college-registration-status')
    return data
  },

  async registerFacultyWithCollegePassword(payload) {
    const { data } = await api.post('/api/auth/register-faculty/college-password', payload)
    return data
  },

  async forgotPassword(email) {
    const { data } = await api.post('/api/auth/forgot-password', { email })
    return data
  },

  async resetPassword(payload) {
    const { data } = await api.post('/api/auth/reset-password', payload)
    return data
  },

  async changePassword(payload) {
    const { data } = await api.post('/api/auth/change-password', payload)
    return data
  },

  async getMe() {
    const { data } = await api.get('/api/auth/me')
    return data
  },

  async logout() {
    const { data } = await api.post('/api/auth/logout')
    return data
  },
}
