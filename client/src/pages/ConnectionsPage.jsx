import { Report } from '../features/Reports.jsx'
import { Link, useSearchParams } from 'react-router-dom'
import { useRef, useState } from 'react'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import { LiveStatus, Messages } from '../features/Live.jsx'

const base = '/api/connections'
const labels = { pending: 'Chờ phản hồi', chat: 'Đang trao đổi', declined: 'Đã từ chối', closed: 'Đã đóng', confirmed: 'Đã xác nhận học' }

function Room({ record, back, run, busy }) {
  const { user, mutate, upload } = useAuth()
  const path = base + '/' + record._id
  const proposal = record.proposal
  const [selected,choose]=useState(null)
  const dialog = useRef(null)
  const action = (action, fields = {}) => run(() => mutate(path + '/actions',
    { action, version: record.version, proposalId: proposal?.id, ...fields }))
  const formAction = (e, callback) => {
    e.preventDefault()
    const form = e.currentTarget
    const input = Object.fromEntries(new FormData(form))
    run(async () => { await callback(input); form.reset() })
  }
  return <div className="pair-chat__room">
    <button className="text-link" onClick={back}>← Tất cả kết nối</button>
    <h2>{record.endedAt ? 'Đã nghỉ' : labels[record.status]}</h2>
    <p>Mã kết nối: {record._id}</p>
    <Report record={record} selected={selected} onClear={()=>choose(null)}/>
    {user.role === 'tutor' && record.status === 'chat' && <p>Đang giữ 1 Token cho kết nối này.</p>}
    {record.status === 'pending' && (record.senderId === user.id ? <p>Đã gửi yêu cầu. Đang chờ phản hồi.</p> :
      <div className="connection-action-card__actions">
        <button className="button button--primary" disabled={busy} onClick={() => action('accept')}>Đồng ý trao đổi</button>
        <button className="button button--outline" disabled={busy} onClick={() => action('decline')}>Từ chối</button>
      </div>)}
    {['chat','confirmed','closed'].includes(record.status) && <Messages onSelect={m=>{choose(m);requestAnimationFrame(()=>document.querySelector('.pair-chat__room details')?.scrollIntoView())}} record={record} path={path} user={user} />}
    {['chat','confirmed'].includes(record.status) && <>
      <p>{record.status === 'chat' ? 'Chỉ gửi văn bản. Liên hệ và tệp sẽ mở khi xác nhận học.' : 'Bạn có thể chủ động chia sẻ liên hệ và tệp trong cuộc trò chuyện này.'}</p>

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
  const { user } = useAuth()
  const { data, error, reload } = useResource(base)
  const [params, setParams] = useSearchParams()
  const id=params.get('id')
  const select=id=>setParams(id?{id}:{})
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
  return <section className="account-page"><div className="container account-page__inner connection-page">
    <h1>Kết nối của tôi</h1><LiveStatus/>
    <Link className="text-link" to={user.role==="parent"?"/tutors":"/posts"}>{user.role==="parent"?"Tìm gia sư":"Tìm nhu cầu học"}</Link>
    {error && <button onClick={reload}>{error} · Thử lại</button>}
    {message && <p className="form-message form-message--error" role="alert">{message}</p>}

    <div className={'pair-chat' + (record ? ' has-room' : '')}>
      <aside className="pair-chat__contacts">
        {!data && !error && <p>Đang tải…</p>}
        {data?.items.length === 0 && <p>Chưa có yêu cầu.</p>}
        {data?.items.map(c => <button key={c._id} className="pair-chat__contact" onClick={() => { select(c._id); setMessage('') }}>
          {c.senderId === user.id ? 'Đã gửi' : 'Đã nhận'} · {c.endedAt ? 'Đã nghỉ' : labels[c.status]} · {c._id.slice(-8)}
        </button>)}
      </aside>
      {record && <Room key={record._id} record={record} run={run} busy={busy} back={() => select('')} />}
    </div>
  </div></section>
}
