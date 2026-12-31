import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { useResource } from '../../features/auth/useResource.js'
import ActionMenu from '../../components/ActionMenu.jsx'
import Drawer from '../../components/Drawer.jsx'
import Uc10Modal from '../../components/Uc10Modal.jsx'
import EvidenceViewer from '../../components/EvidenceViewer.jsx'
import ExpandableText from '../../components/ExpandableText.jsx'
import { formatAdminDateTime } from '../../utils/adminFormat.js'

const states = { pending: 'Chờ duyệt', reported: 'Bị báo cáo', approved: 'Đã công khai', hidden: 'Đã ẩn' }
const labelFor = value => value === 'rejected' ? 'Cần chỉnh sửa' : states[value] || '—'

export default function AdminReviewModerationPanel() {
  const { mutate } = useAuth()
  const [params] = useSearchParams()
  const [status, setStatus] = useState(() => Object.hasOwn(states, params.get('moderationStatus')) ? params.get('moderationStatus') : 'pending')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [cursors, setCursors] = useState([''])
  useEffect(() => { const timer = setTimeout(() => setSearch(q), 250); return () => clearTimeout(timer) }, [q])
  useEffect(() => { setCursors(['']) }, [search, status])
  const resource = useResource('/api/admin/reviews?moderationStatus=' + status + '&q=' + encodeURIComponent(search) + '&cursor=' + encodeURIComponent(cursors.at(-1)))
  const [selected, setSelected] = useState(null)
  const [decision, setDecision] = useState(null)
  const [reason, setReason] = useState('')
  const [invalidity, setInvalidity] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 4000); return () => clearTimeout(timer) }, [notice])
  function prepare(row, action, scoreAction = '') { setDecision({ row, action, scoreAction }); setReason(''); setInvalidity(''); setError('') }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      await mutate('/api/admin/reviews/' + encodeURIComponent(decision.row.id) + '/moderate', {
        decision: decision.action, reason, removeFromScore: decision.scoreAction === 'remove', restoreToScore: decision.scoreAction === 'restore', invalidityReason: invalidity,
        commentVersion: decision.row.commentVersion, reportRevision: decision.row.reportRevision, moderationVersion: decision.row.moderationVersion,
      })
      setDecision(null); setSelected(null); setNotice('Đã lưu quyết định.'); resource.reload()
    } catch (issue) { setError(Object.values(issue.fields || {}).join(' ') || issue.message) } finally { setBusy(false) }
  }
  const rows = resource.data?.items || []
  const dialogTitle = decision?.scoreAction === 'remove' ? 'Vô hiệu hóa đánh giá' : decision?.scoreAction === 'restore' ? 'Khôi phục điểm đánh giá' : decision?.action === 'approved' ? 'Cho phép công khai' : 'Ẩn nhận xét'
  return <article className="dashboard-card admin-stack review-moderation">
    <h2>Quản lý nhận xét</h2>
    <div className="admin-tabs" role="tablist" aria-label="Trạng thái nhận xét">{Object.entries(states).map(([key, label]) => <button type="button" role="tab" key={key} className={'admin-tab' + (key === status ? ' is-active' : '')} aria-selected={key === status} onClick={() => setStatus(key)}>{label} <span>{resource.data?.counts?.[key] ?? '—'}</span></button>)}</div>
    <label className="form-field"><span className="sr-only">Tìm nhận xét</span><input type="search" value={q} onChange={event => setQ(event.target.value)} placeholder="Tìm nhận xét" /></label>
    {resource.error ? <p role="alert">{resource.error} <button type="button" onClick={resource.reload}>Thử lại</button></p> : !resource.data ? <p role="status">Đang tải nhận xét…</p> : !rows.length ? <div className="empty-state"><p>Không có nhận xét phù hợp.</p><button type="button" className="button button--outline" onClick={() => { setQ(''); setStatus('all') }}>Xóa bộ lọc</button></div> : <div className="review-moderation-list">{rows.map(row => <section className="review-moderation-card" key={row.id}>
      <header><div><button type="button" className="text-link review-name" onClick={() => setSelected(row)}>{row.tutorName}</button><p className="muted">Phụ huynh · {row.parentName}</p></div><span className="review-rating" aria-label={Number.isFinite(row.rating) ? row.rating.toFixed(1) + '/5 sao' : 'Chưa có điểm'}>{Number.isFinite(row.rating) ? '★ ' + row.rating.toFixed(1) + '/5' : '—'}</span><ActionMenu label={'Thao tác nhận xét về ' + row.tutorName} actions={[
        { label: 'Xem chi tiết', onClick: () => setSelected(row) },
        { label: 'Vô hiệu hóa đánh giá', visible: !row.removed, danger: true, divider: true, onClick: () => prepare(row, 'hidden', 'remove') },
        { label: 'Khôi phục điểm đánh giá', visible: row.removed, onClick: () => prepare(row, row.commentModerationStatus === 'approved' ? 'approved' : 'hidden', 'restore') },
      ]} /></header>
      <div className="review-comment"><ExpandableText lines={3}>{row.comment}</ExpandableText></div>
      <footer><div className="review-flags"><span className="muted">{labelFor(row.commentModerationStatus)} · {formatAdminDateTime(row.submittedAt)}</span>{row.moderationFlags && <span className="review-flag">{row.moderationFlags}</span>}{row.reviewReported && <span className="review-flag">Có báo cáo cần xem xét</span>}{row.removed && <span className="field-error">Đánh giá đã vô hiệu hóa</span>}</div><div className="review-actions">
        {row.commentModerationStatus !== 'hidden' && <button type="button" className="button button--outline review-hide" onClick={() => prepare(row, 'hidden')}>Ẩn</button>}
        {(row.commentModerationStatus !== 'approved' || row.reviewReported) && <button type="button" className="button button--primary" disabled={row.hasContactWarning} title={row.hasContactWarning ? 'Nhận xét cần xóa thông tin liên hệ trước khi công khai.' : undefined} onClick={() => prepare(row, 'approved')}>{row.reviewReported && row.commentModerationStatus === 'approved' ? 'Giữ nhận xét' : 'Cho phép'}</button>}
      </div></footer>
    </section>)}</div>}
    <div className="review-pagination">{cursors.length > 1 && <button type="button" className="button button--outline" onClick={() => setCursors(current => current.slice(0, -1))}>Trang trước</button>}{resource.data?.nextCursor && <button type="button" className="button button--outline" onClick={() => setCursors(current => [...current, resource.data.nextCursor])}>Trang sau</button>}</div>
    {selected && <Drawer title="Chi tiết nhận xét" onClose={() => setSelected(null)}><div className="admin-stack">
      <h3>{selected.tutorName}</h3><p className="muted">{selected.parentName} · {formatAdminDateTime(selected.submittedAt)}</p><blockquote className="review-comment">{selected.comment}</blockquote>
      {selected.moderationFlags && <p>{selected.moderationFlags}</p>}
      {selected.reports?.map(item => <section className="review-moderation-card" key={item.id}><strong>{item.kind === 'appeal' ? 'Kháng nghị của gia sư' : 'Báo cáo nhận xét'} · {item.status === 'resolved' ? 'Đã xử lý' : 'Chờ xử lý'}</strong><p className="muted">{formatAdminDateTime(item.createdAt)}</p><p>{item.reason}</p>{item.evidenceRef && <p>{item.evidenceRef}</p>}
        {item.snapshot?.comment !== selected.comment && item.snapshot?.comment && <details><summary>Nội dung lúc gửi yêu cầu</summary><p>{item.snapshot.comment}</p></details>}
        {item.evidenceIds.map((id, index) => <EvidenceViewer key={id} url={'/api/reports/evidence/' + encodeURIComponent(id)} label={'Bằng chứng ' + (index + 1)} />)}
        {item.resolution && <p>Kết quả: {labelFor(item.resolution.decision)} · {item.resolution.reason}</p>}
      </section>)}
      {!selected.reports?.length && selected.reportReasons?.map((item, index) => <p key={index}>Lý do báo cáo: {item}</p>)}
      {selected.moderationHistory?.length > 0 && <details><summary>Lịch sử xử lý</summary>{selected.moderationHistory.map((item, index) => <p key={index}>{formatAdminDateTime(item.decidedAt)} · {labelFor(item.decision)} · {item.reason}{item.invalidityReason ? ' · Đã vô hiệu hóa điểm' : ''}</p>)}</details>}
      <div className="review-actions"><button type="button" className="button button--outline" onClick={() => prepare(selected, 'hidden')}>Ẩn nhận xét</button><button type="button" className="button button--primary" disabled={selected.hasContactWarning} onClick={() => prepare(selected, 'approved')}>Cho phép công khai</button></div>
    </div></Drawer>}
    {decision && <Uc10Modal title={dialogTitle} busy={busy} onClose={() => setDecision(null)} footer={<button form="moderation-decision" className="button button--primary" disabled={busy}>{busy ? 'Đang xử lý…' : 'Xác nhận'}</button>}>
      <blockquote className="review-comment">{decision.row.comment}</blockquote><p className="muted">{decision.scoreAction ? 'Quyết định này cập nhật lại điểm tổng hợp của gia sư.' : 'Quyết định này chỉ thay đổi việc hiển thị nhận xét, giữ nguyên điểm đánh giá.'}</p>
      <form id="moderation-decision" onSubmit={submit} className="admin-stack"><label className="form-field">Lý do<textarea required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} rows={3} /></label>
        {decision.scoreAction === 'remove' && <label className="form-field">Căn cứ đã xác minh<select required value={invalidity} onChange={event => setInvalidity(event.target.value)}><option value="">Chọn căn cứ</option><option value="fraud">Đánh giá gian lận</option><option value="wrong_subject">Không đúng đối tượng</option><option value="ineligible">Không đủ điều kiện đánh giá</option></select></label>}
        {error && <p className="field-error" role="alert">{error} <button type="button" className="text-link" onClick={() => { setDecision(null); setSelected(null); resource.reload() }}>Tải lại danh sách</button></p>}
      </form>
    </Uc10Modal>}
    {notice && <p className="notice-toast" role="status">{notice}</p>}
  </article>
}
