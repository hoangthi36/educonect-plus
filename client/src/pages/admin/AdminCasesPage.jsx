import { PolicyDrawer } from './AdminPoliciesPage.jsx'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { useResource } from '../../features/auth/useResource.js'
import { Result } from '../../components/Resource.jsx'
import Uc10Modal from '../../components/Uc10Modal.jsx'
import EvidenceViewer from '../../components/EvidenceViewer.jsx'
import { caseStates, errorText, shortCode, verdictLabels, vnDate } from '../../utils/uc10.js'
import AdminReviewModerationPanel from './AdminReviewModerationPanel.jsx'

const oldVerdict = { confirmed: 'uphold', dismissed: 'reject', insufficient: 'insufficient', duplicate: 'duplicate' }

function AccountPicker({ label, role, value, onChange, optional = false }) {
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [state, setState] = useState({ items: [] })
  useEffect(() => {
    if (q.trim().length < 2 || value) return
    const control = new AbortController()
    const timer = setTimeout(() => {
      setState({ loading: true, items: [] })
      apiRequest('/api/admin/report-accounts?' + new URLSearchParams({ q, role }), {
        headers: { 'x-active-role': user.role }, signal: control.signal,
      }).then(data => { if (!control.signal.aborted) setState(data) }).catch(e => {
        if (!control.signal.aborted) setState({ error: errorText(e), items: [] })
      })
    }, 250)
    return () => { clearTimeout(timer); control.abort() }
  }, [q, role, user.role, value])
  return <div className="form-field"><label>{label}{optional ? ' (tùy chọn)' : ' *'}
    <input type="search" value={value ? value.displayName || value.name : q} placeholder="Nhập ít nhất 2 ký tự trong tên" onChange={e => { setQ(e.target.value); onChange(null) }} /></label>
    {value ? <p>Đã chọn: {value.displayName || value.name} · {shortCode(value.id, 'TK')} <button type="button" onClick={() => { onChange(null); setQ('') }}>Chọn lại</button></p>
      : <>{state.loading && <p role="status">Đang tìm tài khoản…</p>}{state.error && <p role="alert">{state.error}</p>}
        {q.length >= 2 && !state.loading && !state.error && !state.items.length && <p>Không tìm thấy tài khoản phù hợp.</p>}
        <ul className="uc10-account-results">{state.items.map(item => <li key={item.id}><button type="button" onClick={() => onChange(item)}>{item.displayName || item.name} · {shortCode(item.id, 'TK')}</button></li>)}</ul></>}
  </div>
}

