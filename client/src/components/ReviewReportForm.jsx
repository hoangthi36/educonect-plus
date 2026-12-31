import { useId, useState } from 'react'
import { useAuth } from '../features/auth/AuthContext.jsx'
import Uc10Modal from './Uc10Modal.jsx'
import FilePicker from './FilePicker.jsx'

export default function ReviewReportForm({ review, tutorId, appeal = false, onClose, onSubmitted }) {
  const { mutate, upload } = useAuth()
  const formId = useId()
  const [reason, setReason] = useState('')
  const [evidenceRef, setEvidenceRef] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  async function attach(event) {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    if (file.size > 3 * 1024 * 1024) { setError('Mỗi tệp tối đa 3 MB.'); return }
    setUploading(true)
    try {
      const id = await upload('/api/reports/evidence?filename=' + encodeURIComponent(file.name), file)
      setFiles(current => [...current, { id, name: file.name }])
    } catch (issue) { setError(issue.message) } finally { setUploading(false) }
  }
  async function submit(event) {
    event.preventDefault()
    if (busy || uploading) return
    if (appeal && !files.length && evidenceRef.trim().length < 5) { setError('Thêm tệp hoặc tham chiếu bằng chứng để gửi kháng nghị.'); return }
    setBusy(true); setError('')
    try {
      await mutate('/api/reviews/tutor/' + encodeURIComponent(tutorId) + '/comments/' + review.publicId + '/report', {
        kind: appeal ? 'appeal' : 'report', reason, evidenceRef, evidenceIds: files.map(file => file.id), commentVersion: review.commentVersion,
      })
      onSubmitted?.()
    } catch (issue) { setError(issue.message) } finally { setBusy(false) }
  }
  return <Uc10Modal title={appeal ? 'Kháng nghị nhận xét' : 'Báo cáo nhận xét'} busy={busy || uploading} onClose={onClose}
    footer={<button form={formId} className="button button--primary" disabled={busy || uploading}>{busy ? 'Đang gửi…' : appeal ? 'Gửi kháng nghị' : 'Gửi báo cáo'}</button>}>
    <blockquote className="review-comment">{review.comment}</blockquote>
    <form id={formId} className="admin-stack" onSubmit={submit}>
      <label className="form-field">Lý do<textarea required minLength={5} maxLength={500} rows={3} value={reason} onChange={event => setReason(event.target.value)} /></label>
      <label className="form-field">Tham chiếu bằng chứng<textarea maxLength={1000} rows={2} placeholder="Ví dụ: lịch học, ngày và nội dung tin nhắn cần đối chiếu" value={evidenceRef} onChange={event => setEvidenceRef(event.target.value)} /></label>
      <div className="form-field review-evidence-picker"><span>Bằng chứng · JPG, PNG hoặc PDF, tối đa 3 MB/tệp</span><FilePicker disabled={busy || uploading || files.length >= 3} onChange={attach} /></div>
      {uploading && <p role="status">Đang tải tệp…</p>}
      {files.map(file => <div className="review-file" key={file.id}><span>{file.name}</span><button type="button" className="text-link" disabled={busy} onClick={() => setFiles(current => current.filter(item => item.id !== file.id))}>Bỏ tệp</button></div>)}
      <p className="muted">Admin sẽ xem xét nội dung và bằng chứng. Gửi yêu cầu không tự ẩn nhận xét hoặc thay đổi điểm.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
    </form>
  </Uc10Modal>
}
