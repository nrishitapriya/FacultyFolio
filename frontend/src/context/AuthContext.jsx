import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { AUTH_EXPIRED_EVENT, authStorage } from '../services/api'
import { authService } from '../services/authService'

const AuthContext = createContext(null)

export function getHomeRouteForRole(role) {
  switch (role) {
    case 'ADMIN':
      return '/admin'
    case 'FACULTY':
      return '/my-dashboard'
    default:
      return '/login'
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => authStorage.getUser())
  const [token, setToken] = useState(() => authStorage.getToken())
  const [loading, setLoading] = useState(() => Boolean(authStorage.getToken()))
  const [sessionNotice, setSessionNotice] = useState('')

  const clearSessionState = useCallback((notice = '') => {
    authStorage.clearSession()
    setToken(null)
    setUser(null)
    if (notice) setSessionNotice(notice)
  }, [])

  useEffect(() => {
    let active = true
    const storedToken = authStorage.getToken()
    if (!storedToken) {
      setLoading(false)
      return undefined
    }

    authService
      .getMe()
      .then((me) => {
        if (!active) return
        authStorage.setSession(storedToken, me)
        setUser(me)
        setToken(storedToken)
      })
      .catch(() => {
        if (!active) return
        clearSessionState('Your session has expired. Please sign in again.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [clearSessionState])

  useEffect(() => {
    const handleExpired = (event) => {
      const msg =
        event?.detail?.message || 'Your session has expired. Please sign in again.'
      clearSessionState(msg)
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired)
  }, [clearSessionState])

  const login = useCallback(async (email, password, expectedRole = null) => {
    setSessionNotice('')
    const data = await authService.login(email, password, expectedRole)
    if (expectedRole && data.user?.role !== expectedRole) {
      authStorage.clearSession()
      throw new Error(
        expectedRole === 'ADMIN'
          ? 'This account is not registered as Admin. Please select Faculty.'
          : 'This account is not registered as Faculty. Please select Admin.',
      )
    }
    authStorage.setSession(data.access_token, data.user)
    setToken(data.access_token)
    setUser(data.user)
    return data.user
  }, [])

  const logout = useCallback(async () => {
    try {
      if (authStorage.getToken()) {
        await authService.logout()
      }
    } catch {
      // Ignore network/401 errors during logout; local session will still clear.
    } finally {
      clearSessionState('')
    }
  }, [clearSessionState])

  const value = {
    user,
    token,
    isAuthenticated: Boolean(token && user),
    loading,
    sessionNotice,
    clearSessionNotice: () => setSessionNotice(''),
    login,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider')
  }
  return ctx
}
