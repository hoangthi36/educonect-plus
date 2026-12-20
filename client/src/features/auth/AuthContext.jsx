import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { apiRequest } from './api.js'

function sessionChanged(){
  const channel=new BroadcastChannel('edu-session')
  channel.postMessage('refresh')
  channel.close()
}

const AuthContext = createContext(null)

export const roleLabels = Object.freeze({
  parent: 'Phụ huynh',
  tutor: 'Gia sư',
  admin: 'Quản trị viên',
})

export function dashboardPathForRole(role) {
  if (role === 'parent') return '/parent/dashboard'
  if (role === 'tutor') return '/tutor/dashboard'
  if (role === 'admin') return '/admin'
  return '/'
}

export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null, error: null })
  const csrfTokenRef = useRef(null)

  const revision=useRef(0)
  const refresh = useCallback(async () => {
    const version=++revision.current
    try {
      const payload = await apiRequest('/api/auth/me')
      if(version!==revision.current)return null
      setState({ status: 'authenticated', user: payload.user, error: null })
      return payload.user
    } catch (error) {
      if(version!==revision.current)return null
      if (error.status === 401) {
        setState({ status: 'guest', user: null, error: null })
        return null
      }
      setState({ status: 'error', user: null, error })
      return null
    }
  }, [])

  useEffect(() => {
    refresh()
    function sync(){
      csrfTokenRef.current=null
      setState({status:'loading',user:null,error:null})
      refresh()
    }
    function restore(e){ if(e.persisted) sync() }
    const channel=new BroadcastChannel('edu-session')
    channel.onmessage=sync
    window.addEventListener('pageshow',restore)
    return ()=>{channel.close();window.removeEventListener('pageshow',restore)}
  }, [refresh])

  const getCsrfToken = useCallback(async ({ force = false } = {}) => {
    if (!force && csrfTokenRef.current) return csrfTokenRef.current
    const payload = await apiRequest('/api/auth/csrf')
    csrfTokenRef.current = payload.csrfToken
    return payload.csrfToken
  }, [])

  const mutate = useCallback(async (path, body, method = 'POST') => {
    const csrfToken = await getCsrfToken()
    const payload=await apiRequest(path, {
      method,
      headers: { 'x-csrf-token': csrfToken, ...(path==='/api/auth/login' && window.location.pathname==='/admin/login'?{'x-admin-login':'1'}:{}), ...(state.user ? { 'x-active-role': state.user.role } : {}) },
      body,
    })
    if(state.user?.role==='admin')window.dispatchEvent(new Event('edu:admin-updated'))
    return payload
  }, [getCsrfToken, state.user])

  const upload = useCallback(async (path, file) => {
    const token = await getCsrfToken()
    const response = await fetch(path, { method: 'POST', body: file, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/octet-stream', 'x-request-id': crypto.randomUUID(), 'x-csrf-token': token, 'x-active-role': state.user.role } })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error?.message || 'Không tải được tệp.')
    return data.id
  }, [getCsrfToken, state.user])

  const register = useCallback(async (input) => {
    return mutate('/api/auth/register', input)
  }, [mutate])

  const login = useCallback(async (input) => {
    const payload = await mutate('/api/auth/login', input)
    revision.current++
    csrfTokenRef.current = null
    setState({ status: 'authenticated', user: payload.user, error: null })
    sessionChanged()
    return payload.user
  }, [mutate])

  const logout = useCallback(async () => {
    await getCsrfToken({ force: true })
    await mutate('/api/auth/logout', undefined)
    revision.current++
    sessionChanged()
    csrfTokenRef.current = null
    setState({ status: 'guest', user: null, error: null })
  }, [getCsrfToken, mutate])

  const updateProfile = useCallback(async (patch) => {
    const payload = await mutate('/api/me/profile', patch, 'PATCH')
    setState({ status: 'authenticated', user: payload.user, error: null })
    return payload.user
  }, [mutate])

  const changeRole = useCallback(async (role, profile) => {
    if (profile) await mutate('/api/me/profile/roles', { role, profile })
    const { user } = await mutate('/api/me/profile/switch', { role })
    revision.current++
    setState({ status: 'authenticated', user, error: null })
    sessionChanged()
    return user
  }, [mutate])

  const value = useMemo(() => ({
    ...state,
    register,
    login,
    logout,
    refresh,
    updateProfile, changeRole, mutate, upload,
  }), [state, changeRole, mutate, upload, register, login, logout, refresh, updateProfile])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth phải được dùng bên trong AuthProvider.')
  return context
}
