import { useEffect, useState } from 'react'
import {
  getCurrentUser,
  login as loginRequest,
  setAccessToken,
  setUnauthorizedHandler,
} from '../api/client.js'

const tokenKey = 'corefit_access_token'

export default function useAuth() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const token = localStorage.getItem(tokenKey)

    function clearSession(message = '') {
      setAccessToken(null)
      localStorage.removeItem(tokenKey)
      if (active) {
        setUser(null)
        setError(message)
      }
    }

    setUnauthorizedHandler(() => clearSession('Phiên đăng nhập đã hết hạn.'))

    if (!token) {
      setLoading(false)
      return () => setUnauthorizedHandler(null)
    }

    setAccessToken(token)
    getCurrentUser()
      .then((response) => {
        if (active) setUser(response.data.user)
      })
      .catch((requestError) => {
        clearSession(requestError.status === 401 ? 'Phiên đăng nhập đã hết hạn.' : requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      setUnauthorizedHandler(null)
    }
  }, [])

  async function login(credentials) {
    setLoading(true)
    setError('')
    try {
      const response = await loginRequest(credentials)
      setAccessToken(response.data.accessToken)
      localStorage.setItem(tokenKey, response.data.accessToken)
      setUser(response.data.user)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  function logout() {
    setAccessToken(null)
    localStorage.removeItem(tokenKey)
    setUser(null)
  }

  return { user, loading, error, login, logout }
}
