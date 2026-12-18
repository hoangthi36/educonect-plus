import { useEffect, useState, useCallback } from 'react'
import { apiRequest } from './api.js'
import { useAuth } from './AuthContext.jsx'

export function useResource(path, interval = 0) {
  const { user } = useAuth()
  const key = user?.id + ':' + user?.role + ':' + path
  const [state, set] = useState({})
  const [version, bump] = useState(0)
  const reload = useCallback(() => bump(n => n + 1), [])
  useEffect(() => {
    const control = new AbortController()
    let timer
    async function read() {
      try {
        const data = await apiRequest(path, { signal: control.signal, headers: user ? { 'x-active-role': user.role } : {} })
        if (!control.signal.aborted) set({ key, data })
      } catch (error) {
        if (!control.signal.aborted) set({ key, status: error.status, error: error.status ? error.message : "Mất kết nối với máy chủ." })
      }
      if (interval && !control.signal.aborted) timer = setTimeout(read, interval)
    }
    read()
    return () => { control.abort(); clearTimeout(timer) }
  }, [key, version, interval, path, user?.role])
  return { ...(key === state.key ? state : {}), reload }
}
