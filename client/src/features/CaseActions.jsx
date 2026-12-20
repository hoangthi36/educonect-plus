import { useState } from 'react'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'

export default function CaseActions() {
  const { mutate, upload } = useAuth()
  const { data, error, reload } = useResource('/api/reports/actions')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function send(event, id, refund = false) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setMessage('')
    try {
      if (refund) {
        await mutate('/api/reports/refunds/' + encodeURIComponent(id) + '/confirm', {})
        setMessage('Đã xác nhận yêu cầu bồi hoàn. Admin sẽ kiểm tra trước khi hoàn Token.')
      } else {
        const fields = new FormData(form)
        const file = fields.get('file')
        if (file.size > 3 * 1024 * 1024) throw new Error('Tệp tối đa 3 MB.')
        form.dataset.requestId ||= crypto.randomUUID()
        if (file.size && !form.dataset.fileId) {
          form.dataset.fileId = await upload('/api/reports/evidence?filename=' + encodeURIComponent(file.name), file)
        }
        await mutate('/api/reports/' + encodeURIComponent(id) + '/replies', {
          itemId: fields.get('itemId'), text: fields.get('text'), requestId: form.dataset.requestId, fileId: form.dataset.fileId,
        })
        form.reset()
        delete form.dataset.requestId
        delete form.dataset.fileId
        setMessage('Đã gửi giải trình cho Admin.')
      }
      reload()
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }
  if (error) return <p role="alert">{error} <button onClick={reload}>Thử lại</button></p>
  if (!data || (!data.refunds.length && !data.cases.length)) return null
  return <article className="dashboard-card admin-stack" style={{ overflowWrap: 'anywhere' }}>
    <h2>Giải trình và bồi hoàn</h2>
    {message && <p role="status">{message}</p>}
    {data.refunds.map(r => <form key={r.id} className="admin-stack" onSubmit={e => send(e, r.id, true)}>
      <strong>Lớp {r.teachingId.slice(-8)} · Vụ việc {r.caseId.slice(-8)}</strong>
      <details><summary>Xem mã đầy đủ</summary>Lớp {r.teachingId}<br />Vụ việc {r.caseId}</details>
      {r.confirmed ? <p>Đã xác nhận bồi hoàn</p> : <>
        <label><input type="checkbox" required /> Tôi đồng ý đề nghị hoàn 1 Token cho gia sư của lớp này.</label>
        <div><button className="button button--primary button--small" disabled={busy}>Xác nhận bồi hoàn</button></div>
      </>}
    </form>)}
    {data.cases.map(c => <details key={c.id}>
      <summary>Phản ánh {c.id.slice(-8)} · {c.open ? 'Đang xem xét' : 'Đã đóng'}</summary>
      <small>Mã vụ việc {c.id}</small>
      {(!c.open || c.items.length === 1) && c.items.map(i => <p key={i.itemId}>{i.reasonCode} · {i.label}</p>)}
      {c.replies.map(r => <p key={r.requestId}>Bạn đã gửi · {r.text}</p>)}
      {c.result && <p>Kết luận · {c.result}</p>}
      {c.open && c.items.length > 0 && <form className="admin-stack" onSubmit={e => send(e, c.id)} onChange={e => {
        delete e.currentTarget.dataset.requestId
        if (e.target.name === 'file') delete e.currentTarget.dataset.fileId
      }}>
        {c.items.length === 1 ? <input type="hidden" name="itemId" value={c.items[0].itemId} /> :
          <div className="admin-stack" role="radiogroup" aria-label="Mục cần giải trình">
            <strong>Chọn mục cần giải trình</strong>
            {c.items.map(i => <label key={i.itemId}>
              <input type="radio" required name="itemId" value={i.itemId} /> {i.reasonCode} · {i.label}
            </label>)}
          </div>}
        <label className="form-field">Nội dung giải trình<textarea name="text" rows={3} maxLength={2000} required /></label>
        <label className="form-field">Chứng cứ đối chứng (tối đa 3 MB)<input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png" /></label>
        <div><button className="button button--primary button--small" disabled={busy}>Gửi giải trình</button></div>
      </form>}
    </details>)}
  </article>
}
