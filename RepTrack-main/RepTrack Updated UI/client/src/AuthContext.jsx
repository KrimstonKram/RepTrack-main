import { useEffect, useState } from 'react'
import { AuthContext } from './auth-context'

async function authRequest(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })

  if (response.status === 204) return null

  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(result.error || 'Unable to complete your request. Please try again.')
  }
  return result
}

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let active = true

    authRequest('/api/auth/me')
      .then((result) => {
        if (active) setUser(result.user)
      })
      .catch(() => {
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const register = async (credentials) => {
    const result = await authRequest('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(credentials),
    })
    setUser(result.user)
    return result.user
  }

  const login = async (credentials) => {
    const result = await authRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    })
    setUser(result.user)
    return result.user
  }

  const adminLogin = async (credentials) => {
    const result = await authRequest('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    })
    setUser(result.user)
    return result.user
  }

  const logout = async () => {
    await authRequest('/api/auth/logout', { method: 'POST' })
    setUser(null)
  }

  const updateAccount = async (profile) => {
    const result = await authRequest('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    })
    setUser(result.user)
    return result.user
  }

  return (
    <AuthContext.Provider value={{ user, isLoading, register, login, adminLogin, logout, updateAccount }}>
      {children}
    </AuthContext.Provider>
  )
}
