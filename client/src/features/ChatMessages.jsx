import { useEffect, useRef, useState } from 'react'
import { useAuth } from './auth/AuthContext.jsx'
import { apiRequest } from './auth/api.js'

const disconnected = 'Mất kết nối. Tin nhắn sẽ được đồng bộ khi kết nối lại.'

function ChatImage({ url, role }) {
  const [state, setState] = useState({})
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const control = new AbortController()
    let objectUrl
    setState({})
    async function load() {
      try {
        const response = await fetch(url, {
          credentials: 'same-origin', headers: { 'x-active-role': role }, signal: control.signal,
        })
        if (!response.ok) throw new Error('Không tải được ảnh. Quyền truy cập có thể đã thay đổi.')
        const blob = await response.blob()
        if (control.signal.aborted) return
        if (!['image/jpeg', 'image/png'].includes(blob.type)) throw new Error('Tệp trả về không phải ảnh JPG hoặc PNG.')
        objectUrl = URL.createObjectURL(blob)
        setState({ url: objectUrl })
      } catch (error) {
        if (!control.signal.aborted) setState({ error: error.message })
      }
    }
    load()
    return () => { control.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [url, role, retry])
  return <div className="chat-attachment">
    {state.error ? <p role="alert">{state.error} <button type="button" className="text-link" onClick={() => setRetry(n => n + 1)}>Thử tải lại ảnh</button></p>
      : state.url ? <a href={state.url} target="_blank" rel="noopener noreferrer" aria-label="Mở ảnh kích thước đầy đủ">
        <img src={state.url} alt="Ảnh trong tin nhắn" onError={() => setState({ error: 'Không thể hiển thị ảnh này.' })} />
      </a> : <p role="status">Đang tải ảnh…</p>}
  </div>
}

