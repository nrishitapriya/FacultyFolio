import axios from 'axios'

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '')

const TOKEN_KEY = 'fds_access_token'
const USER_KEY = 'fds_auth_user'
export const AUTH_EXPIRED_EVENT = 'fds:auth-expired'

export const authStorage = {
  getToken() {
    return localStorage.getItem(TOKEN_KEY)
  },
  getUser() {
    try {
      const raw = localStorage.getItem(USER_KEY)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  },
  setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token)
    localStorage.setItem(USER_KEY, JSON.stringify(user))
  },
  clearSession() {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
  },
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
})

api.interceptors.request.use((config) => {
  const token = authStorage.getToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

/**
 * Extract a clear, user-friendly error message from FastAPI/Axios error responses.
 */
export function extractApiErrorMessage(error) {
  if (!error) return 'An unexpected error occurred.'

  if (error.response) {
    const data = error.response.data
    if (data && Array.isArray(data.errors) && data.errors.length > 0) {
      return data.errors
        .map((item) => (item.field ? `${item.field}: ${item.message}` : item.message))
        .join(' | ')
    }
    if (data && typeof data.detail === 'string') {
      return data.detail
    }
    if (data && Array.isArray(data.detail)) {
      return data.detail
        .map((item) => {
          const field = Array.isArray(item.loc)
            ? item.loc.filter((part) => part !== 'body').join('.')
            : ''
          return field ? `${field}: ${item.msg}` : item.msg
        })
        .join(' | ')
    }
    return `Request failed with status ${error.response.status}.`
  }

  if (error.request) {
    return `Cannot reach the backend API at ${API_BASE_URL}. Ensure FastAPI is running.`
  }

  return error.message || 'An unexpected error occurred.'
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status
    const requestUrl = error.config?.url || ''
    const isLoginRequest = requestUrl.includes('/api/auth/login')

    if (status === 401 && !isLoginRequest) {
      const hadToken = Boolean(authStorage.getToken())
      authStorage.clearSession()
      if (hadToken) {
        window.dispatchEvent(
          new CustomEvent(AUTH_EXPIRED_EVENT, {
            detail: { message: extractApiErrorMessage(error) },
          }),
        )
      }
    }

    const normalized = new Error(extractApiErrorMessage(error))
    normalized.status = status
    normalized.errorCode = error.response?.data?.error_code
    normalized.original = error
    return Promise.reject(normalized)
  },
)

export default api
