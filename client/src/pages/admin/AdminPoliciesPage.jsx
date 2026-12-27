import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { useResource } from '../../features/auth/useResource.js'
import { Result } from '../../components/Resource.jsx'
import Uc10Modal from '../../components/Uc10Modal.jsx'
import { errorText, parseVnDate, vnDate } from '../../utils/uc10.js'

const labels = { draft: 'Bản nháp', published: 'Đã công bố', retired: 'Đã ngừng áp dụng' }
export default function AdminPoliciesPage() {
  const { mutate } = useAuth()
  const [params, setParams] = useSearchParams()
  const role = params.get('subjectRole') === 'parent' ? 'parent' : 'tutor'
  const list = useResource('/api/admin/report-policies?' + new URLSearchParams({ subjectRole: role }))
  const [editor, setEditor] = useState(null)
  const [selected, setSelected] = useState(0)
  const [confirm, setConfirm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState('')
  const [notice, setNotice] = useState('')
  const [date, setDate] = useState('')
  const [reason, setReason] = useState('')
  function open(policy) {
    setEditor(structuredClone(policy)); setSelected(0); setIssue(''); setReason('')
    setDate(policy.effectiveFrom ? vnDate(policy.effectiveFrom) : '')
  }
  async function create(source) {
    setBusy(true); setIssue('')
    try {
      const { policy } = await mutate('/api/admin/report-policies', { subjectRole: role,
        ...(source ? { sourcePolicyId: source._id } : { useDefaultTemplate: true }), reason: 'Tạo bản nháp cấu hình tố cáo' })
      open(policy); list.reload(); setNotice('Đã tạo bản nháp. Chính sách chỉ có hiệu lực sau khi công bố.')
    } catch (e) { setIssue(errorText(e)) } finally { setBusy(false) }
  }
  function patchReason(update) {
    setEditor(cur => ({ ...cur, reasons: cur.reasons.map((r, i) => i === selected ? { ...r, ...update } : r) }))
  }
  async function save(e) {
    e.preventDefault()
    if (date && !parseVnDate(date, false)) { setIssue('Nhập ngày hiệu lực theo dd/mm/yyyy.'); return }
    setBusy(true); setIssue('')
    try {
      const { policy } = await mutate('/api/admin/report-policies/' + editor._id, { editVersion: editor.editVersion,
        title: editor.title, summary: editor.summary || '', effectiveFrom: date ? date.split('/').reverse().join('-') : null,
        reasons: editor.reasons, reason: reason || 'Cập nhật bản nháp cấu hình tố cáo' }, 'PATCH')
      open(policy); setNotice('Đã lưu bản nháp.'); list.reload()
    } catch (e) { setIssue(errorText(e)) } finally { setBusy(false) }
  }
  async function lifecycle(e) {
    e.preventDefault(); setBusy(true); setIssue('')
    try {
      const { policy } = await mutate('/api/admin/report-policies/' + confirm.policy._id + '/' + confirm.action,
        { editVersion: confirm.policy.editVersion, reason: new FormData(e.currentTarget).get('reason') })
      setConfirm(null); open(policy); list.reload(); setNotice('Đã cập nhật trạng thái chính sách.')
    } catch (e) { setIssue(errorText(e)) } finally { setBusy(false) }
  }
  const row = editor?.reasons[selected]
  const editable = editor?.status === 'draft'
  return <section className="uc10-page admin-stack"><div className="uc10-heading"><h1>Cấu hình phản ánh</h1>
    <button className="button button--primary" disabled={busy} onClick={() => create()}>Tạo nháp từ mẫu UC10.7</button></div>
    <div className="uc10-tabs" role="tablist" aria-label="Vai trò bị phản ánh">{[['tutor', 'Gia sư'], ['parent', 'Phụ huynh']].map(([key, label]) => <button role="tab" key={key} className="button button--outline" aria-selected={role === key} onClick={() => { setParams({ subjectRole: key }); setEditor(null); setIssue('') }}>{label}</button>)}</div>
    {notice && <p role="status">{notice}</p>}{issue && <p className="uc10-error" role="alert">{issue}</p>}
    <Result resource={list} empty="Chưa có phiên bản cấu hình. Tạo bản nháp từ mẫu để bắt đầu.">{({ items, activeByRole }) => <>
      <p>{activeByRole?.[role] ? 'Bản đã công bố: phiên bản ' + activeByRole[role].version + ' · Hiệu lực từ ' + vnDate(activeByRole[role].effectiveFrom) : 'Chưa có chính sách đã công bố cho vai trò này. Chưa thể ban hành quyết định.'}</p>
      <table className="uc10-policy-summary"><thead><tr><th>Bản</th><th>Tiêu đề</th><th>Trạng thái</th></tr></thead><tbody>{items.map(policy => <tr key={policy._id} onClick={() => open(policy)}>
        <td><button type="button" className="text-link" onClick={() => open(policy)}>v{policy.version}</button></td><td>{policy.title}<br /><small>{policy.reasons.length} lý do · {vnDate(policy.effectiveFrom)}</small></td><td>{labels[policy.status]}</td>
      </tr>)}</tbody></table>
    </>}</Result>
    {editor && <article className="dashboard-card admin-stack"><div className="uc10-heading"><h2>Phiên bản {editor.version} · {labels[editor.status]}</h2><button className="button button--outline" onClick={() => setEditor(null)}>Đóng khung sửa</button></div>
      <form onSubmit={save} className="admin-stack">
        <label className="form-field">Tiêu đề phiên bản<input value={editor.title} disabled={!editable || busy} onChange={e => setEditor({ ...editor, title: e.target.value })} required maxLength={160} /></label>
        <label className="form-field">Ngày hiệu lực dự kiến<input placeholder="dd/mm/yyyy" value={date} disabled={!editable || busy} onChange={e => setDate(e.target.value)} /></label>
        <label className="form-field">Mô tả phiên bản<textarea rows={2} maxLength={500} value={editor.summary || ''} disabled={!editable || busy} onChange={e => setEditor({ ...editor, summary: e.target.value })} /></label>
        <table className="uc10-policy-summary"><thead><tr><th>Mã</th><th>Hành vi</th><th>Mức phạt</th></tr></thead><tbody>{editor.reasons.map((r, i) => <tr key={i} aria-selected={selected === i} onClick={() => setSelected(i)}>
          <td><button type="button" className="text-link" onClick={() => setSelected(i)}>{r.isOther ? 'Khác' : r.code}</button></td><td>{r.label || 'Chưa nhập nội dung'}<br /><small>{r.groupLabel} · {r.active ? 'Đang bật' : 'Đang tắt'}</small></td><td>{r.penaltyPoints} điểm<br />{r.durationDays} ngày</td>
        </tr>)}</tbody></table>
        {row && <section className="uc10-policy-editor"><h3>{editable ? 'Chỉnh sửa lý do ' : 'Chi tiết lý do '}{row.isOther ? 'Khác' : row.code}</h3>
          <div className="account-form__grid"><label className="form-field">Mã lý do<input value={row.code} maxLength={24} disabled={!editable || row.isOther || busy} onChange={e => patchReason({ code: e.target.value.toUpperCase() })} /></label>
            <label className="form-field">Tên nhóm<input value={row.groupLabel} maxLength={80} disabled={!editable || busy} onChange={e => patchReason({ groupLabel: e.target.value })} /></label>
            <label className="form-field">Mã nhóm<input value={row.groupCode} maxLength={40} disabled={!editable || busy} onChange={e => patchReason({ groupCode: e.target.value })} /></label></div>
          <label className="form-field">Nội dung hành vi<textarea value={row.label} rows={3} maxLength={200} disabled={!editable || busy} onChange={e => patchReason({ label: e.target.value })} /></label>
          <label className="form-field">Bằng chứng phù hợp<textarea value={row.evidenceRules} rows={3} maxLength={500} disabled={!editable || busy} onChange={e => patchReason({ evidenceRules: e.target.value })} /></label>
          {row.isOther ? <p>Chưa có mức phạt cho mục Khác. Cần phân loại theo chính sách.</p> : <div className="account-form__grid">
            <label className="form-field">Mức trừ điểm<select value={row.penaltyPoints} disabled={!editable || busy} onChange={e => patchReason({ penaltyPoints: Number(e.target.value) })}>{[5, 10, 20].map(n => <option key={n} value={n}>{n} điểm</option>)}</select></label>
            <label className="form-field">Số ngày hiệu lực<input type="number" value={row.durationDays} min={1} max={365} disabled={!editable || busy} onChange={e => patchReason({ durationDays: Number(e.target.value) })} /></label>
          </div>}
          <label><input type="checkbox" checked={row.active !== false} disabled={!editable || busy} onChange={e => patchReason({ active: e.target.checked })} /> Bật lý do</label>
          {row.code === 'T02' && <label><input type="checkbox" checked={row.countsTowardK} disabled={!editable || busy} onChange={e => patchReason({ countsTowardK: e.target.checked })} /> Tính K khi có căn cứ dừng dạy trái thỏa thuận</label>}
          {editable && !row.isOther && <button type="button" className="button button--danger" onClick={() => { setEditor({ ...editor, reasons: editor.reasons.filter((_, i) => i !== selected) }); setSelected(0) }}>Xóa lý do</button>}
        </section>}
        {editable && <><div className="uc10-heading"><button type="button" className="button button--outline" onClick={() => {
          const used = new Set(editor.reasons.map(r => r.code)); let n = 1; const prefix = role === 'tutor' ? 'T' : 'P'; while (used.has(prefix + String(n).padStart(2, '0'))) n++
          setSelected(editor.reasons.length); setEditor({ ...editor, reasons: [...editor.reasons, { code: prefix + String(n).padStart(2, '0'), groupCode: 'custom', groupLabel: 'Bổ sung', label: '', evidenceRules: '', penaltyPoints: 10, durationDays: 60, active: true, isOther: false, countsTowardK: false }] })
        }}>Thêm lý do</button><button type="button" className="button button--outline" onClick={() => { setEditor({ ...editor, reasons: structuredClone(list.data.defaults[role]) }); setSelected(0) }}>Nạp lại mẫu UC10.7</button></div>
          <label className="form-field">Lý do chỉnh sửa<textarea rows={2} value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></label>
          <button className="button button--primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu bản nháp'}</button></>}
      </form>
      <div className="uc10-heading">{editable ? <button type="button" className="button button--primary" disabled={busy} onClick={() => setConfirm({ policy: editor, action: 'publish' })}>Công bố bản đã lưu</button>
        : <button type="button" className="button button--outline" disabled={busy} onClick={() => create(editor)}>Tạo nháp từ phiên bản này</button>}
        {editor.status !== 'retired' && <button type="button" className="button button--danger" disabled={busy} onClick={() => setConfirm({ policy: editor, action: 'retire' })}>Ngừng áp dụng</button>}
      </div>
    </article>}
    {confirm && <Uc10Modal title={confirm.action === 'publish' ? 'Xác nhận công bố chính sách' : 'Xác nhận ngừng áp dụng'} busy={busy} onClose={() => setConfirm(null)} footer={<button form="uc10-policy-confirm" className="button button--primary" disabled={busy}>Xác nhận</button>}>
      <p>Phiên bản {confirm.policy.version}. Thao tác áp dụng cho dữ liệu đã lưu. Bản đã công bố giữ nguyên lịch sử, cần tạo bản nháp mới để sửa.</p>
      <form id="uc10-policy-confirm" className="admin-stack" onSubmit={lifecycle}><label className="form-field">Lý do *<textarea name="reason" required maxLength={500} rows={3} /></label>{issue && <p role="alert">{issue}</p>}</form>
    </Uc10Modal>}
  </section>
}
