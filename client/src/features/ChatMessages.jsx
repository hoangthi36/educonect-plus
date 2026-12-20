import { useEffect, useRef, useState } from 'react'
import { useAuth } from './auth/AuthContext.jsx'
import { apiRequest } from './auth/api.js'

const disconnected = 'Mất kết nối. Tin nhắn sẽ được đồng bộ khi kết nối lại.'

export default function ChatMessages({ path, record }) {
  const { user, socket } = useAuth()
  const connectionId = record._id
  const [items, setItems] = useState([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [retry, setRetry] = useState(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const list = useRef(null)
  const pending = useRef(null)
  const timeline = useRef(null)

  useEffect(() => {
    if (!socket) return
    const control = new AbortController()
    const messages = new Map()
    let cursor = 0
    let target = 0
    let joined = false
    let loading = false
    let generation = 0
    function merge(batch, older = false) {
      const box = list.current
      const height = box?.scrollHeight ?? 0
      const follow = !box || height - box.scrollTop - box.clientHeight < 60 || !messages.size
      for (const item of batch) {
        if (item.connectionId === connectionId) messages.set(item._id, item)
      }
      const sorted = [...messages.values()].sort((a, b) => a.sequence - b.sequence)
      for (const item of sorted) if (item.sequence === cursor + 1) cursor++
      setItems(sorted.filter(item => item.sequence <= cursor))
      requestAnimationFrame(() => {
        if (!box || control.signal.aborted) return
        if (older) box.scrollTop += box.scrollHeight - height
        else if (follow) box.scrollTop = box.scrollHeight
      })
    }

    async function catchUp() {
      if (!joined || loading) return
      loading = true
      try {
        while (joined && cursor < target) {
          const start = cursor
          const page = await apiRequest(path + '/messages?after=' + start, {
            signal: control.signal, headers: { 'x-active-role': user.role },
          })
          if (control.signal.aborted) return
          merge(page.items)
          if (cursor === start) throw new Error('Chưa tải đủ lịch sử tin nhắn.')
        }
        if (joined) setReady(true)
      } catch (err) {
        if (!control.signal.aborted) setError(err.message)
      } finally { loading = false }
    }

    function receive(item) {
      if (item.connectionId !== connectionId || control.signal.aborted) return
      target = Math.max(target, item.sequence)
      merge([item])
      if (cursor < target) catchUp()
    }
    timeline.current = { receive, merge }
    async function join() {
      const attempt = ++generation
      setError('')
      try {
        const ack = await socket.timeout(8000).emitWithAck('connection:join', { connectionId, afterSequence: cursor })
        if (attempt !== generation) return
        if (!ack.ok) {
          setItems([])
          setError(ack.error)
          return
        }
        // Start with the latest page. Reconnect from the last uninterrupted sequence.
        if (!cursor) cursor = Math.max(0, ack.sequence - 100)
        target = Math.max(target, ack.sequence)
        joined = true
        await catchUp()
      } catch {
        if (attempt === generation) setError(disconnected)
      }
    }
    function offline() {
      generation++
      joined = false
      setReady(false)
      setError(disconnected)
    }
    socket.on('message:created', receive)
    socket.on('connect', join)
    socket.on('disconnect', offline)
    socket.on('connect_error', offline)
    if (socket.connected) queueMicrotask(() => {
      if (!control.signal.aborted && socket.connected) join()
    })
    else if (!socket.active) offline()
    return () => {
      control.abort()
      generation++
      joined = false
      timeline.current = null
      socket.off('message:created', receive)
      socket.off('connect', join)
      socket.off('disconnect', offline)
      socket.off('connect_error', offline)
      if (socket.connected) socket.emit('connection:leave')
    }
  }, [socket, connectionId, path, user.role, retry])

  async function older() {
    setLoadingOlder(true)
    try {
      const page = await apiRequest(path + '/messages?before=' + items[0].sequence, { headers: { 'x-active-role': user.role } })
      timeline.current?.merge(page.items, true)
    } catch (err) { setError(err.message) }
    finally { setLoadingOlder(false) }
  }

  async function send(event) {
    event.preventDefault()
    const text = draft.trim()
    if (!text || !ready || sending || !socket.connected) return
    if (pending.current?.text !== text) pending.current = { connectionId, text, requestId: crypto.randomUUID() }
    setSending(true)
    setNotice('Đang gửi…')
    try {
      const ack = await socket.timeout(8000).emitWithAck('message:send', pending.current)
      if (!ack.ok) {
        setNotice(ack.error)
        return
      }
      timeline.current?.receive(ack.message)
      pending.current = null
      setDraft('')
      setNotice('Đã gửi')
    } catch {
      setNotice('Chưa nhận được xác nhận. Thử lại để kiểm tra tin này.')
    } finally { setSending(false) }
  }

  return <>
    <div className="pair-chat__messages" ref={list} aria-live="polite">
      {items[0]?.sequence > 1 && <button className="text-link" disabled={loadingOlder} onClick={older}>Xem tin trước</button>}
      {!items.length && !error && <p>{ready ? 'Chưa có tin nhắn.' : 'Đang đồng bộ…'}</p>}
      {items.map(m => <div key={m._id} className={'chat-message' + (m.senderId === user.id ? ' chat-message--mine' : '')}>
        <span>{m.senderId === user.id ? 'Bạn' : 'Đối phương'} · {new Date(m.sentAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
        {m.mime ? <a className="text-link" download href={path + '/files/' + m._id}>Tải tệp · {m.mime}</a> : <p>{m.text}</p>}
      </div>)}
    </div>
    {error && <div role="alert">{error} <button className="text-link" onClick={() => {
      setReady(false)
      setRetry(n => n + 1)
      if (!socket.connected) socket.connect()
    }}>Kết nối lại</button></div>}
    {record.status !== 'closed' && <>
      <p>{record.status === 'chat' ? 'Chỉ gửi văn bản. Liên hệ và tệp sẽ mở khi xác nhận học.' : 'Bạn có thể chủ động chia sẻ liên hệ và tệp trong cuộc trò chuyện này.'}</p>
      <form className="pair-chat__composer" onSubmit={send}>
        <div><input aria-label="Tin nhắn" placeholder="Nhập tin nhắn" name="text" maxLength="1000" required
          value={draft} disabled={sending} onChange={e => { setDraft(e.target.value); setNotice('') }} />
          <button className="button button--secondary" disabled={!ready || sending || !draft.trim()}>
            {!sending && notice && draft ? 'Thử lại' : 'Gửi'}
          </button></div>
        {notice && <small role="status">{notice}</small>}
      </form>
    </>}
  </>
}
