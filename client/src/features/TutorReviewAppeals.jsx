import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'
import ReviewReportForm from '../components/ReviewReportForm.jsx'
import Drawer from '../components/Drawer.jsx'
import ActionMenu from '../components/ActionMenu.jsx'
import EvidenceViewer from '../components/EvidenceViewer.jsx'
import ExpandableText from '../components/ExpandableText.jsx'
import { formatAdminDateTime } from '../utils/adminFormat.js'

export default function TutorReviewAppeals() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const list = useResource('/api/reviews/mine')
  const [report, setReport] = useState(null)
  const [selected, setSelected] = useState(null)
  const [notice, setNotice] = useState('')
  const rows = list.data?.items || []
  return <details className="my-review-list" open={params.get('reviews') === '1' || undefined}><summary>Đánh giá về tôi</summary>
    <p className="muted">Điểm do phụ huynh gửi được ghi nhận tự động. Bạn có thể kháng nghị nhận xét kèm bằng chứng.</p>
    {list.error ? <p role="alert">{list.error} <button type="button" onClick={list.reload}>Thử lại</button></p> : !list.data ? <p role="status">Đang tải đánh giá…</p> : !rows.length ? <p>Chưa có đánh giá.</p> : rows.map(row => {
      const current = row.appeal?.find(item => item.commentVersion === row.commentVersion)
      return <section className="review-moderation-card" key={row.id}><header><div><strong>{row.parentName}</strong><p className="muted">{formatAdminDateTime(row.submittedAt)}</p></div><span className="review-rating">{Number.isFinite(row.rating) ? '★ ' + row.rating.toFixed(1) + '/5' : 'Chưa có điểm'}</span>
        {row.comment && <ActionMenu label="Thao tác đánh giá" actions={[
          { label: 'Kháng nghị nhận xét', visible: !current, onClick: () => { setReport(row); setNotice('') } },
          { label: 'Xem kháng nghị', visible: Boolean(row.appeal?.length), onClick: () => setSelected(row) },
        ]} />}</header>
        {row.comment ? <ExpandableText>{row.comment}</ExpandableText> : <p className="muted">Phụ huynh không chia sẻ nhận xét công khai.</p>}
        {row.removed && <p className="muted">Đánh giá đã được Admin vô hiệu hóa.</p>}
        {current && <p className="muted">{current.status === 'resolved' ? 'Kháng nghị đã có kết quả' : 'Kháng nghị đang được xem xét'}</p>}
      </section>
    })}
    {notice && <p role="status">{notice}</p>}
    {report && <ReviewReportForm review={report} tutorId={user.id} appeal onClose={() => setReport(null)} onSubmitted={() => { setReport(null); setNotice('Đã gửi kháng nghị.'); list.reload() }} />}
    {selected && <Drawer title="Kháng nghị nhận xét" onClose={() => setSelected(null)}>{selected.appeal.map(item => <section className="review-moderation-card" key={item.id}>
      <strong>{item.status === 'resolved' ? 'Đã có kết quả' : 'Đang xem xét'}</strong><p className="muted">{formatAdminDateTime(item.createdAt)}</p><p>{item.reason}</p>{item.evidenceRef && <p>{item.evidenceRef}</p>}
      {item.evidenceIds.map((id, index) => <EvidenceViewer key={id} url={'/api/reports/evidence/' + encodeURIComponent(id)} label={'Bằng chứng ' + (index + 1)} />)}
      {item.resolution && <p><strong>Kết quả: </strong>{item.resolution.decision === 'approved' ? 'Giữ nhận xét công khai' : 'Ẩn nhận xét'} · {item.resolution.reason}</p>}
    </section>)}</Drawer>}
  </details>
}
