import { useEffect, useState, useCallback } from 'react'
import { apiRequest } from './api.js'
import { useAuth } from './AuthContext.jsx'

export function useResource(path) {
  const { user, socket } = useAuth()
  const key = user?.id + ':' + user?.role + ':' + path
  const [state, set] = useState({})
  const [version, bump] = useState(0)
  const reload = useCallback(() => bump(n => n + 1), [])
  useEffect(() => {
    if (!path?.startsWith('/api/reviews') && !path?.startsWith('/api/admin/reviews')) return
    window.addEventListener('edu:reviews-updated', reload)
    return () => window.removeEventListener('edu:reviews-updated', reload)
  }, [path, reload])
  useEffect(() => {
    if (!path?.startsWith('/api/tokens')) return
    window.addEventListener('edu:tokens-updated', reload)
    return () => window.removeEventListener('edu:tokens-updated', reload)
  }, [path, reload])
  useEffect(() => {
    if (path === '/api/admin/counts' || path === '/api/admin/badges') {
      window.addEventListener('edu:admin-updated',reload)
      socket?.on('notification:changed', reload)
      return () => {
        window.removeEventListener('edu:admin-updated',reload)
        socket?.off('notification:changed', reload)
      }
    }
    if (!socket || !path) return
    const events = path.startsWith('/api/tokens/orders/') ? ['payment:changed'] : {
      '/api/posts': ['posts:changed'],
      '/api/posts/mine': ['posts:changed'],
      '/api/reports': ['report:changed', 'notification:changed'],
      '/api/support': ['notification:changed'],
      '/api/connections': ['connection:changed', 'proposal:changed', 'teaching:changed'],
      '/api/teaching': ['teaching:changed'],
      '/api/teaching/notifications': ['notification:changed'],
      '/api/notifications': ['notification:changed'],
      '/api/reports/mine': ['report:changed'],
      '/api/me/support': ['support:changed', 'notification:changed'],
      '/api/reports/actions': ['report:changed', 'notification:changed'],
      '/api/admin/cases': ['notification:changed'],
      '/api/admin/reviews': ['notification:changed'],
      '/api/reviews/mine': ['notification:changed', 'teaching:changed'],
      '/api/tokens': ['token:changed'],
      '/api/tokens/package': ['payment:changed', 'notification:changed'],
      '/api/verification': ['notification:changed'],
    }[path.split('?')[0]]
    if (!events) return
    function onVisibilityChange() {
      if (!document.hidden) reload()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    for (const event of ['connect', ...events]) socket.on(event, reload)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      for (const event of ['connect', ...events]) socket.off(event, reload)
    }
  }, [socket, path, reload])
  useEffect(() => {
    if (!path) return
    const control = new AbortController()
    async function read() {
      try {
        const data = await apiRequest(path, { signal: control.signal, headers: user ? { 'x-active-role': user.role } : {} })
        if (!control.signal.aborted) set({ key, data })
      } catch (error) {
        if (!control.signal.aborted) set({ key, status: error.status, error: error.status ? error.message : "Mất kết nối với máy chủ." })
      }
    }
    read()
    return () => control.abort()
  }, [key, version, path, user])
  return { ...(key === state.key ? state : {}), reload }
}
