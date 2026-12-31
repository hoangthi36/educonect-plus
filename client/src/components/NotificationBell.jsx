import { useEffect, useId, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import '../styles/notifications.css'
import { vnDate } from '../utils/uc10.js'

const labels = {
  request: 'Có yêu cầu trao đổi mới', accept: 'Đã đồng ý trao đổi', decline: 'Yêu cầu trao đổi bị từ chối',
  close: 'Cuộc trao đổi đã đóng', propose: 'Có đề xuất học mới', revise: 'Đề nghị sửa đề xuất học',
  confirm: 'Đã xác nhận học', paymentPaid: 'Thanh toán Token thành công', sandboxPaymentPaid: 'Thanh toán sandbox thành công',
  verified: 'Hồ sơ gia sư đã được xác minh', supplement: 'Hồ sơ cần bổ sung', rejected: 'Hồ sơ bị từ chối',
  teachingEnded: 'Lớp học đã kết thúc', finalReviewRequested: 'Mời đánh giá cuối lớp', periodicReviewRequested: 'Mời đánh giá định kỳ',
  caseOpened: 'Có vụ việc mới', caseUpdated: 'Vụ việc đã được cập nhật', caseReplyRequested: 'Yêu cầu giải trình',
  caseDecided: 'Vụ việc đã có kết luận',
  refundConfirmation: 'Cần xác nhận bồi hoàn', refundCompleted: 'Đã bồi hoàn Token', refundRejected: 'Bồi hoàn bị từ chối',
  supportReply: 'Hỗ trợ đã phản hồi', supportDone: 'Phiếu hỗ trợ đã hoàn tất',
  reviewReported: 'Có báo cáo nhận xét cần xem xét', reviewDecided: 'Nhận xét đã có kết quả xử lý',
  messageReceived: 'Bạn có tin nhắn mới',
}

function destination(item, role) {
  if (item.type === 'reviewReported' && role === 'admin') return '/admin/cases?tab=reviews&moderationStatus=reported'
  if (item.type === 'reviewDecided') return role === 'tutor' ? '/support?reviews=1' : '/connections?tab=classes&reviews=1'
  if (item.type.startsWith('case') && role === 'admin') return '/admin/cases/' + encodeURIComponent(item.reference)
  if (item.type.startsWith('case')) return '/support?case=' + encodeURIComponent(item.reference)
  if (['paymentPaid', 'sandboxPaymentPaid'].includes(item.type)) return role === 'admin'
    ? '/admin/tokens?q=' + encodeURIComponent(item.reference) : '/tutor/credits'
  if (['messageReceived', 'request', 'accept', 'decline', 'close', 'propose', 'revise', 'confirm'].includes(item.type)) return '/connections?id=' + encodeURIComponent(item.reference)
  if (['teachingEnded', 'finalReviewRequested', 'periodicReviewRequested'].includes(item.type)) return '/connections?tab=classes'
  if (['verified', 'supplement', 'rejected'].includes(item.type)) return '/tutor/dashboard'
  if (item.type.startsWith('case') || item.type.startsWith('refund') || item.type.startsWith('support')) return '/support'
  return '/' + role + '/dashboard#notifications'
}

function Bell({ user }) {
  const { mutate } = useAuth()
  const [open, setOpen] = useState(false)
  const [cursors, setCursors] = useState([])
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState('')
  const root = useRef(null)
  const trigger = useRef(null)
  const panelId = useId()
  const location = useLocation()
  const navigate = useNavigate()
  const cursor = cursors.at(-1)
  const { data, error, reload } = useResource('/api/notifications' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''))

  useEffect(() => {
    // Reconcile missed pushes without polling chat. Also serves sessions without a socket.
    const interval = window.setInterval(() => { if (!document.hidden) reload() }, 30_000)
    const restore = () => { if (!document.hidden) reload() }
    document.addEventListener('visibilitychange', restore)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', restore)
    }
  }, [reload])

  useEffect(() => { setOpen(false) }, [location.pathname, location.search, location.hash])
  useEffect(() => {
    if (!open) return
    const dismiss = event => { if (!root.current?.contains(event.target)) setOpen(false) }
    const escape = event => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  async function read(ids, item) {
    if (busy) return
    setBusy(true)
    setIssue('')
    try {
      await mutate('/api/notifications/read', { ids })
      reload()
      if (item) { setOpen(false); navigate(destination(item, user.role)) }
    } catch (err) { setIssue(err.message) }
    finally { setBusy(false) }
  }

  const count = data?.unreadCount ?? 0
  return <div className="notification-bell" ref={root}>
    <button ref={trigger} type="button" className="notification-bell__trigger" aria-label={'Thông báo' + (count ? `, ${count} chưa đọc` : '')}
      aria-expanded={open} aria-controls={panelId} onClick={() => {
        if (!open) { setCursors([]); reload() }
        setOpen(value => !value)
      }}>
      <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </svg>
      {count > 0 && <span className="notification-bell__count" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
    </button>
    <span className="notification-bell__announcement" role="status" aria-live="polite">{count > 0 ? `${count} thông báo chưa đọc` : ''}</span>
    {open && <section id={panelId} className="notification-bell__panel" aria-label="Danh sách thông báo">
      <div className="notification-bell__heading"><strong>Thông báo</strong><button type="button" onClick={() => setOpen(false)} aria-label="Đóng thông báo">×</button></div>
      <p>Mới nhất trước · {count} chưa đọc</p>
      {error ? <p role="alert">{error} <button type="button" onClick={reload}>Thử lại</button></p>
        : !data ? <p role="status">Đang tải thông báo…</p>
          : !data.items.length ? <p>Chưa có thông báo cho vai trò hiện tại.</p>
            : <>
              <button className="text-link" type="button" disabled={busy || !data.items.some(item => !item.readAt)}
                onClick={() => read(data.items.filter(item => !item.readAt).map(item => item._id))}>Đánh dấu danh sách đã đọc</button>
              <ul>{data.items.map(item => <li key={item._id} className={item.readAt ? '' : 'is-unread'}>
                <button type="button" disabled={busy} onClick={() => read([item._id], item)}>
                  <strong>{user.role === 'parent' && item.type === 'refundCompleted' ? 'Đã xử lý bồi hoàn' : labels[item.type] || 'Có cập nhật mới'}</strong>
                  {!item.readAt && <span className="notification-bell__new">Chưa đọc</span>}
                  <small>{vnDate(item.createdAt, true)}</small>
                </button>
              </li>)}</ul>
              <div className="notification-bell__pages">
                {cursors.length > 0 && <button type="button" onClick={() => setCursors(values => values.slice(0, -1))}>Trang trước</button>}
                {data.nextCursor && <button type="button" onClick={() => setCursors(values => [...values, data.nextCursor])}>Trang sau</button>}
              </div>
            </>}
      {issue && <p role="alert">{issue}</p>}
    </section>}
  </div>
}

export default function NotificationBell() {
  const { user } = useAuth()
  return user ? <Bell key={user.id + ':' + user.role} user={user} /> : null
}
