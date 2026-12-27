import { useEffect, useState } from 'react'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { errorText } from '../utils/uc10.js'

export default function EvidenceViewer({ url, label = 'Bằng chứng' }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [state, setState] = useState({})
  useEffect(() => {
    if (!open) return
    const control = new AbortController()
    let objectUrl
    setState({})
    fetch(url, { credentials: 'include', headers: { 'x-active-role': user.role }, signal: control.signal }).then(async response => {
      if (!response.ok) throw new Error('Không thể tải bằng chứng hoặc bạn chưa có quyền xem.')
      const type = response.headers.get('content-type') || ''
      if (type.startsWith('text/')) return { text: await response.text() }
      objectUrl = URL.createObjectURL(await response.blob())
      return { url: objectUrl, type }
    }).then(data => { if (!control.signal.aborted) setState(data) }).catch(error => {
      if (!control.signal.aborted) setState({ error: errorText(error) })
    })
    return () => { control.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [url, open, user.role])
  return <div className="uc10-evidence"><button type="button" className="text-link" aria-expanded={open} onClick={() => setOpen(!open)}>
    {open ? 'Thu gọn' : 'Xem tại chỗ'} · {label}</button>
    {open && (state.error ? <p role="alert">{state.error} <button onClick={() => setOpen(false)}>Đóng</button></p>
      : state.text ? <blockquote>{state.text}</blockquote> : !state.url ? <p role="status">Đang tải bằng chứng…</p>
        : state.type.startsWith('image/') ? <img src={state.url} alt={label} />
          : <><object data={state.url} type="application/pdf" aria-label={label}><p>Thiết bị chưa hỗ trợ xem PDF tại chỗ.</p></object>
            <a href={state.url} download="bang-chung.pdf">Tải tệp PDF</a></>)}
  </div>
}
