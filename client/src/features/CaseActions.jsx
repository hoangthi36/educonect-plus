import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import FilePicker from '../components/FilePicker.jsx'
import { errorText, shortCode } from '../utils/uc10.js'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'

export default function CaseActions() {
  const [params] = useSearchParams()
  const { mutate, upload } = useAuth()
  const { data, error, reload } = useResource('/api/reports/actions')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (data && params.get('case')) document.getElementById('case-' + params.get('case'))?.scrollIntoView({ block: 'start' })
  }, [data, params])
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
      setMessage(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  if (error) return <p role="alert">{error} <button onClick={reload}>Thử lại</button></p>
  if (!data) return <p role="status">Đang tải phản ánh về bạn…</p>
  return <article className="dashboard-card admin-stack" style={{ overflowWrap: 'anywhere' }}>
    <h2>Phản ánh về tôi và giải trình</h2>
    {!data.cases.length && !data.refunds.length && <p>Chưa có phản ánh hoặc yêu cầu bồi hoàn cần bạn trả lời.</p>}
    {message && <p role="status">{message}</p>}
    {data.refunds.map(r => <form key={r.id} className="admin-stack" onSubmit={e => send(e, r.id, true)}>
      <strong>Lớp {r.teachingId.slice(-8)} · Vụ việc {r.caseId.slice(-8)}</strong>
      {r.confirmed ? <p>Đã xác nhận bồi hoàn</p> : <>
        <label><input type="checkbox" required /> Tôi đồng ý đề nghị hoàn 1 Token cho gia sư của lớp này.</label>
        <div><button className="button button--primary button--small" disabled={busy}>Xác nhận bồi hoàn</button></div>
      </>}
    </form>)}
    {data.cases.map(c => <details key={c.id} open={params.get('case') === c.id ? true : undefined} id={'case-' + c.id}>
      <summary>Phản ánh {c.id.slice(-8)} · {c.open ? 'Đang xem xét' : 'Đã đóng'}</summary>
      <small>Mã vụ việc {shortCode(c.id)}</small>
      {c.items.map(i => <section key={i.itemId}><h3>{i.reasonCode === 'OTHER' ? 'Khác' : i.reasonCode} · {i.label}</h3><p>{i.description}</p></section>)}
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
        <div className="form-field">Chứng cứ đối chứng (tối đa 3 MB)<FilePicker /></div>
        <div><button className="button button--primary button--small" disabled={busy}>Gửi giải trình</button></div>
      </form>}
    </details>)}
  </article>
}
