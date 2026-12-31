import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { apiRequest } from './api.js'
import { io } from 'socket.io-client'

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
  const sessionChannel = useRef(null)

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
    // Send and receive on the same channel object. A second object in this tab
    // would receive our own refresh and tear down the newly authenticated socket.
    const channel = new BroadcastChannel('edu-session')
    sessionChannel.current = channel
    channel.onmessage=sync
    window.addEventListener('pageshow',restore)
    return () => {
      sessionChannel.current = null
      channel.close()
      window.removeEventListener('pageshow', restore)
    }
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
    if (/^\/api\/(?:reviews\/|admin\/reviews\/|teaching\/[^/]+\/(?:reviews\/|end$|final$))/.test(path)) window.dispatchEvent(new Event('edu:reviews-updated'))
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
    sessionChannel.current?.postMessage('refresh')
    return payload.user
  }, [mutate])

  const logout = useCallback(async () => {
    await getCsrfToken({ force: true })
    await mutate('/api/auth/logout', undefined)
    revision.current++
    sessionChannel.current?.postMessage('refresh')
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
    sessionChannel.current?.postMessage('refresh')
    return user
  }, [mutate])

  const { id, role, tutorLocked } = state.user ?? {}
  const socket = useMemo(() => {
    if (!id || !['parent', 'tutor', 'admin'].includes(role) || (role === 'tutor' && tutorLocked)) return null
    return io({ transports: ['websocket'], autoConnect: false, forceNew: true,
      auth: { expectedId: id, expectedRole: role } })
  }, [id, role, tutorLocked])

  useEffect(() => {
    if (!socket) return
    function disconnected(reason) {
      if (reason === 'io server disconnect') refresh()
    }
    function failed() {
      if (!socket.active) refresh()
    }
    socket.on('disconnect', disconnected)
    socket.on('connect_error', failed)
    const start = setTimeout(() => socket.connect(), 0)
    return () => {
      clearTimeout(start)
      socket.off('disconnect', disconnected)
      socket.off('connect_error', failed)
      socket.disconnect()
    }
  }, [socket, refresh])

  const value = useMemo(() => ({
    ...state,
    socket,
    register,
    login,
    logout,
    refresh,
    updateProfile, changeRole, mutate, upload,
  }), [state, socket, changeRole, mutate, upload, register, login, logout, refresh, updateProfile])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth phải được dùng bên trong AuthProvider.')
  return context
}