export default function ChatMessages({ path, record, onSelect, onLatest, complaintMode = false, selectedIds = [], children, uploadFile, busy }) {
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
  const [failed, setFailed] = useState(false)
  const [file, setFile] = useState(null)
  const attachment = useRef(null)
  const sendLock = useRef(false)
  const list = useRef(null)
  const pending = useRef(null)
  const timeline = useRef(null)

  useEffect(() => { if (items.length) onLatest?.(items.at(-1)) }, [items, onLatest])
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight }, [record.proposal?.id])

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
        if (item.connectionId === connectionId) messages.set(item.sequence, item)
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
      if (socket.connected) socket.emit('connection:leave', connectionId)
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
    if (!text || !ready || sendLock.current || !socket?.connected) return
    if (pending.current?.text !== text) pending.current = { connectionId, text, requestId: crypto.randomUUID() }
    sendLock.current = true
    setSending(true)
    setFailed(false)
    setNotice('Đang gửi…')
    try {
      const ack = await socket.timeout(8000).emitWithAck('message:send', pending.current)
      if (!ack.ok) {
        setNotice(ack.error)
        setFailed(true)
        return
      }
      timeline.current?.receive(ack.message)
      pending.current = null
      setDraft('')
      setNotice('Đã gửi')
    } catch {
      setNotice('Chưa nhận được xác nhận từ máy chủ. Nội dung được giữ lại để thử lại.')
      setFailed(true)
    } finally { sendLock.current = false; setSending(false) }
  }

  async function sendFile(selected) {
    if (!selected || busy || sendLock.current) return
    if (selected.size > 3 * 1024 * 1024) { setNotice('Tệp tối đa 3 MB.'); return }
    setFile(selected)
    if (await uploadFile(selected)) { setFile(null); setNotice('Đã gửi tệp.') }
    else setNotice('Gửi tệp chưa thành công. Bạn có thể thử lại.')
  }

  async function download(item) {
    try {
      const response = await fetch(path + '/files/' + item._id, { credentials: 'same-origin', headers: { 'x-active-role': user.role } })
      if (!response.ok) throw new Error('Không tải được tệp. Quyền truy cập có thể đã thay đổi.')
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url; link.download = item.mime === 'application/pdf' ? 'tai-lieu.pdf' : item.mime === 'image/png' ? 'hinh-anh.png' : 'hinh-anh.jpg'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) { setNotice(err.message) }
  }

  return <>
    <div className="pair-chat__messages" ref={list} aria-live="polite">
      {items[0]?.sequence > 1 && <button className="text-link" disabled={loadingOlder} onClick={older}>Xem tin trước</button>}
      {!items.length && !error && <p>{ready ? 'Chưa có tin nhắn.' : 'Đang đồng bộ…'}</p>}
      {items.map(m => <div key={m._id} className={'chat-message' + (m.senderId === user.id ? ' chat-message--mine' : '')}>
        <span>{m.senderId === user.id ? 'Bạn' : 'Đối phương'} · {new Date(m.sentAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
        {m.mime ? <>
          {['image/jpeg', 'image/png'].includes(m.mime) && <ChatImage url={path + '/files/' + encodeURIComponent(m._id)} role={user.role} />}
          <button type="button" className="text-link" onClick={() => download(m)}>Tải {m.mime === 'application/pdf' ? 'tài liệu PDF' : 'hình ảnh'}</button>
        </> : <>
          <p>{m.text}</p>
          {complaintMode && <button type="button" className="text-link" aria-pressed={selectedIds.includes(m._id)}
            disabled={selectedIds.length >= 10 && !selectedIds.includes(m._id)} onClick={() => onSelect(m)}>{selectedIds.includes(m._id) ? 'Bỏ chọn chứng cứ' : 'Chọn làm chứng cứ'}</button>}
        </>}
      </div>)}
      {children}
    </div>
    {error && <div role="alert">{error} <button className="text-link" onClick={() => {
      setReady(false)
      setRetry(n => n + 1)
      if (socket && !socket.connected) socket.connect()
    }}>Kết nối lại</button></div>}
    {record.status !== 'closed' && <>
      <form className="pair-chat__composer" onSubmit={send}>
        <small id="connection-file-hint">{record.status === 'chat' ? '📎 Chia sẻ tệp sẽ mở sau khi hai bên xác nhận học.' : 'Có thể gửi ảnh hoặc PDF, tối đa 3 MB.'}</small>
        <div>
          <button type="button" className="connection-attach" aria-label="Đính kèm tệp" aria-describedby="connection-file-hint"
            title={record.status === 'confirmed' ? 'Gửi ảnh hoặc PDF' : 'Cần xác nhận học để gửi tệp'} disabled={record.status !== 'confirmed' || busy || sending || !ready}
            onClick={() => attachment.current.click()}>📎</button>
          <input ref={attachment} type="file" hidden accept="image/jpeg,image/png,application/pdf" onChange={event => {
            const selected = event.target.files[0]; event.target.value = ''; sendFile(selected)
          }} />
          <textarea aria-label="Tin nhắn" placeholder="Nhập tin nhắn" name="text" maxLength="1000" rows={2} required
          value={draft} disabled={sending} onChange={e => { pending.current = null; setDraft(e.target.value); setNotice(''); setFailed(false) }} />
          <button className="button button--secondary" disabled={!ready || sending || !draft.trim()}>
            {sending ? 'Đang gửi…' : failed ? 'Thử lại' : 'Gửi'}
          </button></div>
        {notice && <small role="status">{notice}</small>}
        {file && <button type="button" className="text-link" disabled={busy || !ready} onClick={() => sendFile(file)}>Thử gửi lại tệp</button>}
      </form>
    </>}
    {record.status === 'closed' && <>
      {notice && <p className="connection-notice" role="status">{notice}</p>}
      <p className="connection-notice">Chat bị khóa: kết nối đã đóng. Bạn vẫn có thể xem lịch sử tin nhắn.</p>
    </>}
  </>
}
