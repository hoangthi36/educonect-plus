import { useState } from 'react'
import { Result } from '../components/Resource.jsx'
import CriteriaReviewForm from '../components/CriteriaReviewForm.jsx'
import Uc10Modal from '../components/Uc10Modal.jsx'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'
import { shortCode, errorText } from '../utils/uc10.js'

function EndForm({ record, reload }) {
  const { user, mutate } = useAuth()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = record.status === 'active'
  const parent = user.role === 'parent'
  if (!active && (!record.finalRequested || !parent)) return null
  const title = active ? parent ? 'Kết thúc học và đánh giá cuối' : 'Kết thúc dạy' : 'Gửi đánh giá cuối'
  async function submit(value) {
    setBusy(true); setError('')
    try {
      await mutate('/api/teaching/' + record._id + (active ? '/end' : '/final'), parent ? active ? { review: value } : value : { reason: value })
      setOpen(false); reload()
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  return <><button className="button button--outline" onClick={() => setOpen(true)}>{title}</button>
    {open && (parent ? <CriteriaReviewForm title={title} subtitle={record.proposal?.content || 'Lớp học'} busy={busy} error={error} onSubmit={submit} onCancel={() => setOpen(false)} />
      : <Uc10Modal title={title} onClose={() => setOpen(false)} busy={busy} footer={<button form="uc10-end-class" className="button button--primary" disabled={busy}>Xác nhận kết thúc</button>}>
        <form id="uc10-end-class" className="admin-stack" onSubmit={e => { e.preventDefault(); submit(new FormData(e.currentTarget).get('reason')) }}>
          <label className="form-field">Lý do kết thúc (riêng tư)<textarea name="reason" required maxLength={1000} rows={4} /></label>{error && <p role="alert">{error}</p>}
        </form></Uc10Modal>)}
  </>
}
export default function Classes() {
  const list = useResource('/api/teaching')
  return <article className="dashboard-card uc10-page"><h2>Lớp của tôi</h2>
    <Result resource={list} empty="Chưa xác nhận lớp nào.">{({ items }) => items.map(r => <section className="uc10-item" key={r._id}>
      <h3>{r.proposal?.content} · {r.status === 'ended' ? 'Đã nghỉ' : 'Đang dạy'}</h3>
      <p>{r.proposal?.schedule} · {shortCode(r._id, 'LH')}</p><EndForm record={r} reload={list.reload} />
    </section>)}</Result>
  </article>
}
