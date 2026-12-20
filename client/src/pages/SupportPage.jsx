import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import '../styles/support.css'

const categories = {
  account: 'Tài khoản', verification: 'Xác minh', connection: 'Kết nối',
  payment: 'Token và thanh toán', review: 'Đánh giá', complaint: 'Khiếu nại', other: 'Khác',
}
const statuses = {
  open: 'Mới gửi', in_progress: 'Đang xử lý', waiting_user: 'Chờ bổ sung',
  resolved: 'Đã giải quyết', closed: 'Đã đóng',
}
const path = '/api/me/support'

function SupportInbox() {
  const { mutate } = useAuth()
  const { data, error, reload } = useResource(path)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function reply(event, id) {
    event.preventDefault()
    const form = event.currentTarget
    const text = new FormData(form).get('text')
    form.dataset.requestId ||= crypto.randomUUID()
    setBusy(true)
    setMessage('')
    try {
      await mutate(path + '/' + encodeURIComponent(id) + '/messages', { text, requestId: form.dataset.requestId })
      form.reset()
      delete form.dataset.requestId
      reload()
    } catch (err) { setMessage(err.message) }
    finally { setBusy(false) }
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    setBusy(true)
    setMessage('')
    try {
      const { ticket } = await mutate(path, Object.fromEntries(new FormData(form)))
      form.reset()
      setMessage('Đã gửi yêu cầu ' + ticket.id)
      reload()
    } catch (err) {
      setMessage(Object.values(err.fields || {}).join(' ') || err.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="admin-stack">
    <form className="dashboard-card admin-stack" onSubmit={submit}>
      <h2>Gửi yêu cầu hỗ trợ</h2>
      <label className="form-field">Chủ đề
        <select name="category">{Object.entries(categories).map(([key, label]) =>
          <option key={key} value={key}>{label}</option>)}</select>
      </label>
      <label className="form-field">Tiêu đề<input name="subject" required minLength={5} maxLength={160} /></label>
      <label className="form-field">Mã tham chiếu (nếu có)<input name="referenceId" maxLength={128} /></label>
      <label className="form-field">Nội dung<textarea name="content" required rows={4} minLength={10} maxLength={2000} placeholder="Mô tả sự việc, tối thiểu 10 ký tự. Không gửi mật khẩu hoặc mã OTP." /></label>
      <button className="button button--primary" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi yêu cầu'}</button>
      {message && <p role="status">{message}</p>}
    </form>
    <section className="dashboard-card admin-stack">
      <h2>Yêu cầu gần đây</h2>
      {error && <p role="alert">{error} <button className="button button--outline button--small" onClick={reload}>Thử lại</button></p>}
      {data?.items.length === 0 && <p>Bạn chưa gửi yêu cầu nào.</p>}
      {data?.items.map(item => <details key={item._id}>
        <summary>{item.subject} · {statuses[item.status]}</summary>
        <small>Mã yêu cầu {item._id}</small>
        <p>{item.content}</p>
        {item.messages?.map(({ text, senderRole }, i) => <p key={i}><strong>{senderRole === 'admin' ? 'Hỗ trợ' : 'Bạn'}</strong> · {text}</p>)}
        {item.status !== 'closed' && <form className="admin-stack" onSubmit={e => reply(e, item._id)}>
          <label className="form-field">Trao đổi với hỗ trợ<textarea name="text" required maxLength={2000} rows={2}
            onChange={e => { delete e.target.form.dataset.requestId }} /></label>
          <div><button className="button button--primary button--small" disabled={busy}>Gửi tin nhắn</button></div>
        </form>}
      </details>)}
    </section>
  </div>
}

export default function SupportPage() {
  const { user, status } = useAuth()
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('all')
  const { data: faq, error, reload } = useResource('/api/faq')
  const results = (faq?.items || []).filter(({ role: group, title, answer }) =>
    (role === 'all' || group === 'all' || role === group) &&
    (title + ' ' + answer).toLowerCase().includes(query.trim().toLowerCase()))

  return <section className="account-page support-page"><div className="container admin-stack">
    <h1>Trung tâm hỗ trợ</h1>
    <div className="support-columns">
      <section className="dashboard-card admin-stack">
        <h2>Câu hỏi thường gặp</h2>
        <label className="form-field">Tìm hướng dẫn<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Ví dụ: kết nối, Token" /></label>
        <label className="form-field">Dành cho<select value={role} onChange={e => setRole(e.target.value)}>
          <option value="all">Tất cả</option><option value="parent">Phụ huynh</option><option value="tutor">Gia sư</option>
        </select></label>
        {results.map(({ id, title, answer }) => <details key={id}><summary>{title}</summary><p>{answer}</p></details>)}
        {error && <p role="alert">{error} <button onClick={reload}>Thử lại</button></p>}
        {!error && !faq && <p>Đang tải hướng dẫn…</p>}
        {faq && !results.length && <p role="status">Không có hướng dẫn phù hợp. Hãy thử từ khóa khác hoặc gửi yêu cầu.</p>}
        <p className="muted">{user ? 'Mở một yêu cầu gần đây để tiếp tục trao đổi với đội hỗ trợ.' : 'Đăng nhập để trao đổi trực tiếp với đội hỗ trợ.'}</p>
        {faq?.phone && <a className="text-link" href={'tel:' + faq.phone}>Gọi hỗ trợ · {faq.phone}</a>}
      </section>
      {status === 'loading' ? <p>Đang tải…</p> : user?.role === 'admin'
        ? <Link className="button button--primary" to="/admin/support">Quản lý hỗ trợ</Link>
        : user ? <SupportInbox key={user.id + user.role} />
          : <section className="dashboard-card admin-stack"><h2>Bạn cần thêm trợ giúp?</h2>
            <p>Đăng nhập để gửi yêu cầu và theo dõi phản hồi của đội hỗ trợ.</p>
            <Link className="button button--primary" to="/login?next=/support">Đăng nhập để gửi yêu cầu</Link>
            <Link className="text-link" to="/recovery">Khôi phục mật khẩu</Link>
          </section>}
    </div>
  </div></section>
}
