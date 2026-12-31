import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Drawer from '../../components/Drawer.jsx'
import ActionMenu from '../../components/ActionMenu.jsx'
import Uc10Modal from '../../components/Uc10Modal.jsx'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { useResource } from '../../features/auth/useResource.js'
import { errorText, vnDate } from '../../utils/uc10.js'

export function PolicyDrawer({ onClose, initialRole = 'tutor' }) {
  const { mutate } = useAuth()
  const [role, setRole] = useState(initialRole)
  const resource = useResource('/api/admin/report-policies?subjectRole=' + role)
  const [rules, setRules] = useState([])
  const [editing, setEditing] = useState(false)
  const [history, setHistory] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reason, setReason] = useState('')
  const requestId = useRef(crypto.randomUUID())
  const active = resource.data?.activeByRole?.[role]
  useEffect(() => { setRules(structuredClone(active?.reasons || resource.data?.defaults?.[role] || [])); setEditing(false); setConfirm(false); setError('') }, [resource.data, active, role])
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 4500); return () => clearTimeout(timer) }, [notice])
  function close() { if (!busy && (!editing || window.confirm("Bạn có thay đổi chưa lưu. Đóng và bỏ thay đổi?"))) onClose() }
  function changeRole(next) { if (editing && !window.confirm("Bỏ các thay đổi chưa lưu?")) return; setRole(next); setEditing(false); setReason(''); setHistory(false) }
  function patch(index, update) { setRules(current => current.map((row, i) => i === index ? { ...row, ...update } : row)) }
  async function apply() {
    if (busy) return
    setBusy(true); setError('')
    try {
      await mutate('/api/admin/report-policies/apply', { subjectRole: role, sourcePolicyId: active?._id, editVersion: active?.editVersion, initialize: !active, reasons: rules, requestId: requestId.current, reason: reason.trim() || (!active ? "Xác nhận áp dụng chính sách mẫu" : "Cập nhật chính sách xử lý vi phạm") })
      setConfirm(false); setEditing(false); setReason(''); setNotice("Đã áp dụng chính sách."); requestId.current = crypto.randomUUID(); resource.reload()
    } catch (issue) { setError(errorText(issue)) } finally { setBusy(false) }
  }
  const changed = rules.filter(row => JSON.stringify(row) !== JSON.stringify(active?.reasons?.find(item => item.code === row.code)))
  return <Drawer title="Chính sách xử lý vi phạm" onClose={close} footer={editing || !active ? <div className="admin-actions-row"><button className="button button--outline" disabled={busy} onClick={() => { setRules(structuredClone(active?.reasons || resource.data?.defaults?.[role] || [])); setEditing(false) }}>Hủy</button><button className="button button--primary" disabled={busy || !rules.length || !!resource.error || (!!active && !changed.length)} onClick={() => setConfirm(true)}>{busy ? "Đang lưu…" : active ? "Lưu thay đổi" : "Xem và áp dụng mẫu"}</button></div> : <button className="button button--primary" onClick={() => setEditing(true)}>Chỉnh sửa chính sách</button>}>
    <div className="policy-tabs" role="tablist" aria-label="Vai trò bị phản ánh">{[['tutor', "Vi phạm của gia sư"], ['parent', "Vi phạm của phụ huynh"]].map(([value, label]) => <button type="button" role="tab" aria-selected={role === value} className={'button button--' + (role === value ? 'primary' : 'outline')} key={value} onClick={() => changeRole(value)}>{label}</button>)}</div>
    {resource.error ? <p role="alert">{resource.error} <button onClick={resource.reload}>Thử lại</button></p> : !resource.data ? <p role="status">Đang tải chính sách…</p> : <>
      {!active && <p className="connection-warning">Chưa có chính sách áp dụng. Xem mẫu bên dưới và xác nhận để bắt đầu xử lý vi phạm.</p>}
      {active && <p className="muted">Đang áp dụng từ {vnDate(active.effectiveFrom)}.</p>}
      {rules.map((row, index) => <section className="policy-rule" key={row.code}><div className="policy-rule__head"><strong>{row.label}</strong>{active && !editing && <ActionMenu actions={[{ label: "Chỉnh sửa", onClick: () => setEditing(true) }]} />}</div>
        {editing ? <div className="admin-stack"><label className="form-field">Hành vi<input value={row.label} maxLength={200} onChange={event => patch(index, { label: event.target.value })} /></label><label className="form-field">Nhóm lý do<input value={row.groupLabel} maxLength={80} onChange={event => patch(index, { groupLabel: event.target.value })} /></label>
          {!row.isOther && <div className="account-form__grid"><label className="form-field">Điểm trừ<select value={row.penaltyPoints} onChange={event => patch(index, { penaltyPoints: Number(event.target.value) })}>{[5, 10, 20].map(value => <option key={value} value={value}>{value} điểm</option>)}</select></label><label className="form-field">Thời hạn (ngày)<input type="number" min="1" max="365" value={row.durationDays} onChange={event => patch(index, { durationDays: Number(event.target.value) })} /></label></div>}
          <label className="form-field">Bằng chứng phù hợp<textarea rows={2} maxLength={500} value={row.evidenceRules} onChange={event => patch(index, { evidenceRules: event.target.value })} /></label><label><input type="checkbox" checked={row.active !== false} onChange={event => patch(index, { active: event.target.checked })} /> Đang áp dụng</label>
        </div> : <><p>{row.groupLabel} · {row.isOther ? 'Phân loại khi xử lý' : row.penaltyPoints + ' điểm · ' + row.durationDays + ' ngày'} · {!active ? 'Mẫu tham khảo' : row.active === false ? 'Ngừng áp dụng' : 'Đang áp dụng'}</p>{row.evidenceRules && <details><summary>Bằng chứng phù hợp</summary><p>{row.evidenceRules}</p></details>}</>}
      </section>)}
      {editing && <label className="form-field">Lý do thay đổi<textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={500} rows={2} /></label>}
      <button className="button button--outline" onClick={() => setHistory(!history)} aria-expanded={history}>Lịch sử thay đổi</button>
      {history && <div className="admin-stack">{resource.data.items?.map(policy => <details key={policy._id}><summary>Phiên bản {policy.version} · {policy.status === 'published' ? "Đang áp dụng" : policy.status === 'draft' ? "Bản nháp" : "Đã lưu trữ"} · {vnDate(policy.updatedAt || policy.createdAt, true)}</summary><p>{policy.updatedByName || "Quản trị viên"} · {policy.lastReason || "—"}</p>{policy.changeSummary ? policy.changeSummary.after.map(row => { const previous = policy.changeSummary.before.find(item => item.code === row.code); return <p key={row.code}>{row.label}: {previous ? previous.penaltyPoints + " điểm / " + previous.durationDays + " ngày" : "Chưa áp dụng"} · {row.penaltyPoints} điểm / {row.durationDays} ngày</p> }) : <p>{policy.reasons.map(row => row.label).join('; ')}</p>}</details>)}</div>}
    </>}
    {error && <p className="field-error" role="alert">{error}</p>}
    {notice && <p className="notice-toast" role="status">{notice}</p>}
    {confirm && <Uc10Modal title="Xác nhận áp dụng chính sách" busy={busy} onClose={() => setConfirm(false)} footer={<button className="button button--primary" disabled={busy} onClick={apply}>{busy ? "Đang áp dụng…" : "Xác nhận áp dụng"}</button>}><p>{active ? "Thay đổi có hiệu lực từ lúc áp dụng. Các quyết định đã hoàn thành giữ nguyên." : "Áp dụng chính sách mẫu cho vai trò đang chọn."}</p>{changed.map(row => <p key={row.code}>{row.label} · {row.penaltyPoints} điểm · {row.durationDays} ngày</p>)}{error && <p role="alert">{error}</p>}</Uc10Modal>}
  </Drawer>
}

export default function AdminPoliciesPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [params] = useSearchParams()
  return <PolicyDrawer initialRole={params.get('subjectRole') === 'parent' ? 'parent' : 'tutor'} onClose={() => navigate(user.permissions.includes('cases') ? '/admin/cases' : '/admin')} />
}