function CreateCase({ role, reasons, onClose, onCreated }) {
  const { mutate } = useAuth()
  const [subject, setSubject] = useState(null)
  const [reporter, setReporter] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    if (!subject) { setError('Vui lòng tìm và chọn tài khoản bị phản ánh.'); return }
    const data = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true); setError('')
    try {
      const result = await mutate('/api/admin/cases', { subjectRole: role, subjectAccountId: subject.id,
        ...(reporter ? { reporterId: reporter.id } : {}), summary: data.summary,
        items: [{ reasonCode: data.reasonCode, description: data.description, evidenceRef: data.evidenceRef }] })
      onCreated(result.case._id)
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  return <Uc10Modal title="Ghi nhận vụ việc mới" onClose={onClose} busy={busy} footer={<button form="uc10-create" className="button button--primary" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo vụ việc'}</button>}>
    <form id="uc10-create" className="admin-stack" onSubmit={submit}>
      <AccountPicker label="Tài khoản bị phản ánh" role={role} value={subject} onChange={setSubject} />
      <AccountPicker label="Người phản ánh" optional role={role === 'tutor' ? 'parent' : 'tutor'} value={reporter} onChange={setReporter} />
      <label className="form-field">Tóm tắt<input name="summary" maxLength={500} /></label>
      <label className="form-field">Lý do *<select name="reasonCode" required><option value="">Chọn lý do</option>{reasons.map(r => <option key={r.code} value={r.code}>{r.code === 'OTHER' ? 'Khác' : r.code + ' · ' + r.label}</option>)}</select></label>
      <label className="form-field">Mô tả cáo buộc *<textarea name="description" required rows={3} maxLength={1000} /></label>
      <label className="form-field">Tham chiếu bằng chứng *<textarea name="evidenceRef" required rows={2} maxLength={300} /></label>
      {error && <p role="alert" className="uc10-error">{error}</p>}
    </form>
  </Uc10Modal>
}

function CasesList() {
  const [params, setParams] = useSearchParams()
  const role = params.get('subjectRole') === 'parent' ? 'parent' : 'tutor'
  const tab = params.get('tab')
  const status = params.get('status') || 'all'
  const [creating, setCreating] = useState(false)
  const [policiesOpen, setPoliciesOpen] = useState(false)
  const { user } = useAuth()
  const navigate = useNavigate()
  const query = new URLSearchParams(params); query.set('view', 'console'); query.set('subjectRole', role)
  const list = useResource('/api/admin/cases?' + query)
  const legacyQuery = new URLSearchParams({ view: 'operations', subjectRole: role })
  if (params.get('q')) legacyQuery.set('q', params.get('q'))
  if (status !== 'all') legacyQuery.set('status', ({ in_review: 'processing', pending_supplement: 'supplement', resolved: 'done' })[status] || status)
  const legacy = useResource('/api/admin/cases?' + legacyQuery)
  const patch = data => { const next = new URLSearchParams(params); for (const [key, value] of Object.entries(data)) value ? next.set(key, value) : next.delete(key); setParams(next, { replace: true }) }
  const rows = [...(list.data?.items || []), ...(legacy.data?.items || [])].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
  return <section className="uc10-page admin-stack">
    <div className="uc10-heading"><h1>Tố cáo và khiếu nại</h1><div className="admin-actions-row">{user.permissions.includes('policies') && <button className="button button--outline" onClick={() => setPoliciesOpen(true)}>⚙ Chính sách</button>}{tab !== 'reviews' && <button className="button button--primary" onClick={() => setCreating(true)}>Tạo vụ việc</button>}</div></div>
    <div className="uc10-tabs" role="tablist" aria-label="Đối tượng phản ánh">{[['tutor', 'Phản ánh gia sư'], ['parent', 'Phản ánh phụ huynh'], ['reviews', 'Nhận xét công khai']].map(([key, title]) => <button role="tab" aria-selected={key === (tab === 'reviews' ? 'reviews' : role)} key={key} className="button button--outline" onClick={() => patch({ tab: key === 'reviews' ? key : '', subjectRole: key === 'reviews' ? role : key })}>{title}</button>)}</div>
    {tab === 'reviews' ? <AdminReviewModerationPanel /> : <>
      <div className="uc10-filters"><label className="form-field">Tìm mã vụ hoặc tên<input type="search" value={params.get('q') || ''} onChange={e => patch({ q: e.target.value })} /></label>
        <label className="form-field">Trạng thái<select value={status} onChange={e => patch({ status: e.target.value })}><option value="all">Tất cả</option>{['open', 'in_review', 'pending_supplement', 'resolved'].map(key => <option value={key} key={key}>{caseStates[key]}</option>)}</select></label>
        <label className="form-field">Mã lý do<input value={params.get('reasonCode') || ''} onChange={e => patch({ reasonCode: e.target.value })} placeholder={role === 'tutor' ? 'Ví dụ T02' : 'Ví dụ P03'} /></label>
      </div>
      {list.error || legacy.error ? <p role="alert">{list.error || legacy.error} <button onClick={() => { list.reload(); legacy.reload() }}>Thử lại</button></p>
        : !list.data || !legacy.data ? <p role="status">Đang tải vụ việc…</p> : !rows.length ? <p className="empty-state">Chưa có vụ việc phù hợp với bộ lọc.</p>
          : <div className="uc10-case-list">{rows.map(row => <Link className="dashboard-card uc10-case-link" key={row._id} to={'/admin/cases/' + encodeURIComponent(row._id)}>
            <strong>{shortCode(row._id)} · {row.subjectName || (role === 'tutor' ? 'Gia sư' : 'Phụ huynh')}</strong><span>{caseStates[row.status] || 'Đang cập nhật'}</span>
            <p>{row.summary || row.description || row.items?.[0]?.description}</p><span>{row.primaryReasonCode || row.reasonCode} · {vnDate(row.createdAt, true)}</span><b>Xem chi tiết →</b>
          </Link>)}</div>}
    </>}
    {policiesOpen && <PolicyDrawer initialRole={role} onClose={() => setPoliciesOpen(false)} />}
    {creating && <CreateCase role={role} reasons={list.data?.reasonCatalog?.[role]?.reasons || []} onClose={() => setCreating(false)} onCreated={id => navigate('/admin/cases/' + id)} />}
  </section>
}

function Impact({ value, current = 0 }) {
  if (!value) return <p role="status">Đang tính xem trước…</p>
  if (value.before) return <><p className="uc10-penalty">{current} → {value.changes?.reduce((m, c) => Math.max(m, c.points), 0) || 0} điểm</p>{'D' in value.after ? <p>Điểm phạt D: {value.before.D} → {value.after.D}<br />K: {value.before.K} → {value.after.K}<br />Số vụ: {value.before.count} → {value.after.count}/4</p> : <p>Tuân thủ C: {value.before.C} → {value.after.C}</p>}{value.changes?.map(c => <p key={c.id}>Hết hạn: {vnDate(c.expiresAt)}</p>)}</>
  return <><p className="uc10-penalty">{current} → {value.effectivePenalty} điểm</p><p>Hiệu lực: {value.effectiveDurationDays} ngày</p>{value.subjectRole === 'tutor' ? <p>Điểm phạt D: {value.beforeD} → {value.afterD}<br />K trong 90 ngày: {value.beforeK} → {value.afterK}<br />Số vụ xác nhận: {value.beforeIncidentCount} → {value.afterIncidentCount}/4<br />{value.willLockTutor ? 'Chạm ngưỡng khóa vai trò gia sư' : 'Dưới ngưỡng khóa vai trò gia sư'}</p> : <p>Tuân thủ C: {value.beforeC} → {value.afterC}</p>}</>
}

function CaseDetail({ payload, reload }) {
  const { user, mutate } = useAuth()
  const doc = payload.case, legacy = payload.legacy
  const items = doc.items || [doc]
  const assignee = legacy ? doc.assignee : doc.assigneeId
  const mine = assignee === user.id
  const resolved = ['resolved', 'done', 'reversed'].includes(doc.status)
  const related = useResource('/api/admin/cases?' + new URLSearchParams({ view: legacy ? 'operations' : 'console',
    ...(legacy ? { subjectAccountId: doc.subjectAccountId } : { accountId: doc.subjectAccountId }), subjectRole: doc.subjectRole }))
  const targets = (related.data?.items || []).filter(item => item._id !== doc._id && !item.mergedIntoCaseId)
  const [targetId, setTargetId] = useState('')
  const [drafts, setDrafts] = useState(() => items.map(item => ({ itemId: item.itemId, verdict: item.verdict && item.verdict !== 'pending' ? item.verdict : 'confirmed', reclassifiedCode: '', stopped: !!item.stopped,
    link: item.incidentId && item.incidentId !== doc._id ? item.incidentId : 'own' })))
  const [preview, setPreview] = useState(null)
  const [previewKey, setPreviewKey] = useState('')
  const [issue, setIssue] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ reason: '', publicConclusion: '', internalNote: '' })
  const [confirm, setConfirm] = useState(false)
  const [action, setAction] = useState('')
  const key = JSON.stringify(drafts)
  useEffect(() => {
    if (!mine || resolved) return
    const control = new AbortController()
    const timer = setTimeout(async () => {
      setPreviewKey(''); setIssue('')
      try {
        const body = legacy ? { version: doc.version, action: 'individual', verdicts: drafts.map(d => oldVerdict[d.verdict]),
          codes: items.map((item, i) => drafts[i].reclassifiedCode || item.reasonCode), stopped: drafts.map(d => d.stopped), links: drafts.map(d => d.link) }
          : { version: doc.version, itemVerdicts: drafts }
        // Read-only POST uses the authenticated mutation helper for CSRF.
        const result = await mutate('/api/admin/cases/' + doc._id + '/preview', body)
        if (!control.signal.aborted) { setPreview(legacy ? result : result.impactPreview); setPreviewKey(key) }
      } catch (e) { if (!control.signal.aborted) { setIssue(errorText(e)); setPreview(null) } }
    }, 200)
    return () => { control.abort(); clearTimeout(timer) }
  }, [key, doc._id, doc.version, mine, resolved, legacy, mutate])
  async function command(name, extra = {}) {
    if (busy) return
    setBusy(true); setIssue('')
    try {
      const endpoint = legacy ? 'manage' : name
      const result = await mutate('/api/admin/cases/' + doc._id + '/' + endpoint, { version: doc.version,
        ...(legacy ? { action: name === 'assign' ? 'claim' : name === 'decide' ? 'individual' : name } : {}), ...extra })
      setConfirm(false); setAction(''); reload()
      return result
    } catch (e) { setIssue(errorText(e)); setConfirm(false) } finally { setBusy(false) }
  }
  const changeItem = (idx, value) => { setPreviewKey(''); setDrafts(cur => cur.map((d, i) => i === idx ? { ...d, ...value } : d)) }
  const canIssue = mine && !resolved && preview && previewKey === key && preview.canIssue !== false
  const impact = resolved ? payload.impactPreview || doc.impact : previewKey === key ? preview : null
  return <section className="uc10-page admin-stack">
    <Link className="text-link" to="/admin/cases">← Quay lại danh sách</Link>
    <div className="uc10-heading"><div><h1>Vụ việc {shortCode(doc._id)}</h1><p>{doc.subjectName || (doc.subjectRole === 'tutor' ? 'Gia sư' : 'Phụ huynh')} · {caseStates[doc.status]} · {vnDate(doc.createdAt, true)}</p></div>
      {!assignee && !resolved && <button className="button button--primary" disabled={busy} onClick={() => command('assign', { reason: 'Nhận xử lý vụ việc' })}>Nhận xử lý</button>}
    </div>
    {!mine && !resolved && <p className="uc10-notice">{assignee ? 'Một quản trị viên khác đang xử lý vụ này.' : 'Nhận xử lý để xem xét và kết luận từng cáo buộc.'}</p>}
    <div className="uc10-detail-grid"><div className="admin-stack">
      <article className="dashboard-card admin-stack"><h2>Cáo buộc và bằng chứng</h2><p>{doc.summary || doc.description}</p>
        {items.map((item, idx) => <section key={item.itemId || idx} className="uc10-item"><h3>{item.reasonCode === 'OTHER' ? 'Khác' : item.reasonCode} · {item.label || 'Cáo buộc ' + (idx + 1)}</h3>
          <p>{item.description}</p><p>Thời điểm: {vnDate(item.occurredAt || doc.occurredAt, true)}</p><p>{item.evidenceRules}</p>
          {item.evidenceRef && <p>Tham chiếu: {item.evidenceRef}</p>}
          {legacy ? mine && <EvidenceViewer url={'/api/admin/cases/' + doc._id + '/evidence?item=' + idx} />
            : <>{(item.evidenceIds || []).map(id => <EvidenceViewer key={id} url={'/api/reports/evidence/' + id} label={payload.evidenceFiles?.find(f => f.id === id)?.filename || 'Tệp chứng cứ'} />)}
              {(item.messageIds || []).map(id => { const m = payload.messageEvidence?.find(m => m._id === id); return <blockquote key={id}>{m?.text || 'Tin nhắn không còn khả dụng'}<small>{vnDate(m?.sentAt, true)}</small></blockquote> })}</>}
          {mine && !resolved ? <div className="admin-stack"><label className="form-field">Kết luận mục {idx + 1}<select value={drafts[idx].verdict} onChange={e => changeItem(idx, { verdict: e.target.value, stopped: false })}>{Object.entries(verdictLabels).filter(([key]) => ['confirmed', 'dismissed', 'insufficient', 'duplicate'].includes(key)).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
            {(item.isOther || item.reasonCode === 'OTHER') && <label className="form-field">Phân loại lại mục Khác<select value={drafts[idx].reclassifiedCode} onChange={e => changeItem(idx, { reclassifiedCode: e.target.value })}><option value="">Giữ mục Khác · 0 điểm</option>{payload.reasonCatalog?.reasons.filter(r => !r.isOther).map(r => <option key={r.code} value={r.code}>{r.code} · {r.label}</option>)}</select></label>}
            {legacy && <label className="form-field">Sự việc liên quan<select value={drafts[idx].link} onChange={e => changeItem(idx, { link: e.target.value })}><option value="own">Cùng sự việc của đơn này</option><option value="separate">Hành vi độc lập · tách sự việc</option>{targets.filter(t => t.status === 'done').map(t => <option key={t._id} value={t._id}>{shortCode(t._id)} · Gộp vào vụ đã kết luận</option>)}</select></label>}
            {item.reasonCode === 'T02' && drafts[idx].verdict === 'confirmed' && <label><input type="checkbox" checked={drafts[idx].stopped} onChange={e => changeItem(idx, { stopped: e.target.checked })} /> Có hành vi dừng dạy trái thỏa thuận (tính vào K)</label>}
          </div> : <p>{verdictLabels[item.verdict] || (resolved ? verdictLabels[doc.decision] || 'Đã kết luận' : 'Chờ người xử lý kết luận')}</p>}
        </section>)}
        {!legacy && payload.evidenceFiles?.filter(f => !(items.flatMap(i => i.evidenceIds || [])).includes(f.id)).map(f => <EvidenceViewer key={f.id} url={'/api/reports/evidence/' + f.id} label={f.filename || 'Chứng cứ bổ sung'} />)}
      </article>
      <article className="dashboard-card admin-stack"><h2>Giải trình</h2>
        {!doc.replies?.length && !payload.responses?.length && !doc.parentResponse && !doc.tutorResponse ? <p>Chưa có giải trình.</p> : <>
          {(doc.replies || []).map(reply => <section key={reply.requestId}><p>{reply.text}</p><small>{vnDate(reply.createdAt, true)}</small>{reply.fileId && <EvidenceViewer url={'/api/reports/evidence/' + reply.fileId} label="Chứng cứ đối chứng" />}</section>)}
          {payload.responses?.map(reply => <section key={reply._id}><p>{reply.role === 'tutor' ? 'Gia sư' : 'Phụ huynh'} · {reply.description}</p>{reply.evidenceId && mine && <EvidenceViewer url={'/api/admin/cases/' + doc._id + '/evidence?response=' + reply._id} />}</section>)}
          <p>{doc.parentResponse} {doc.tutorResponse}</p></>}
      </article>
      <article className="dashboard-card"><h2>Lịch sử xử lý</h2>{!payload.decisions?.length ? <p>Chưa có quyết định.</p> : payload.decisions.map((d, i) => <section key={d._id || i}><strong>{vnDate(d.createdAt, true)} · {verdictLabels[d.decision] || ({ claim: 'Nhận xử lý', reverse: 'Đảo quyết định', individual: 'Kết luận từng mục' })[d.action] || 'Cập nhật vụ việc'}</strong><p>{d.publicConclusion || d.reason}</p>{d.internalNote && <p>Ghi chú nội bộ: {d.internalNote}</p>}</section>)}</article>
    </div><aside className="uc10-decision dashboard-card admin-stack"><h2>Mức phạt cũ → mới</h2><Impact value={impact} current={doc.penaltyPoints ?? doc.points ?? 0} />
      {!resolved && preview?.blockingReason && <p role="alert" className="uc10-error">{preview.blockingReason}</p>}
      {issue && <p role="alert" className="uc10-error">{issue}</p>}
      <p className="muted">Mức phạt không làm thay đổi sao công khai. Bồi hoàn được xét riêng.</p>
      {resolved ? <><h3>Kết luận gửi người dùng</h3><p>{doc.publicConclusion || doc.decision || 'Chưa có'}</p><h3>Ghi chú nội bộ</h3><p>{doc.internalNote || 'Chưa có'}</p>{mine && <button className="button button--outline" onClick={() => setAction('reverse')}>Đảo quyết định</button>}</>
      : <form className="admin-stack" onSubmit={e => { e.preventDefault(); if (canIssue) setConfirm(true) }}>
          <label className="form-field">Kết luận gửi người dùng *<textarea required maxLength={1000} rows={4} value={form.publicConclusion} disabled={!mine || busy} onChange={e => setForm({ ...form, publicConclusion: e.target.value })} /></label>
          <label className="form-field">Ghi chú nội bộ<textarea maxLength={1000} rows={3} value={form.internalNote} disabled={!mine || busy} onChange={e => setForm({ ...form, internalNote: e.target.value })} /></label>
          <label className="form-field">Căn cứ quyết định *<textarea required maxLength={500} rows={2} value={form.reason} disabled={!mine || busy} onChange={e => setForm({ ...form, reason: e.target.value })} /></label>
          <button className="button button--primary" disabled={!canIssue || busy}>Ban hành quyết định</button>
          {mine && <button type="button" className="button button--outline" onClick={() => setAction('supplement')}>Yêu cầu bổ sung</button>}
          {mine && !legacy && <button type="button" className="button button--outline" onClick={() => setAction('merge')}>Gộp vụ trùng</button>}
        </form>}
    </aside></div>
    {confirm && <Uc10Modal title="Xác nhận ban hành quyết định" busy={busy} onClose={() => setConfirm(false)} footer={<button className="button button--primary" disabled={busy || !canIssue} onClick={() => command('decide', legacy ? { ...form, reason: form.publicConclusion + '\n' + form.reason, note: form.internalNote,
      verdicts: drafts.map(d => oldVerdict[d.verdict]), codes: items.map((i, n) => drafts[n].reclassifiedCode || i.reasonCode), stopped: drafts.map(d => d.stopped), links: drafts.map(d => d.link) } : { ...form, itemVerdicts: drafts })}>{busy ? 'Đang ban hành…' : 'Xác nhận ban hành'}</button>}>
      <p>Vụ {shortCode(doc._id)} · Phiên bản xử lý {doc.version}</p><Impact value={preview} current={doc.penaltyPoints ?? doc.points ?? 0} /><h3>Kết luận</h3><p>{form.publicConclusion}</p><p>Sau xác nhận, hệ thống lưu quyết định và thông báo cho các bên.</p>
    </Uc10Modal>}
    {action && <Uc10Modal title={action === 'reverse' ? 'Đảo quyết định' : action === 'merge' ? 'Gộp vụ trùng' : 'Yêu cầu bổ sung chứng cứ'} onClose={() => setAction('')} busy={busy} footer={<button className="button button--primary" form="uc10-case-action" disabled={busy || action === 'merge' && !targetId}>Xác nhận</button>}>
      <form id="uc10-case-action" className="admin-stack" onSubmit={e => { e.preventDefault(); const reason = new FormData(e.currentTarget).get('reason'); command(action, { reason, publicConclusion: reason, ...(action === 'merge' ? { targetCaseId: targetId } : {}) }) }}>
        {action === 'merge' && <label className="form-field">Vụ việc gốc<select value={targetId} onChange={e => setTargetId(e.target.value)} required><option value="">Chọn vụ cùng tài khoản và vai trò</option>{targets.map(item => <option key={item._id} value={item._id}>{shortCode(item._id)} · {item.summary || 'Phản ánh'} · {caseStates[item.status]}</option>)}</select>{!related.data ? <span>Đang tải vụ liên quan…</span> : !targets.length && <span>Không có vụ phù hợp để gộp.</span>}</label>}
        <label className="form-field">Lý do *<textarea name="reason" required minLength={5} maxLength={500} rows={4} /></label></form>
    </Uc10Modal>}
  </section>
}

export default function AdminCasesPage() {
  const { id } = useParams()
  const resource = useResource(id ? '/api/admin/cases/' + encodeURIComponent(id) : null)
  return id ? <Result resource={resource}>{payload => <CaseDetail key={payload.case._id + ':' + payload.case.version} payload={payload} reload={resource.reload} />}</Result> : <CasesList />
}
