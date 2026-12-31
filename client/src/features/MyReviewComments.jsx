import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'
import { Result } from '../components/Resource.jsx'
import ActionMenu from '../components/ActionMenu.jsx'
import Drawer from '../components/Drawer.jsx'

const labels = { approved: 'Đã công khai', private: 'Riêng tư', pending: 'Chờ kiểm duyệt', rejected: 'Cần chỉnh sửa', hidden: 'Đã ẩn' }
export default function MyReviewComments() {
  const { user, mutate } = useAuth()
  const [params] = useSearchParams()
  const list = useResource(user?.role === 'parent' ? '/api/reviews/mine' : null)
  const [editor, setEditor] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (user?.role !== 'parent') return null
  async function submit(event) {
    event.preventDefault(); if (busy) return
    setBusy(true); setError('')
    try {
      await mutate('/api/reviews/' + encodeURIComponent(editor.id) + '/comment', { comment: editor.comment, shareComment: editor.shareComment, commentVersion: editor.commentVersion || 0 }, 'PATCH')
      setEditor(null); list.reload()
    } catch (issue) { setError(issue.message) } finally { setBusy(false) }
  }
  return <details open={params.get('reviews') === '1' || undefined}><summary>Nhận xét của tôi</summary><Result resource={list} empty="Bạn chưa gửi đánh giá.">{({ items }) => items.map(row => <section className="policy-rule" key={row.id}><div className="policy-rule__head"><strong>{row.tutorName}</strong><ActionMenu actions={[{ label: 'Sửa nhận xét', onClick: () => { setEditor({ ...row }); setError('') } }]} /></div><p>{row.comment || 'Chỉ đánh giá theo tiêu chí'} · {labels[row.commentModerationStatus] || '—'}</p>{row.commentModerationReason && <p>{row.commentModerationReason}</p>}</section>)}</Result>
    {editor && <Drawer title="Sửa nhận xét" onClose={() => { if (!busy) setEditor(null) }}><form className="admin-stack" onSubmit={submit}><label className="form-field">Nhận xét<textarea rows={5} maxLength={1000} value={editor.comment} onChange={event => setEditor({ ...editor, comment: event.target.value })} /></label><label><input type="checkbox" checked={editor.shareComment} disabled={!editor.comment.trim()} onChange={event => setEditor({ ...editor, shareComment: event.target.checked })} /> Chia sẻ nhận xét công khai</label><p className="muted">Chỉnh sửa nhận xét giữ nguyên điểm đánh giá.</p>{error && <p role="alert">{error}</p>}<button className="button button--primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu nhận xét'}</button></form></Drawer>}
  </details>
}

