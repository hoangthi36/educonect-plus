import { useEffect, useRef, useState } from 'react'
import ReportModal from '../components/ReportModal.jsx'
import { useAuth } from '../features/auth/AuthContext.jsx'
import TeachingPanel from '../features/TeachingPanel.jsx'
import { useResource } from '../features/auth/useResource.js'
import { Link } from 'react-router-dom'
import { useTutorAccess } from '../features/auth/useTutorAccess.js'
import { apiRequest } from '../features/auth/api.js'

const base = '/api/connections'
const labels = { pending: 'Chờ phản hồi', chat: 'Đang trao đổi', declined: 'Đã từ chối', closed: 'Đã đóng', confirmed: 'Đã xác nhận học' }

function Directory({ send, busy }) {
  const { data, error, reload } = useResource(base + '/tutors')
  if (error) return <button onClick={reload}>{error} · Thử lại</button>
  if (!data) return <p>Đang tải gia sư…</p>
  if (!data.items.length) return <p>Chưa có gia sư đã xác minh.</p>
  return <div className="real-dashboard-grid">
    {data.items.map(t => <article className="dashboard-card" key={t.id}>
      <h3>{t.name} · {t.location}</h3>
      {t.offers.map((o,i) => <p key={i}>{o.subject} · {o.level} · {o.fee.toLocaleString('vi-VN')} đ / {o.minutes} phút</p>)}
      <button className="button button--outline" disabled={busy} onClick={() => send(t.id)}>Gửi yêu cầu trao đổi</button>
    </article>)}
  </div>
}


function Messages({ path, user }) {
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    const control = new AbortController()
    let cursor = 0
    let timer
    async function poll() {
      let delay = 2500
      try {
        const page = await apiRequest(path + '/messages?after=' + cursor, {
          signal: control.signal, headers: { 'x-active-role': user.role },
        })
        if (control.signal.aborted) return
        setError('')
        if (page.items.length) {
          cursor = page.items.at(-1).sequence
          setItems(old => [...old, ...page.items])
          if (page.items.length === 100) delay = 0
        }
      } catch (err) {
        if (!control.signal.aborted) setError(err.message)
      }
      if (!control.signal.aborted) timer = setTimeout(poll, delay)
    }
    poll()
    return () => { control.abort(); clearTimeout(timer) }
  }, [path, user.role])
  return <div className="pair-chat__messages" aria-live="polite">
    {error && <p role="alert">{error}</p>}
    {!items.length && !error && <p>Chưa có tin nhắn.</p>}
    {items.map(m => <div key={m._id} className="chat-message">
      <strong>{m.senderId === user.id ? 'Bạn' : 'Đối phương'}</strong>
      {m.mime ? <a className="text-link" download href={path + '/files/' + m._id}>Tải tệp · {m.mime}</a> : <p>{m.text}</p>}
    </div>)}
  </div>
}

