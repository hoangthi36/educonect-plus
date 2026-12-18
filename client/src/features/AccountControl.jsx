import { useState } from 'react'
import { useAuth, roleLabels } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'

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
