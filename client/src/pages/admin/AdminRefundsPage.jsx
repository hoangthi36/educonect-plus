import ActionMenu from '../../components/ActionMenu.jsx'
import { formatAdminDateTime as formatVnTime } from '../../utils/adminFormat.js'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'

const STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'pending_execution', label: 'Chờ thực thi' },
  { value: 'completed', label: 'Hoàn tất' },
  { value: 'rejected', label: 'Bị bác' },
]

const STATUS_LABELS = Object.freeze({
  pending: 'Chờ duyệt',
  pending_execution: 'Chờ thực thi',
  completed: 'Hoàn tất',
  rejected: 'Bị bác',
})


function formatApiError(error, fallback) {
  if (!error) return fallback
  const fields = error.fields && typeof error.fields === 'object'
    ? Object.values(error.fields).filter(Boolean)
    : []
  if (fields.length > 0) return `${error.message || fallback} (${fields[0]})`
  return error.message || fallback
}

function AdminRefundsPage() {
  const { user, mutate } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({ caseId: '', teachingId: '', note: '' })
  const [createError, setCreateError] = useState('')

  const [decisionPanel, setDecisionPanel] = useState(null)
  const [decisionError, setDecisionError] = useState('')

  const [detail, setDetail] = useState(null)

  const rawStatus = searchParams.get('status') || 'all'
  const statusFilter = STATUS_OPTIONS.some((o) => o.value === rawStatus) ? rawStatus : 'all'
  const queryText = searchParams.get('q') || ''

  const [state, setState] = useState({
    loading: true,
    error: '',
    items: [],
    counts: { total: 0, pending: 0, pending_execution: 0, completed: 0, rejected: 0 },
  })

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((cur) => ({ ...cur, loading: true, error: '' }))
      try {
        const params = new URLSearchParams()
        if (statusFilter !== 'all') params.set('status', statusFilter)
        if (queryText.trim()) params.set('q', queryText.trim())

        const qs = params.toString()
        const payload = await apiRequest(`/api/admin/refunds${qs ? `?${qs}` : ''}`, {
          signal: controller.signal,
          headers: user ? { 'x-active-role': user.role } : {},
        })
        if (controller.signal.aborted) return

        setState({
          loading: false,
          error: '',
          items: payload.items ?? [],
          counts: payload.counts ?? { total: 0, pending: 0, pending_execution: 0, completed: 0, rejected: 0 },
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((cur) => ({
          ...cur,
          loading: false,
          error: error.message || 'Không thể tải danh sách yêu cầu bồi hoàn.',
        }))
      }
    }, 120)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [statusFilter, queryText, reloadCount, user])

  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value && value !== 'all') next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const refresh = () => setReloadCount((c) => c + 1)

  const loadDetail = useCallback(async (refundId) => {
    try {
      const payload = await apiRequest(`/api/admin/refunds/${encodeURIComponent(refundId)}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setDetail(payload)
    } catch (error) {
      setActionMessage({ kind: 'error', text: formatApiError(error, 'Không thể tải chi tiết bồi hoàn.') })
    }
  }, [user])

  const submitCreate = async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setCreateError('')
    setActionMessage(null)
    try {
      const res = await mutate('/api/admin/refunds', {
        caseId: createForm.caseId.trim(),
        ...(createForm.teachingId.trim() ? { teachingId: createForm.teachingId.trim() } : {}),
        ...(createForm.note.trim() ? { note: createForm.note.trim() } : {}),
      })
      setCreateOpen(false)
      setCreateForm({ caseId: '', teachingId: '', note: '' })
      setActionMessage({ kind: 'success', text: `Đã tạo yêu cầu bồi hoàn ${res.refund._id}.` })
      refresh()
    } catch (error) {
      setCreateError(formatApiError(error, 'Không thể tạo yêu cầu bồi hoàn.'))
    } finally {
      setBusy(false)
    }
  }

  const openApprovePanel = (refund) => {
    setDecisionError('')
    setDecisionPanel({
      mode: 'approve',
      refund,
      parentConfirmed: Boolean(refund.parentConfirmedAt),
      tutorConfirmed: Boolean(refund.tutorConfirmedAt),
      evidenceVerified: Boolean(refund.evidenceVerified),
      reason: '',
    })
  }

  const openRejectPanel = (refund) => {
    setDecisionError('')
    setDecisionPanel({
      mode: 'reject',
      refund,
      reason: '',
    })
  }

  const submitDecisionPanel = async (event) => {
    event.preventDefault()
    if (!decisionPanel || busy) return
    setBusy(true)
    setDecisionError('')
    setActionMessage(null)

    const { mode, refund } = decisionPanel
    try {
      if (mode === 'approve') {
        const res = await mutate(`/api/admin/refunds/${encodeURIComponent(refund._id)}/approve`, {
          version: refund.version,
          reason: decisionPanel.reason.trim(),
          evidenceVerified: Boolean(decisionPanel.evidenceVerified),
        })
        setActionMessage({
          kind: 'success',
          text: `Đã duyệt yêu cầu ${res.refund._id} sang Chờ thực thi UC5.`,
        })
      } else {
        const res = await mutate(`/api/admin/refunds/${encodeURIComponent(refund._id)}/reject`, {
          version: refund.version,
          reason: decisionPanel.reason.trim(),
        })
        setActionMessage({
          kind: 'success',
          text: `Đã bác yêu cầu bồi hoàn ${res.refund._id}.`,
        })
      }
      setDecisionPanel(null)
      refresh()
      if (detail?.refund?._id === refund._id) {
        await loadDetail(refund._id)
      }
    } catch (error) {
      setDecisionError(formatApiError(error, 'Thao tác không thành công.'))
    } finally {
      setBusy(false)
    }
  }

  const executeUc5 = async (refund) => {
    if (busy) return
    setBusy(true)
    setActionMessage(null)
    try {
      const res = await mutate(`/api/admin/refunds/${encodeURIComponent(refund._id)}/execute`, {
        version: refund.version,
      })
      const entryId = res.entry?._id || res.refund?.ledgerEntryId
      setActionMessage({
        kind: 'success',
        text: res.idempotent
          ? `Yêu cầu ${refund._id} đã được ghi sổ UC5 trước đó (bút toán ${entryId}).`
          : `Đã thực thi hoàn 1 Token qua UC5 thành công (bút toán ${entryId}).`,
      })
      refresh()
      if (detail?.refund?._id === refund._id) {
        await loadDetail(refund._id)
      }
    } catch (error) {
      setActionMessage({
        kind: 'error',
        text: `${formatApiError(error, 'Thực thi hoàn Token UC5 chưa thành công.')} (Giữ nguyên Chờ thực thi để thử lại cùng khóa).`,
      })
      refresh()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="admin-stack">
      <div className="admin-tabs-bar">
        <div>
          <p className="muted">
            Quyết định hoàn Token tách biệt khỏi quyết định xử phạt vụ việc và chỉ ghi sổ duy nhất một lần qua UC5 (<code>refundApprovedCase</code>).
          </p>
        </div>
        <button
          type="button"
          className="button button--primary"
          disabled={busy}
          onClick={() => {
            setCreateError('')
            setCreateOpen((v) => !v)
          }}
        >
          {createOpen ? 'Đóng biểu mẫu' : '+ Tạo yêu cầu bồi hoàn'}
        </button>
      </div>

      {actionMessage ? (
        <p className={`form-message ${actionMessage.kind === 'error' ? 'form-message--error' : 'form-message--success'}`}>
          {actionMessage.text}
        </p>
      ) : null}

      <div className="admin-stats-compact">
        <article className="dashboard-card">
          <span className="muted">Tổng yêu cầu</span>
          <strong>{state.counts.total}</strong>
        </article>
        <article className="dashboard-card">
          <span className="muted">Chờ duyệt</span>
          <strong>{state.counts.pending}</strong>
        </article>
        <article className="dashboard-card">
          <span className="muted">Chờ thực thi UC5</span>
          <strong>{state.counts.pending_execution}</strong>
        </article>
        <article className="dashboard-card">
          <span className="muted">Đã hoàn tất</span>
          <strong>{state.counts.completed}</strong>
        </article>
      </div>

      {createOpen ? (
        <article className="dashboard-card">
          <div className="dashboard-card__heading">
            <h2>Tạo yêu cầu bồi hoàn Token</h2>
            <button type="button" className="button button--ghost button--small" onClick={() => setCreateOpen(false)}>
              Đóng
            </button>
          </div>
          <form className="admin-stack" onSubmit={submitCreate}>
            <div className="account-form__grid">
              <div className="form-field">
                <label htmlFor="refund-case-id">Mã vụ việc liên kết (caseId)</label>
                <input
                  id="refund-case-id"
                  type="text"
                  required
                  value={createForm.caseId}
                  onChange={(e) => setCreateForm((c) => ({ ...c, caseId: e.target.value }))}
                  placeholder="UUID vụ việc trong moderationCases"
                />
              </div>
              <div className="form-field">
                <label htmlFor="refund-teaching-id">Mã lớp học (teachingId)</label>
                <input
                  id="refund-teaching-id"
                  type="text"
                  value={createForm.teachingId}
                  onChange={(e) => setCreateForm((c) => ({ ...c, teachingId: e.target.value }))}
                  placeholder="Bắt buộc nếu vụ việc chưa gắn teachingId"
                />
              </div>
            </div>
            <div className="form-field">
              <label htmlFor="refund-note">Ghi chú yêu cầu bồi hoàn (tùy chọn)</label>
              <input
                id="refund-note"
                type="text"
                maxLength={500}
                value={createForm.note}
                onChange={(e) => setCreateForm((c) => ({ ...c, note: e.target.value }))}
              />
            </div>
            {createError ? <p className="form-message form-message--error">{createError}</p> : null}
            <div className="account-form__actions">
              <button type="submit" className="button button--primary" disabled={busy}>
                {busy ? 'Đang tạo...' : 'Tạo yêu cầu'}
              </button>
              <button type="button" className="button button--outline" onClick={() => setCreateOpen(false)}>
                Hủy
              </button>
            </div>
          </form>
        </article>
      ) : null}

      {decisionPanel ? (
        <article className="dashboard-card">
          <div className="dashboard-card__heading">
            <h2>
              {decisionPanel.mode === 'approve'
                ? `Duyệt điều kiện UC5 cho yêu cầu ${decisionPanel.refund._id}`
                : `Bác yêu cầu bồi hoàn ${decisionPanel.refund._id}`}
            </h2>
            <button type="button" className="button button--ghost button--small" onClick={() => setDecisionPanel(null)}>
              Đóng
            </button>
          </div>
          <form className="admin-stack" onSubmit={submitDecisionPanel}>
            {decisionPanel.mode === 'approve' ? (
              <div className="admin-impact-box">
                <strong>Điều kiện duyệt bồi hoàn</strong>
                {(!decisionPanel.parentConfirmed || !decisionPanel.tutorConfirmed) &&
                  <p>Chờ hai bên xác nhận tại mục Kết nối. Tải lại danh sách để xem trạng thái mới.</p>}
                <div className="admin-actions-row">
                  <label className="admin-checkbox-inline">
                    <input
                      type="checkbox"
                      checked={decisionPanel.parentConfirmed}
                      disabled
                    />
                    <span>Phụ huynh đã xác nhận</span>
                  </label>
                  <label className="admin-checkbox-inline">
                    <input
                      type="checkbox"
                      checked={decisionPanel.tutorConfirmed}
                      disabled
                    />
                    <span>Gia sư đã xác nhận</span>
                  </label>
                  <label className="admin-checkbox-inline">
                    <input
                      type="checkbox"
                      checked={decisionPanel.evidenceVerified}
                      onChange={(e) => setDecisionPanel((c) => ({ ...c, evidenceVerified: e.target.checked }))}
                    />
                    <span>Bằng chứng đã đối chiếu đạt</span>
                  </label>
                </div>
              </div>
            ) : null}

            <div className="form-field">
              <label htmlFor="refund-decision-reason">Lý do duyệt / bác (bắt buộc)</label>
              <textarea
                id="refund-decision-reason"
                rows={3}
                required
                maxLength={500}
                value={decisionPanel.reason}
                onChange={(e) => setDecisionPanel((c) => ({ ...c, reason: e.target.value }))}
              />
            </div>

            {decisionError ? <p className="form-message form-message--error">{decisionError}</p> : null}

            <div className="account-form__actions">
              <button
                type="submit"
                className={`button ${decisionPanel.mode === 'reject' ? 'button--danger' : 'button--primary'}`}
                disabled={busy || (decisionPanel.mode === 'approve' && (!decisionPanel.parentConfirmed || !decisionPanel.tutorConfirmed || !decisionPanel.evidenceVerified))}
              >
                {busy ? 'Đang lưu...' : decisionPanel.mode === 'approve' ? 'Xác nhận duyệt' : 'Xác nhận bác yêu cầu'}
              </button>
              <button type="button" className="button button--outline" onClick={() => setDecisionPanel(null)}>
                Hủy
              </button>
            </div>
          </form>
        </article>
      ) : null}

      {detail ? (
        <article className="dashboard-card">
          <div className="dashboard-card__heading">
            <div>
              <h2>Chi tiết bồi hoàn {detail.refund._id}</h2>
              <p className="muted">
                Kết nối: {detail.refund.connectionId} · Vụ việc: {detail.refund.caseId} · Lớp: {detail.refund.teachingId}
              </p>
            </div>
            <button type="button" className="button button--ghost button--small" onClick={() => setDetail(null)}>
              Đóng
            </button>
          </div>
          <div className="admin-impact-box">
            <p>
              <strong>Trạng thái:</strong> {STATUS_LABELS[detail.refund.status] || detail.refund.status} ·
              <strong> Mã bút toán UC5:</strong> {detail.refund.ledgerEntryId || 'Chưa phát sinh'} ·
              <strong> Số lần thực thi:</strong> {detail.refund.attempts ?? 0}
            </p>
            <p>
              <strong>Đối soát:</strong> PH: {detail.refund.parentConfirmedAt ? 'Đạt' : 'Chưa'} ·
              GS: {detail.refund.tutorConfirmedAt ? 'Đạt' : 'Chưa'} ·
              Bằng chứng: {detail.refund.evidenceVerified ? 'Đạt' : 'Chưa'}
            </p>
            {detail.refund.lastReason ? <p><strong>Lý do quyết định:</strong> {detail.refund.lastReason}</p> : null}
            {detail.refund.lastError ? (
              <p className="form-message form-message--error">Lỗi thực thi gần nhất: {detail.refund.lastError}</p>
            ) : null}
            {detail.ledgerEntry ? (
              <p>
                <strong>Bút toán đã ghi sổ:</strong> {detail.ledgerEntry._id} · Loại: {detail.ledgerEntry.type} ·
                Gia sư: {detail.ledgerEntry.tutorId} · Lúc {formatVnTime(detail.ledgerEntry.createdAt)}
              </p>
            ) : null}
          </div>
        </article>
      ) : null}

      <article className="dashboard-card">
        <div className="dashboard-card__heading">
          <h2>Hàng chờ bồi hoàn ({state.items.length})</h2>
        </div>

        <div className="admin-filters">
          <div className="form-field">
            <label htmlFor="refund-filter-status">Trạng thái</label>
            <select
              id="refund-filter-status"
              value={statusFilter}
              onChange={(e) => updateParams({ status: e.target.value })}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="refund-filter-search">Tìm theo mã vụ, kết nối hoặc bút toán</label>
            <input
              id="refund-filter-search"
              type="search"
              value={queryText}
              onChange={(e) => updateParams({ q: e.target.value })}
              placeholder="caseId, connectionId, refund:..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="refund-filter-reset">Thao tác</label>
            <button
              id="refund-filter-reset"
              type="button"
              className="button button--outline"
              onClick={() => updateParams({ status: 'all', q: '' })}
            >
              Xóa bộ lọc
            </button>
          </div>
        </div>

        {state.error ? <p className="form-message form-message--error">{state.error}</p> : null}

        {state.loading ? (
          <p className="muted">Đang tải danh sách bồi hoàn...</p>
        ) : state.items.length === 0 ? (
          <div className="empty-state">
            Chưa có yêu cầu bồi hoàn nào phù hợp. Nhấn &ldquo;+ Tạo yêu cầu bồi hoàn&rdquo; để khởi tạo.
          </div>
        ) : (
          <div className="offers-table-wrap">
            <table className="offers-table mobile-cards">
              <thead>
                <tr>
                  <th>Kết nối &amp; Vụ việc</th>
                  <th>Xác nhận 2 bên &amp; Chứng cứ</th>
                  <th>Bút toán UC5</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {state.items.map((refund) => (
                  <tr key={refund._id} data-openable="true" tabIndex={0} aria-label="Xem chi tiết" onClick={event => { if (!event.target.closest('button, a, input, select, textarea, summary')) (() => loadDetail(refund._id))(event) }} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); (() => loadDetail(refund._id))(event) } }}>
                    <td data-label="Kết nối &amp; Vụ việc">
                      <strong>{refund.connectionId}</strong>
                      <div><small className="muted">Vụ: {refund.caseId.slice(0, 8)}... · Lớp: {refund.teachingId}</small></div>
                      <div><small className="muted">{formatVnTime(refund.createdAt)}</small></div>
                    </td>
                    <td data-label="Xác nhận 2 bên &amp; Chứng cứ">
                      <small>
                        PH: {refund.parentConfirmedAt ? 'Đạt' : 'Chưa'} ·
                        GS: {refund.tutorConfirmedAt ? 'Đạt' : 'Chưa'} ·
                        Chứng cứ: {refund.evidenceVerified ? 'Đạt' : 'Chưa'}
                      </small>
                      {refund.lastError ? <div><small className="muted">Lỗi: {refund.lastError}</small></div> : null}
                    </td>
                    <td data-label="Bút toán UC5">
                      <strong>{refund.ledgerEntryId || '—'}</strong>
                      {refund.attempts > 0 ? <div><small className="muted">Lần thử: {refund.attempts}</small></div> : null}
                    </td>
                    <td data-label="Trạng thái">
                      <span className={`admin-badge admin-badge--${refund.status}`}>
                        {STATUS_LABELS[refund.status] || refund.status}
                      </span>
                    </td>
                    <td data-label="Thao tác"><ActionMenu label="Thao tác">
                      <div className="admin-actions-row">
                        <button
                          type="button"
                          className="button button--outline button--small"
                          onClick={() => loadDetail(refund._id)}
                        >
                          Chi tiết
                        </button>
                        {refund.status === 'pending' || refund.status === 'pending_execution' ? (
                          <>
                            <button
                              type="button"
                              className="button button--outline button--small"
                              disabled={busy}
                              onClick={() => openApprovePanel(refund)}
                            >
                              Duyệt
                            </button>
                            <button
                              type="button"
                              className="button button--danger button--small"
                              disabled={busy}
                              onClick={() => openRejectPanel(refund)}
                            >
                              Bác
                            </button>
                          </>
                        ) : null}
                        {refund.status === 'pending_execution' ? (
                          <button
                            type="button"
                            className="button button--primary button--small"
                            disabled={busy}
                            onClick={() => executeUc5(refund)}
                          >
                            {refund.attempts > 0 ? 'Thử lại UC5' : 'Thực thi UC5'}
                          </button>
                        ) : null}
                      </div>
                    </ActionMenu></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </section>
  )
}

export default AdminRefundsPage
