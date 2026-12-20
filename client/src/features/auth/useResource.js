import { useEffect, useState, useCallback } from 'react'
import { apiRequest } from './api.js'
import { useAuth } from './AuthContext.jsx'

export function useResource(path) {
  const { user } = useAuth()
  const key = user?.id + ':' + user?.role + ':' + path
  const [state, set] = useState({})
  const [version, bump] = useState(0)
  const reload = useCallback(() => bump(n => n + 1), [])
  useEffect(() => {
    const control = new AbortController()
    const change=({detail})=>{
      if(detail==='posts:changed'){
        if(path.startsWith('/api/posts'))reload()
        return
      }
      const tokens=path.startsWith('/api/tokens')
      const related=path.startsWith('/api/teaching')||path.startsWith('/api/connections')
      if((tokens&&(detail==='token:changed'||detail==='connect'))||(related&&detail!=='token:changed'))reload()
    }
    if(path==='/api/admin/counts')window.addEventListener('edu:admin-updated',reload)
    window.addEventListener('edu:change',change)
    async function read() {
      try {
        const data = await apiRequest(path, { signal: control.signal, headers: user ? { 'x-active-role': user.role } : {} })
        if (!control.signal.aborted) set({ key, data })
      } catch (error) {
        if (!control.signal.aborted) set({ key, status: error.status, error: error.status ? error.message : "Mất kết nối với máy chủ." })
      }
    }
    read()
    return () => { control.abort();window.removeEventListener('edu:admin-updated',reload); window.removeEventListener('edu:change',change) }
  }, [key, version, reload, path, user])
  return { ...(key === state.key ? state : {}), reload }
}
