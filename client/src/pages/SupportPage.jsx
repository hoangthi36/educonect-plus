import Icon from '../components/Icon.jsx'
import Drawer from '../components/Drawer.jsx'
import { supportSuggestions, guideForQuestion } from '../utils/supportSuggestions.js'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MyCases } from '../features/Reports.jsx'
import CaseActions from '../features/CaseActions.jsx'
import TutorReviewAppeals from '../features/TutorReviewAppeals.jsx'
import { Result } from '../components/Resource.jsx'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import { shortCode, caseStates, errorText, vnDate } from '../utils/uc10.js'
import '../styles/support.css'

const categories = { account: 'Tài khoản', verification: 'Xác minh', connection: 'Kết nối', payment: 'Token và thanh toán', review: 'Đánh giá', complaint: 'Khiếu nại', other: 'Khác' }
const statuses = { open: 'Mới gửi', in_progress: 'Đang xử lý', waiting_user: 'Chờ bổ sung', resolved: 'Đã giải quyết', closed: 'Đã đóng', done: 'Đã hoàn tất', processing: 'Đang xử lý' }
const path = '/api/me/support'

function SupportInbox({ mode = 'tickets' }) {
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
    {mode === 'new' && <form className="dashboard-card admin-stack" onSubmit={e => submit(e)}>
      <h2>Gửi phiếu hỗ trợ</h2>
      <label className="form-field">Chủ đề<select name="category">{Object.entries(categories).map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select>{fields.category && <span role="alert">{fields.category}</span>}</label>
      <label className="form-field">Tiêu đề *<input name="subject" required minLength={5} maxLength={160} />{fields.subject && <span role="alert">{fields.subject}</span>}</label>
      <label className="form-field">Nội dung *<textarea name="content" required minLength={10} maxLength={2000} rows={4} placeholder="Mô tả tối thiểu 10 ký tự. Không gửi mật khẩu hoặc mã xác thực." />{fields.content && <span role="alert">{fields.content}</span>}</label>
      <button className="button button--primary" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi yêu cầu hỗ trợ'}</button>
      {issue && <p className="uc10-error" role="alert">{issue}</p>}{message && <p role="status">{message}</p>}
    </form>}
    {mode === 'tickets' && <article className="dashboard-card admin-stack"><h2>Yêu cầu của tôi</h2>
      <Result resource={list} empty="Bạn chưa gửi phiếu hỗ trợ.">{({ items }) => items.map(item => <details key={item._id}>
        <summary>{shortCode(item._id, 'HT')} · {item.subject} · {statuses[item.status] || 'Đang chờ'}</summary><p>{item.content}</p>
        {item.messages?.map((m, i) => <p key={m.id || i}><strong>{m.senderRole === 'admin' ? 'Đội hỗ trợ' : 'Bạn'}</strong> · {m.text}</p>)}
        {item.status !== 'closed' && <form className="admin-stack" onSubmit={e => submit(e, item._id)}><label className="form-field">Trao đổi thêm<textarea name="text" required maxLength={2000} rows={2} onChange={e => { delete e.target.form.dataset.requestId }} /></label><button className="button button--outline" disabled={busy}>Gửi tin nhắn</button></form>}
      </details>)}</Result>
      <h3>Phiếu trước đây</h3><Result resource={legacy} empty="Không có phiếu cũ.">{({ items }) => items.map(item => <details key={item._id}><summary>{shortCode(item.code, 'HT')} · {statuses[item.status] || 'Đang chờ'}</summary><p>{item.body}</p>{item.replies?.map((r, i) => <p key={i}>{typeof r === 'string' ? r : r.text}</p>)}</details>)}</Result>
    </article>}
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
  const [mode, setMode] = useState('')
  const [params] = useSearchParams()
  const role = user?.role || 'all'
  const unlocked = user && !user.tutorLocked && ['parent', 'tutor'].includes(role)
  const faq = useResource('/api/faq')
  const verification = useResource(unlocked && role === 'tutor' ? '/api/verification' : null)
  const tokens = useResource(user && role === 'tutor' ? '/api/tokens' : null)
  const connections = useResource(unlocked ? '/api/connections' : null)
  const teaching = useResource(unlocked && role === 'parent' ? '/api/teaching' : null)
  const activeClass = teaching.data?.items?.find(item => item.status === 'active')
  const finalClass = teaching.data?.items?.find(item => item.status === 'ended' && item.finalRequested)
  const reviewForm = useResource(activeClass ? '/api/teaching/' + encodeURIComponent(activeClass._id) + '/review-form' : null)
  const suggestions = supportSuggestions({ user, verificationStatus: verification.data ? verification.data.current?.status || 'draft' : undefined, availableTokens: tokens.data?.wallet?.available, connections: connections.data?.items, reviewForm: reviewForm.data ? { ...reviewForm.data, connectionId: activeClass?.connectionId } : null, finalClass })
  const results = (faq.data?.items || []).filter(item => (role === 'all' || item.role === 'all' || item.role === role) && (item.title + ' ' + item.answer).toLowerCase().includes(query.trim().toLowerCase()))
  const guides = role === 'tutor' ? [{ title: 'Xác minh', to: '/tutor/dashboard#verification', icon: 'shield' }, { title: 'Token', to: '/tutor/credits', icon: 'coins' }, { title: 'Kết nối', to: '/connections', icon: 'chat' }] : [{ title: 'Tìm gia sư', to: '/tutors', icon: 'search' }, { title: 'Kết nối', to: '/connections', icon: 'chat' }, { title: 'Lớp học', to: '/connections?tab=classes', icon: 'cap' }]
  return <section className="account-page support-page"><div className="container admin-stack"><h1>Trung tâm hỗ trợ</h1>
    {suggestions.length > 0 && <section className="support-suggestions"><h2>Dành cho bạn</h2>{suggestions.map(item => <Link key={item.key} className="support-suggestion" to={item.to}><strong>{item.title}</strong><span>{item.text}</span><b>{item.label} →</b></Link>)}</section>}
    <section className="dashboard-card admin-stack"><h2>Hướng dẫn nhanh</h2><div className="support-quick-links">{guides.map(item => <Link to={item.to} key={item.title}><Icon name={item.icon} />{item.title}</Link>)}</div></section>
    <section className="dashboard-card admin-stack"><h2>Câu hỏi thường gặp</h2><label className="form-field"><span className="sr-only">Tìm hướng dẫn</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Tìm hướng dẫn" /></label>
      {faq.error ? <p role="alert">{faq.error} <button onClick={faq.reload}>Thử lại</button></p> : !faq.data ? <p role="status">Đang tải hướng dẫn…</p> : !results.length ? <div className="empty-state"><p>Không có hướng dẫn phù hợp.</p><button className="button button--outline" onClick={() => setQuery('')}>Xóa bộ lọc</button></div> : results.map(item => { const guide = guideForQuestion(item.title, role); return <details key={item.id} name="support-faq"><summary>{item.title}</summary><p>{item.answer}</p>{guide && <Link className="text-link" to={guide.to}>{guide.label} →</Link>}</details> })}
      {faq.data?.phone && <a className="text-link" href={'tel:' + faq.data.phone}>Gọi hỗ trợ · {faq.data.phone}</a>}
    </section>
    {status === 'loading' ? <p role="status">Đang tải…</p> : user?.role === 'admin' ? <Link className="button button--primary" to="/admin/support">Quản lý hỗ trợ</Link> : user ? <>
      <section className="dashboard-card support-footer"><h2>Bạn vẫn cần hỗ trợ?</h2><button className="button button--primary" onClick={() => setMode('new')}>Gửi yêu cầu hỗ trợ</button><button className="text-link" onClick={() => setMode('tickets')}>Yêu cầu hỗ trợ của tôi →</button></section>
      <details open={params.has('case') || undefined}><summary>Phản ánh và khiếu nại của tôi</summary><CaseActions /><SubmittedReports /><MyCases /></details>
      {role === 'tutor' && <TutorReviewAppeals />}
      {mode && <Drawer title={mode === 'new' ? "Gửi yêu cầu hỗ trợ" : "Yêu cầu hỗ trợ của tôi"} onClose={() => setMode('')}><SupportInbox key={user.id + user.role + mode} mode={mode} /></Drawer>}
    </> : <section className="dashboard-card support-footer"><h2>Bạn vẫn cần hỗ trợ?</h2><Link className="button button--primary" to="/login?next=/support">Đăng nhập để gửi yêu cầu</Link></section>}
  </div></section>
}