function Room({ record, back, run, busy }) {
  const { user, mutate, upload } = useAuth()
  const path = base + '/' + record._id
  const proposal = record.proposal
  const dialog = useRef(null)
  const [reporting, setReporting] = useState(false)
  const [reportNotice, setReportNotice] = useState('')
  const action = (action, fields = {}) => run(() => mutate(path + '/actions',
    { action, version: record.version, proposalId: proposal?.id, ...fields }))
  const formAction = (e, callback) => {
    e.preventDefault()
    const form = e.currentTarget
    const input = Object.fromEntries(new FormData(form))
    run(async () => { await callback(input); form.reset() })
  }
  return <div className="pair-chat__room">
    <div className="dashboard-card__heading">
      <button className="button button--ghost button--small" onClick={back}>← Tất cả kết nối</button>
      <button type="button" className="button button--ghost button--small" onClick={() => setReporting(true)}>Báo cáo</button>
    </div>
    {reportNotice && <p className="form-message form-message--success" role="status">{reportNotice}</p>}
    {reporting && (
      <ReportModal
        contextType="connection"
        contextId={record._id}
        targetName={`Kết nối ${record._id.slice(-8)}`}
        onClose={() => setReporting(false)}
        onSubmitted={() => {
          setReporting(false)
          setReportNotice('Đã gửi phản ánh tới Admin xem xét.')
        }}
      />
    )}
    <h2>{record.endedAt ? 'Đã nghỉ' : labels[record.status]}</h2>
    <p>Mã kết nối: {record._id}</p>
    {user.role === 'tutor' && record.status === 'chat' && <p>Đang giữ 1 Token cho kết nối này.</p>}
    {record.status === 'pending' && (record.senderId === user.id ? <p>Đã gửi yêu cầu. Đang chờ phản hồi.</p> :
      <div className="connection-action-card__actions">
        <button className="button button--primary" disabled={busy} onClick={() => action('accept')}>Đồng ý trao đổi</button>
        <button className="button button--outline" disabled={busy} onClick={() => action('decline')}>Từ chối</button>
      </div>)}
    {['chat','confirmed','closed'].includes(record.status) &&
      <Messages path={path} user={user} />}
    {['chat','confirmed'].includes(record.status) && <>
      {record.status === 'confirmed' && <form className="form-field" onSubmit={e => formAction(e, input => upload(path + '/files', input.file))}>
        <label>Ảnh hoặc PDF (tối đa 3 MB)<input type="file" name="file" required accept="image/jpeg,image/png,application/pdf" /></label>
        <button disabled={busy} className="button button--outline">Gửi tệp</button>
      </form>}
    </>}
    {proposal && <article className="trial-proposal-card">
      <h3>{proposal.content}</h3><p>{proposal.schedule} · {proposal.fee.toLocaleString('vi-VN')} đ/buổi</p>
      {record.status === 'chat' && proposal.author !== user.id && <>
        <button className="button button--primary" onClick={() => dialog.current.showModal()}>Xem và xác nhận</button>
        <dialog key={proposal.id} ref={dialog} className="dashboard-card">
          <h2>Xác nhận học</h2><p>{proposal.content}</p><p>{proposal.schedule} · {proposal.fee.toLocaleString('vi-VN')} đ/buổi</p>
          <p>Xác nhận sẽ dùng 1 Token đang giữ của gia sư.</p>
          <button disabled={busy} className="button button--primary" onClick={() => { dialog.current.close(); action('confirm') }}>Xác nhận học</button>
          <button disabled={busy} className="button button--outline" onClick={() => { dialog.current.close(); action('revise') }}>Đề nghị sửa</button>
          <button className="text-link" onClick={() => dialog.current.close()}>Quay lại chat</button>
        </dialog>
      </>}
    </article>}
    {record.status === 'chat' && <>
      <form className="account-form" onSubmit={e => formAction(e, input => mutate(path + '/actions',
        { action: 'propose', version: record.version, ...input, fee: Number(input.fee) }))}>
        <label className="form-field">Nội dung học<input name="content" required /></label>
        <label className="form-field">Lịch học<input name="schedule" required /></label>
        <label className="form-field">VNĐ/buổi<input type="number" name="fee" required min="1" /></label>
        <button className="button button--primary" disabled={busy}>Gửi đề xuất học</button>
      </form>
      <button className="button button--outline" disabled={busy} onClick={() => action('close')}>Đóng kết nối và trả Token</button>
    </>}
  </div>
}

export default function ConnectionsPage() {
  const { user, mutate } = useAuth()
  const { data, error, reload } = useResource(base)
  const restriction = useTutorAccess()
  const [id, select] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const record = data?.items.find(c => c._id === id)
  async function run(fn) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try { await fn() } catch (err) { setMessage(Object.values(err.fields ?? {}).join(' ') || err.message) }
    finally { setBusy(false); reload() }
  }
  const send = targetId => run(async () => {
    const created = await mutate(base, { targetId, requestId: crypto.randomUUID() })
    select(created._id)
  })
  return <section className="account-page"><div className="container account-page__inner connection-page">
    <header className="account-page__heading">
      <div>
        <h1>Kết nối của tôi</h1>
        <p>Mã tài khoản của bạn: {user.id}</p>
      </div>
    </header>
    {error && <button onClick={reload}>{error} · Thử lại</button>}
    {message && <p className="form-message form-message--error" role="alert">{message}</p>}
    {!record && (restriction ? <Link className="button button--outline" to="/tutor/dashboard">{restriction}</Link>
      : user.role === 'parent' ? <Directory send={send} busy={busy} /> :
      <form className="dashboard-card account-lookup" onSubmit={e => { e.preventDefault(); send(e.currentTarget.elements.targetId.value.trim()) }}>
        <label className="form-field">Mã tài khoản phụ huynh<input name="targetId" required /></label>
        <button disabled={busy} className="button button--primary">Gửi yêu cầu trao đổi</button>
      </form>)}
    {!error && <div className={'pair-chat' + (record ? ' has-room' : '')}>
      <aside className="pair-chat__contacts">
        {!data && !error && <p>Đang tải…</p>}
        {data?.items.length === 0 && <p>Chưa có yêu cầu.</p>}
        {data?.items.map(c => <button key={c._id} className="pair-chat__contact" aria-pressed={record?._id === c._id} onClick={() => { select(c._id); setMessage('') }}>
          {c.senderId === user.id ? 'Đã gửi' : 'Đã nhận'} · {c.endedAt ? 'Đã nghỉ' : labels[c.status]} · {c._id.slice(-8)}
        </button>)}
      </aside>
      {record && <Room key={record._id} record={record} run={run} busy={busy} back={() => select('')} />}
    </div>}
    <TeachingPanel />
  </div></section>
}
