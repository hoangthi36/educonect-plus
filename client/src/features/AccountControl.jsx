import { useState } from 'react'
import { useAuth, roleLabels } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'

function AdminRanking({ id }) {
  const { mutate } = useAuth()
  const path = '/api/admin/tutors/' + encodeURIComponent(id)
  const { data, error, reload } = useResource(path + '/ranking')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function refresh() {
    setBusy(true)
    try {
      await mutate(path + '/recalculate-ranking', {})
      reload()
      setMessage('Đã tính lại điểm.')
    } catch (err) { setMessage(err.message) }
    finally { setBusy(false) }
  }
  return <section className="admin-impact-box">
    <h3>Điểm ưu tiên gia sư</h3>
    {data?.stats && <>
      <p>Hạng {data.stats.tier} · {Number(data.stats.priorityScore).toFixed(2)} điểm · {data.stats.ratingCount} đánh giá</p>
      <details><summary>Lịch sử cập nhật</summary>
        {!data.history.length && <p>Chưa có thay đổi.</p>}
        {data.history.map(h => <p key={h.revision}>{new Date(h.changedAt).toLocaleString('vi-VN')} · {h.oldScore} → {h.newScore}</p>)}
      </details>
    </>}
    {(error || message) && <p role="status">{error || message}</p>}
    <button type="button" className="button button--outline button--small" disabled={busy} onClick={refresh}>Tính lại điểm</button>
  </section>
}

function AccountResults({ query }) {
  const { data, error, reload } = useResource('/api/admin/accounts?q=' + encodeURIComponent(query))
  const { mutate } = useAuth()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function decide(e, item) {
    e.preventDefault()
    setBusy(true)
    const form = e.currentTarget
    try {
      const status = item.status === 'active' ? 'disabled' : 'active'
      await mutate('/api/admin/accounts/' + item.id + '/status',
        { version: item.version, status, reason: form.elements.reason.value })
      form.reset()
      setMessage('Đã lưu quyết định.')
      reload()
    } catch (err) { setMessage(err.fields?.reason || err.message) }
    finally { setBusy(false) }
  }
  if (error) return <button onClick={reload}>{error} · Thử lại</button>
  if (!data) return <p>Đang tra cứu…</p>
  return <>
    {message && <p role="status">{message}</p>}
    {!data.items.length && <p>Không tìm thấy tài khoản.</p>}
    {data.items.map(item => <form key={item.id} className="account-form" onSubmit={e => decide(e, item)}>
      <h3>{item.name} · {item.roles.map(r => roleLabels[r]).join(', ')}</h3>
      <p>{item.id} · {item.status === 'active' ? 'Đang hoạt động' : 'Đã khóa'} · {item.incidents} vụ gia sư có căn cứ</p>
      {item.roles.includes('tutor') && <AdminRanking id={item.id} />}
      <details><summary>Lịch sử xử lý</summary>
        {item.history.map(row => <p key={row._id}>{new Date(row.createdAt).toLocaleString('vi-VN')} · {row.status === 'active' ? 'Mở' : 'Khóa'} · {row.reason}</p>)}
      </details>
      <label className="form-field">Lý do<input name="reason" required maxLength="1000" /></label>
      <button className="button button--outline" disabled={busy}>{item.status === 'active' ? 'Khóa tài khoản' : 'Mở tài khoản'}</button>
    </form>)}
  </>
}

export default function AccountControl() {
  const [query, setQuery] = useState('')
  return <article className="dashboard-card">
    <h2>Quản lý tài khoản</h2>
    <form className="account-form__grid" onSubmit={e => { e.preventDefault(); setQuery(e.currentTarget.elements.q.value.trim()) }}>
      <label className="form-field">Mã, họ tên hoặc email chính xác<input name="q" required /></label>
      <button className="button button--outline">Tìm tài khoản</button>
    </form>
    {query && <AccountResults key={query} query={query} />}
  </article>
}
