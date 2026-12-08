import api from './api'

export const userService = {
    async getAll(params = {}) {
        const cleanParams = {}
        if (params.role) cleanParams.role = params.role
        if (params.department?.trim()) cleanParams.department = params.department.trim()
        if (params.is_active !== undefined && params.is_active !== '') {
            cleanParams.is_active = params.is_active
        }
        const { data } = await api.get('/api/users', { params: cleanParams })
        return data
    },

    async create(payload) {
        const { data } = await api.post('/api/users', payload)
        return data
    },

    async update(userId, payload) {
        const { data } = await api.put(`/api/users/${userId}`, payload)
        return data
    },

    async updateStatus(userId, isActive) {
        const { data } = await api.patch(`/api/users/${userId}/status`, { is_active: isActive })
        return data
    },
}
