import api from './api'

export const settingsService = {
  async getPublicInstitution() {
    const { data } = await api.get('/api/settings/public')
    return data
  },

  async getInstitution() {
    const { data } = await api.get('/api/settings/institution')
    return data
  },

  async updateInstitution(payload) {
    const { data } = await api.put('/api/settings/institution', payload)
    return data
  },

  async uploadLogo(file) {
    const formData = new FormData()
    formData.append('file', file)
    const { data } = await api.post('/api/settings/institution/logo', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return data
  },

  async deleteLogo() {
    const { data } = await api.delete('/api/settings/institution/logo')
    return data
  },

  async fetchLogoUrl() {
    const response = await api.get('/api/settings/institution/logo', {
      responseType: 'blob',
    })
    return URL.createObjectURL(response.data)
  },

  async getCollegeRegistration() {
    const { data } = await api.get('/api/settings/college-registration')
    return data
  },

  async setCollegeRegistrationPassword(payload) {
    const { data } = await api.put('/api/settings/college-registration/password', payload)
    return data
  },

  async updateCollegeRegistrationStatus(payload) {
    const { data } = await api.patch('/api/settings/college-registration/status', payload)
    return data
  },

  async revokeCollegeRegistrationPassword() {
    const { data } = await api.delete('/api/settings/college-registration/password')
    return data
  },
}
