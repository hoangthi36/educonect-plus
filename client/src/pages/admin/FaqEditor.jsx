import { useState } from 'react'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { useResource } from '../../features/auth/useResource.js'

export default function FaqEditor() {
  const { mutate } = useAuth()
  const { data, reload, error } = useResource('/api/faq')
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  async function submit(event) {
    event.preventDefault()
    const remove = event.nativeEvent.submitter?.name === 'remove'
    if (remove && !window.confirm('Xóa câu hỏi này khỏi Trung tâm hỗ trợ?')) return
    setBusy(true)
    try {
      await mutate('/api/admin/faq', { ...draft, remove })
      setDraft(null)
      setNotice(remove ? 'Đã xóa câu hỏi.' : 'Đã lưu câu hỏi.')
      reload()
    } catch (err) {
      setNotice(err.message)
      reload()
    } finally { setBusy(false) }
  }
  return <details className="dashboard-card">
    <summary>Quản lý câu hỏi thường gặp</summary>
    {(error || notice) && <p role="status">{error || notice}</p>}
    {data && <div className="admin-stack">
      {data.items.filter(item => !item.question).map(item => <div key={item.id} className="admin-actions-row">
        <button className="button button--outline button--small" disabled={busy}
          onClick={() => setDraft({ ...item, version: data.version })}>Sửa</button>
        <span style={{ overflowWrap: 'anywhere' }}>{item.title}</span>
      </div>)}
      <div><button className="button button--outline button--small" disabled={busy}
        onClick={() => setDraft({ role: 'all', title: '', answer: '', version: data.version })}>Thêm câu hỏi</button></div>
      {draft && <form className="admin-stack" onSubmit={submit}>
        <label className="form-field">Đối tượng<select value={draft.role} onChange={e => setDraft({ ...draft, role: e.target.value })}>
          <option value="all">Tất cả</option><option value="parent">Phụ huynh</option><option value="tutor">Gia sư</option>
        </select></label>
        <label className="form-field">Câu hỏi<input required maxLength={200} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
        <label className="form-field">Câu trả lời<textarea required maxLength={2000} rows={4} value={draft.answer} onChange={e => setDraft({ ...draft, answer: e.target.value })} /></label>
        <div className="admin-actions-row">
          <button className="button button--primary button--small" disabled={busy}>Lưu câu hỏi</button>
          {draft.id && <button name="remove" formNoValidate className="button button--danger button--small" disabled={busy}>Xóa câu hỏi</button>}
          <button type="button" className="button button--outline button--small" onClick={() => setDraft(null)}>Hủy</button>
        </div>
      </form>}
    </div>}
  </details>
}
