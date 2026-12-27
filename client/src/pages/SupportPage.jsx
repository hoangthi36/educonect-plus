import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MyCases } from '../features/Reports.jsx'
import CaseActions from '../features/CaseActions.jsx'
import { Result } from '../components/Resource.jsx'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import { shortCode, caseStates, errorText, vnDate } from '../utils/uc10.js'
import '../styles/support.css'

const categories = { account: 'Tài khoản', verification: 'Xác minh', connection: 'Kết nối', payment: 'Token và thanh toán', review: 'Đánh giá', complaint: 'Khiếu nại', other: 'Khác' }
const statuses = { open: 'Mới gửi', in_progress: 'Đang xử lý', waiting_user: 'Chờ bổ sung', resolved: 'Đã giải quyết', closed: 'Đã đóng', done: 'Đã hoàn tất', processing: 'Đang xử lý' }
const path = '/api/me/support'

function SupportInbox() {
  const { mutate } = useAuth()
  const list = useResource(path)
  const legacy = useResource('/api/support')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [fields, setFields] = useState({})
  const [issue, setIssue] = useState('')
  async function submit(e, id) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget
    const data = Object.fromEntries(new FormData(form))
    setBusy(true); setIssue(''); setFields({})
    try {
      if (id) {
        form.dataset.requestId ||= crypto.randomUUID()
        await mutate(path + '/' + id + '/messages', { text: data.text, requestId: form.dataset.requestId })
        delete form.dataset.requestId
        setMessage('Đã gửi tin nhắn hỗ trợ.')
      } else {
        const { ticket } = await mutate(path, data)
        setMessage('Đã gửi yêu cầu ' + shortCode(ticket.id || ticket._id, 'HT'))
      }
      form.reset(); list.reload()
    } catch (e) { setFields(e.fields || {}); setIssue(errorText(e)) }
    finally { setBusy(false) }
  }
  return <section className="admin-stack">
    <form className="dashboard-card admin-stack" onSubmit={e => submit(e)}>
      <h2>Gửi phiếu hỗ trợ</h2>
      <label className="form-field">Chủ đề<select name="category">{Object.entries(categories).map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select>{fields.category && <span role="alert">{fields.category}</span>}</label>
      <label className="form-field">Tiêu đề *<input name="subject" required minLength={5} maxLength={160} />{fields.subject && <span role="alert">{fields.subject}</span>}</label>
      <label className="form-field">Nội dung *<textarea name="content" required minLength={10} maxLength={2000} rows={4} placeholder="Mô tả tối thiểu 10 ký tự. Không gửi mật khẩu hoặc mã xác thực." />{fields.content && <span role="alert">{fields.content}</span>}</label>
      <button className="button button--primary" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi yêu cầu hỗ trợ'}</button>
      {issue && <p className="uc10-error" role="alert">{issue}</p>}{message && <p role="status">{message}</p>}
    </form>
    <article className="dashboard-card admin-stack"><h2>Phiếu hỗ trợ đã gửi</h2>
      <Result resource={list} empty="Bạn chưa gửi phiếu hỗ trợ.">{({ items }) => items.map(item => <details key={item._id}>
        <summary>{shortCode(item._id, 'HT')} · {item.subject} · {statuses[item.status] || 'Đang chờ'}</summary><p>{item.content}</p>
        {item.messages?.map((m, i) => <p key={m.id || i}><strong>{m.senderRole === 'admin' ? 'Đội hỗ trợ' : 'Bạn'}</strong> · {m.text}</p>)}
        {item.status !== 'closed' && <form className="admin-stack" onSubmit={e => submit(e, item._id)}><label className="form-field">Trao đổi thêm<textarea name="text" required maxLength={2000} rows={2} onChange={e => { delete e.target.form.dataset.requestId }} /></label><button className="button button--outline" disabled={busy}>Gửi tin nhắn</button></form>}
      </details>)}</Result>
      <h3>Phiếu trước đây</h3><Result resource={legacy} empty="Không có phiếu cũ.">{({ items }) => items.map(item => <details key={item._id}><summary>{shortCode(item.code, 'HT')} · {statuses[item.status] || 'Đang chờ'}</summary><p>{item.body}</p>{item.replies?.map((r, i) => <p key={i}>{typeof r === 'string' ? r : r.text}</p>)}</details>)}</Result>
    </article>
  </section>
}

function SubmittedReports() {
  const list = useResource('/api/reports/mine')
  const [params] = useSearchParams()
  return <article className="dashboard-card admin-stack"><h2>Phản ánh tôi đã gửi</h2>
    <Result resource={list} empty="Bạn chưa gửi phản ánh.">{({ items }) => items.map(r => <details key={r.id} open={params.get('case') === r.id ? true : undefined} id={'sent-' + r.id}>
      <summary>{shortCode(r.id)} · {caseStates[r.status]} · {r.summary}</summary><p>{vnDate(r.createdAt, true)}</p>
      {r.items.map(item => <p key={item.itemId}>{item.reasonCode === 'OTHER' ? 'Khác' : item.reasonCode} · {item.description}</p>)}
      <p>{r.supplementNote || r.publicConclusion || 'Đang chờ quản trị viên xem xét.'}</p>
    </details>)}</Result>
  </article>
}

export default function SupportPage() {
  const { user, status } = useAuth()
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('all')
  const faq = useResource('/api/faq')
  const results = (faq.data?.items || []).filter(item => (role === 'all' || item.role === 'all' || item.role === role) && (item.title + ' ' + item.answer).toLowerCase().includes(query.trim().toLowerCase()))
  return <section className="account-page support-page uc10-page"><div className="container admin-stack"><h1>Trung tâm hỗ trợ</h1>
    <div className="support-columns"><section className="dashboard-card admin-stack"><h2>Câu hỏi thường gặp</h2>
      <label className="form-field">Tìm hướng dẫn<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Ví dụ: kết nối, Token" /></label>
      <label className="form-field">Dành cho<select value={role} onChange={e => setRole(e.target.value)}><option value="all">Tất cả</option><option value="parent">Phụ huynh</option><option value="tutor">Gia sư</option></select></label>
      {faq.error ? <p role="alert">{faq.error} <button onClick={faq.reload}>Thử lại</button></p> : !faq.data ? <p role="status">Đang tải hướng dẫn…</p> : !results.length ? <p>Chưa có hướng dẫn phù hợp.</p> : results.map(item => <details key={item.id}><summary>{item.title}</summary><p>{item.answer}</p></details>)}
      {faq.data?.phone && <a className="text-link" href={'tel:' + faq.data.phone}>Gọi hỗ trợ · {faq.data.phone}</a>}
    </section>
    {status === 'loading' ? <p role="status">Đang tải…</p> : user?.role === 'admin' ? <Link className="button button--primary" to="/admin/support">Quản lý hỗ trợ</Link>
      : user ? <div className="admin-stack"><SupportInbox key={user.id + user.role} /><CaseActions /><SubmittedReports /><MyCases /></div>
        : <section className="dashboard-card"><h2>Bạn cần thêm trợ giúp?</h2><p>Đăng nhập để gửi yêu cầu và theo dõi phản hồi.</p><Link className="button button--primary" to="/login?next=/support">Đăng nhập để gửi yêu cầu</Link></section>}
    </div>
  </div></section>
}
