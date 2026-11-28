import * as React from 'react'
import { toast } from 'sonner'

import { ApiError, authApi } from '@/lib/api'
import type { AuthMe } from '@/types/api'

interface AuthContextValue {
  user: AuthMe | null
  loading: boolean
  error: string | null
  refreshUser: () => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<AuthMe | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const refreshUser = React.useCallback(async () => {
    try {
      const me = await authApi.me()
      setError(null)
      setUser(me)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError(null)
        setUser(null)
      } else {
        const message = err instanceof Error ? err.message : 'Unable to reach server'
        setError(message)
        setUser(null)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    let cancelled = false

    const bootstrapAuth = async () => {
      try {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
        const queryParams = new URLSearchParams(window.location.search)
        const authCode = hashParams.get('auth_code') ?? queryParams.get('auth_code')
        if (authCode) {
          window.history.replaceState({}, '', window.location.pathname)
          await authApi.exchange(authCode)
        }
        const me = await authApi.me()
        if (!cancelled) {
          setError(null)
          setUser(me)
        }
      } catch (err: unknown) {
        if (cancelled) return
        if (err instanceof ApiError && err.status === 401) {
          setError(null)
          setUser(null)
        } else {
          const message = err instanceof Error ? err.message : 'Unable to reach server'
          setError(message)
          setUser(null)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void bootstrapAuth()
    return () => {
      cancelled = true
    }
  }, [])

  const logout = React.useCallback(async () => {
    try {
      await authApi.logout()
      setUser(null)
      toast.success('Signed out cleanly.')
    } catch {
      toast.error('Failed to sign out.')
    }
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, error, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return ctx
}
