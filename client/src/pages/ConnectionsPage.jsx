import ActionMenu from '../components/ActionMenu.jsx'
import { Link, useSearchParams } from 'react-router-dom'
import { useCallback, useEffect, useRef, useState } from 'react'
import ReportModal from '../components/ReportModal.jsx'
import TeachingPanel from '../features/TeachingPanel.jsx'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import Messages from '../features/ChatMessages.jsx'
import { LiveStatus } from '../features/Live.jsx'

const base = '/api/connections'
const labels = { pending: 'Chờ đồng ý', chat: 'Đang trao đổi', declined: 'Đã từ chối', closed: 'Đã đóng', confirmed: 'Đã xác nhận học' }
const statusOf = record => record.endedAt ? 'Đã dạy' : labels[record.status] || 'Chat bị khóa'
const counterpart = role => role === 'parent' ? 'Gia sư' : 'Phụ huynh'
const feeLabel = fee => Number.isFinite(fee) ? fee.toLocaleString('vi-VN') + ' đ/buổi' : 'Chưa có học phí'

function Modal({ title, busy, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className="connection-dialog" aria-labelledby="connection-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <div className="connection-dialog__heading"><h2 id="connection-dialog-title">{title}</h2>
      <button type="button" disabled={busy} onClick={onClose} aria-label="Đóng hộp thoại">×</button></div>
    {children}
  </dialog>
}

function Proposal({ proposal, record, user, busy, confirm, revise }) {
  return <article className={'connection-proposal' + (proposal.author === user.id ? ' connection-proposal--mine' : '')}>
    <strong>Đề xuất học · {proposal.author === user.id ? 'Bạn' : counterpart(user.role)}</strong>
    <p>{proposal.content}</p><p>Lịch học: {proposal.schedule}</p><p>Học phí: {feeLabel(proposal.fee)}</p>
    {record.status === 'chat' && proposal.author !== user.id && <div className="connection-actions">
      <button className="button button--primary button--small" disabled={busy} onClick={confirm}>Xác nhận học</button>
      <button className="button button--outline button--small" disabled={busy} onClick={revise}>Cần sửa</button>
    </div>}
    {record.status === 'chat' && proposal.author === user.id && <small>Đang chờ đối phương xác nhận.</small>}
    {record.status === 'confirmed' && <small>Đã xác nhận học</small>}
    {['closed', 'declined'].includes(record.status) && <small>Hết hiệu lực</small>}
  </article>
}

function Room({ record, back, run, busy, message, onLatest }) {
  const { user, mutate, upload } = useAuth()
  const path = base + '/' + record._id
  const proposal = record.proposal
  const [modal, setModal] = useState('')
  const [complaining, setComplaining] = useState(false)
  const [selected, setSelected] = useState([])
  const [reportNotice, setReportNotice] = useState('')
  const confirmed = record.status === 'confirmed'
  const canChat = ['chat', 'confirmed', 'closed'].includes(record.status)
  const action = (action, fields = {}) => run(() => mutate(path + '/actions',
    { action, version: record.version, proposalId: proposal?.id, ...fields }))
  async function submitAction(name, fields) {
    if (await action(name, fields)) setModal('')
  }
  return <div className="pair-chat__room">
    <header className="pair-chat__header">
      <button className="connection-back" onClick={back} aria-label="Quay lại danh sách">←</button>
      <span className="connection-avatar" aria-hidden="true">{user.role === 'parent' ? 'GS' : 'PH'}</span>
      <div className="connection-peer"><h2>{counterpart(user.role)}</h2><span className="connection-status">{statusOf(record)}</span>
        {user.role === 'tutor' && !confirmed && <small>{record.status === 'chat' ? 'Đang giữ 1 Token' : record.status === 'closed' ? 'Đã trả Token' : 'Chưa giữ Token'}</small>}
      </div>
      <div className="connection-header-actions">
        {confirmed && <Link className="button button--outline button--small" aria-label={record.endedAt ? 'Xem lịch sử lớp học' : 'Xem lớp học'} to={'/connections?tab=classes&connection=' + record._id}><span className="connection-class-label">{record.endedAt ? 'Xem lịch sử lớp học' : 'Xem lớp học'}</span><span className="connection-class-short">Lớp học</span></Link>}
        {record.status === 'chat' && <button className="button button--primary button--small" disabled={busy} onClick={() => setModal('propose')}>Tạo đề xuất học</button>}
        <ActionMenu label="Tùy chọn hội thoại" actions={[
          { label: "Báo cáo", onClick: () => setComplaining(true) },
          { label: "Đóng kết nối", visible: record.status === 'chat', danger: true, divider: true, disabled: busy, onClick: () => setModal('close') },
        ]} />
      </div>
    </header>
    {reportNotice && <p className="connection-notice" role="status">{reportNotice}</p>}
    {message && !modal && <p className="connection-notice" role="alert">{message}</p>}
    {complaining && <div className="connection-complaint">
      <span>Chọn tin làm chứng cứ ({selected.length}/10).</span>
      <button type="button" onClick={() => setModal('report')}>Tiếp tục báo cáo</button>
      <button type="button" onClick={() => { setComplaining(false); setSelected([]) }}>Hủy</button>
    </div>}
    {record.status === 'chat' && proposal && <aside className="connection-pinned" aria-label="Đề xuất đang chờ xác nhận"><Proposal proposal={proposal} record={record} user={user} busy={busy} confirm={() => setModal('confirm')} revise={() => action('revise')} /></aside>}
    {record.status === 'chat' && <p className="connection-warning">Không chia sẻ địa chỉ/hẹn gặp trước khi xác nhận học; lớp chưa xác nhận không được hỗ trợ tranh chấp.</p>}
    {canChat ? <Messages record={record} path={path} onLatest={onLatest} complaintMode={complaining} selectedIds={selected.map(item => item._id)}
      onSelect={item => setSelected(values => values.some(value => value._id === item._id)
        ? values.filter(value => value._id !== item._id) : values.length < 10 ? [...values, item] : values)}
      uploadFile={file => run(() => upload(path + '/files', file))} busy={busy}>
      {confirmed && <div className="connection-system-event" role="status">{record.endedAt ? 'Lớp học đã kết thúc.' : 'Hai bên đã xác nhận học.'}{user.role === 'tutor' && <span> Đã dùng 1 Token.</span>}</div>}
    </Messages> : <div className="connection-empty" role="status">
      {record.status === 'pending' ? <>
        <h3>Chờ đồng ý trao đổi</h3>
        <p>{record.senderId === user.id ? 'Đã gửi yêu cầu. Chat sẽ mở khi đối phương đồng ý.' : 'Bạn có một lời mời trao đổi. Hãy phản hồi để mở chat.'}</p>
        {record.senderId !== user.id && <div className="connection-actions">
          <button className="button button--primary" disabled={busy} onClick={() => action('accept')}>Đồng ý trao đổi</button>
          <button className="button button--outline" disabled={busy} onClick={() => action('decline')}>Từ chối</button>
        </div>}
      </> : <><h3>{statusOf(record)}</h3><p>Chat bị khóa: {record.status === 'declined' ? 'lời mời đã bị từ chối.' : 'kết nối không còn cho phép trao đổi.'}</p></>}
    </div>}
    {modal && modal !== 'report' && <Modal title={modal === 'propose' ? 'Tạo đề xuất học' : modal === 'confirm' ? 'Xác nhận học' : 'Đóng kết nối'} busy={busy} onClose={() => setModal('')}>
      {message && <p role="alert" className="form-message form-message--error">{message}</p>}
      {modal === 'propose' ? <form className="connection-proposal-form" onSubmit={event => {
        event.preventDefault()
        const fields = Object.fromEntries(new FormData(event.currentTarget))
        submitAction('propose', { ...fields, fee: Number(fields.fee) })
      }}>
        <label className="form-field">Nội dung học<textarea name="content" required maxLength={1000} disabled={busy} /></label>
        <label className="form-field">Lịch học<input name="schedule" required maxLength={1000} disabled={busy} /></label>
        <label className="form-field">Học phí (đ/buổi)<input name="fee" type="number" min="1" step="1" required disabled={busy} /></label>
        <p className="connection-warning">Chỉ ghi phường/quận; chưa chia sẻ địa chỉ chi tiết hoặc hẹn gặp.</p>
        <button className="button button--primary" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi đề xuất học'}</button>
      </form> : modal === 'confirm' ? <>
        {proposal && record.status === 'chat' && proposal.author !== user.id ? <>
          <p>{proposal.content}</p><p>Lịch học: {proposal.schedule}</p><p>Học phí: {feeLabel(proposal.fee)}</p>
          {user.role === 'tutor' && <p>Xác nhận sẽ dùng 1 Token đang giữ.</p>}
          <button className="button button--primary" disabled={busy} onClick={() => submitAction('confirm')}>{busy ? 'Đang gửi…' : 'Xác nhận học'}</button>
        </> : <p role="status">Đề xuất đã thay đổi hoặc hết hiệu lực. Hãy quay lại chat để xem bản mới.</p>}
      </> : <>
        <p>Bạn muốn đóng cuộc trao đổi này? Sau khi đóng, hai bên không thể gửi thêm tin nhắn.</p>
        {user.role === 'tutor' && <p>1 Token đang giữ sẽ được trả lại.</p>}
        <button className="button button--primary" disabled={busy || record.status !== 'chat'} onClick={() => submitAction('close')}>{busy ? 'Đang xử lý…' : 'Xác nhận đóng'}</button>
      </>}
      <button className="button button--outline" disabled={busy} onClick={() => setModal('')}>Quay lại chat</button>
    </Modal>}
    {modal === 'report' && <ReportModal contextType="connection" contextId={record._id} targetName={counterpart(user.role)} selectedMessages={selected}
      onClose={() => setModal('')} onSubmitted={() => {
        setModal(''); setComplaining(false); setSelected([]); setReportNotice('Đã gửi phản ánh để quản trị viên xem xét.')
      }} />}
  </div>
}

export default function ConnectionsPage() {
  const { user } = useAuth()
  const { data, error, reload } = useResource(base)
  const [params, setParams] = useSearchParams()
  const id = params.get('id')
  const classes = params.get('tab') === 'classes'
  const select = id => setParams(id ? { id } : {})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [previews, setPreviews] = useState({})
  const onLatest = useCallback(item => setPreviews(values => values[item.connectionId]?.sequence >= item.sequence
    ? values : { ...values, [item.connectionId]: item }), [])
  const lock = useRef(false)
  const page = useRef(null)
  const record = data?.items.find(item => item._id === id)
  useEffect(() => {
    const header = document.querySelector('.site-header')
    if (!header) return
    const measure = () => page.current?.style.setProperty('--connection-header-height', header.getBoundingClientRect().height + 'px')
    const observer = new ResizeObserver(measure)
    observer.observe(header)
    measure()
    return () => observer.disconnect()
  }, [])
  async function run(fn) {
    if (lock.current) return false
    lock.current = true; setBusy(true); setMessage('')
    try { await fn(); return true }
    catch (err) {
      const text = Object.values(err.fields ?? {}).join(' ') || err.message
      setMessage(user.role === 'parent' ? text.replace(/Token/gi, 'lượt kết nối') : text)
      return false
    }
    finally { lock.current = false; setBusy(false); reload() }
  }
  return <section ref={page} className="connection-page" aria-label="Kết nối và lớp học">
    <div className="connection-toolbar">
      <nav aria-label="Kết nối và lớp học">
        <button aria-current={!classes ? 'page' : undefined} onClick={() => select('')}>Tin nhắn</button>
        <button aria-current={classes ? 'page' : undefined} onClick={() => setParams({ tab: 'classes' })}>Lớp học</button>
      </nav>
      <LiveStatus />
    </div>
    {classes ? <div className="connection-classes"><TeachingPanel connectionView /></div> : <div className={'pair-chat' + (record ? ' has-room' : '')}>
      <aside className="pair-chat__contacts" aria-label="Danh sách hội thoại">
        <div className="connection-list-heading"><h1>Hội thoại</h1><Link className="text-link" to={user.role === 'parent' ? '/tutors' : '/posts'}>{user.role === 'parent' ? 'Tìm gia sư' : 'Tìm lớp'}</Link></div>
        {error && <p role="alert">{error} <button onClick={reload}>Thử lại</button></p>}
        {!data && !error && <p role="status">Đang tải hội thoại…</p>}
        {data?.items.length === 0 && <p>Chưa có hội thoại. Gửi yêu cầu từ trang {user.role === 'parent' ? 'tìm gia sư' : 'nhu cầu học'} để bắt đầu.</p>}
        {data?.items.map(item => <button key={item._id} className="pair-chat__contact" aria-pressed={record?._id === item._id} onClick={() => { select(item._id); setMessage('') }}>
          <span className="connection-avatar" aria-hidden="true">{user.role === 'parent' ? 'GS' : 'PH'}</span>
          <div className="connection-contact-text"><strong>{counterpart(user.role)}</strong>
            {item.proposal?.content && <small className="connection-ellipsis">{item.proposal.content}</small>}
            <small className="connection-ellipsis">{previews[item._id] ? (previews[item._id].mime ? 'Tệp đính kèm' : previews[item._id].text) : item.messageCount ? 'Mở hội thoại để xem tin nhắn' : 'Chưa có tin nhắn'}</small>
            <span className="connection-status">{statusOf(item)}</span>
          </div>
        </button>)}
      </aside>
      {record ? <Room key={record._id} record={record} run={run} busy={busy} message={message} onLatest={onLatest} back={() => select('')} />
        : <div className="connection-empty connection-welcome"><h2>{id ? 'Hội thoại chưa khả dụng' : 'Trao đổi về việc học'}</h2>
          <p>{id ? 'Chọn một hội thoại trong danh sách hoặc thử tải lại.' : 'Chọn một hội thoại để xem tin nhắn và thống nhất đề xuất học.'}</p></div>}
    </div>}
  </section>
}
