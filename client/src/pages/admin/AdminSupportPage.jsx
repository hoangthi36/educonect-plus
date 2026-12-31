import { formatAdminReference } from '../../utils/adminFormat.js'
import Drawer from '../../components/Drawer.jsx'
import ActionMenu from '../../components/ActionMenu.jsx'
import { formatAdminDateTime as formatVnDateTime } from '../../utils/adminFormat.js'
import { io } from 'socket.io-client'
import FaqEditor from './FaqEditor.jsx'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'

const STATUS_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'open', label: 'Mới' },
  { key: 'in_progress', label: 'Đang xử lý' },
  { key: 'waiting_user', label: 'Chờ phản hồi' },
  { key: 'resolved', label: 'Đã giải quyết' },
  { key: 'closed', label: 'Hoàn thành' },
]

const STATUS_LABELS = Object.freeze({
  open: 'Mới',
  in_progress: 'Đang xử lý',
  waiting_user: 'Chờ phản hồi',
  resolved: 'Đã giải quyết',
  closed: 'Hoàn thành',
})

const CATEGORY_LABELS = Object.freeze({
  account: 'Tài khoản',
  verification: 'Xác minh',
  connection: 'Kết nối',
  payment: 'Thanh toán / Token',
  review: 'Đánh giá',
  complaint: 'Khiếu nại',
  other: 'Khác',
})

const ROLE_LABELS = Object.freeze({
  parent: 'Phụ huynh',
  tutor: 'Gia sư',
})


function formatApiError(error, fallback) {
  if (!error) return fallback
  const details = error.fields && typeof error.fields === 'object'
    ? Object.values(error.fields).filter((val) => typeof val === 'string' && val.trim())
    : []
  if (details.length > 0) return `${error.message || fallback} (${details[0]})`
  return error.message || fallback
}

function AdminSupportPage() {
  const { user, mutate } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    requesterId: '',
    requesterRole: 'parent',
    category: 'account',
    referenceId: '',
    subject: '',
    content: '',
  })
  const [createError, setCreateError] = useState('')

  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState({ loading: false, error: '', ticket: null, reasonCatalog: null })
  const [replyForm, setReplyForm] = useState({ text: '', nextStatus: 'in_progress' })
  const [replyError, setReplyError] = useState('')

  const [escalateOpen, setEscalateOpen] = useState(false)
  const [escalateForm, setEscalateForm] = useState({
    subjectRole: 'tutor',
    subjectAccountId: '',
    reasonCode: '',
    connectionId: '',
    reason: '',
  })
  const [escalateError, setEscalateError] = useState('')

  const rawStatus = searchParams.get('status') || 'all'
  const statusFilter = STATUS_TABS.some((t) => t.key === rawStatus) ? rawStatus : 'all'
  const categoryFilter = searchParams.get('category') || 'all'
  const roleFilter = searchParams.get('requesterRole') || 'all'
  const mineOnly = searchParams.get('mine') === 'true'
  const queryText = searchParams.get('q') || ''

  const [state, setState] = useState({
    loading: true,
    loadingMore: false,
    error: '',
    items: [],
    total: 0,
    nextCursor: null,
    counts: { total: 0, open: 0, in_progress: 0, waiting_user: 0, resolved: 0, closed: 0 },
  })

  const buildQuery = useCallback((cursor = '') => {
    const params = new URLSearchParams({ view: 'console' })
    if (statusFilter !== 'all') params.set('status', statusFilter)
    if (categoryFilter !== 'all') params.set('category', categoryFilter)
    if (roleFilter !== 'all') params.set('requesterRole', roleFilter)
    if (mineOnly) params.set('mine', 'true')
    if (queryText.trim()) params.set('q', queryText.trim())
    if (cursor) params.set('cursor', cursor)
    return params.toString()
  }, [statusFilter, categoryFilter, roleFilter, mineOnly, queryText])

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((cur) => ({ ...cur, loading: true, error: '' }))
      try {
        const qs = buildQuery()
        const payload = await apiRequest(`/api/admin/support${qs ? `?${qs}` : ''}`, {
          signal: controller.signal,
          headers: user ? { 'x-active-role': user.role } : {},
        })
        if (controller.signal.aborted) return
        setState({
          loading: false,
          loadingMore: false,
          error: '',
          items: payload.items ?? [],
          total: payload.total ?? 0,
          nextCursor: payload.nextCursor ?? null,
          counts: payload.counts ?? { total: 0, open: 0, in_progress: 0, waiting_user: 0, resolved: 0, closed: 0 },
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((cur) => ({
          ...cur,
          loading: false,
          loadingMore: false,
          error: error.message || 'Không thể tải danh sách yêu cầu hỗ trợ.',
        }))
      }
    }, 120)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [buildQuery, reloadCount, user])

  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value && value !== 'all') next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const refresh = () => setReloadCount((c) => c + 1)

  const loadMore = async () => {
    if (!state.nextCursor || state.loadingMore) return
    setState((cur) => ({ ...cur, loadingMore: true }))
    try {
      const payload = await apiRequest(`/api/admin/support?${buildQuery(state.nextCursor)}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setState((cur) => ({
        ...cur,
        loadingMore: false,
        items: [...cur.items, ...(payload.items ?? [])],
        total: payload.total ?? cur.total,
        nextCursor: payload.nextCursor ?? null,
      }))
    } catch (error) {
      setState((cur) => ({
        ...cur,
        loadingMore: false,
        error: error.message || 'Không thể tải thêm yêu cầu.',
      }))
    }
  }

  const initEscalateForm = (ticket, catalog) => {
    const defaultSubjectRole = ticket.requesterRole === 'tutor' ? 'parent' : 'tutor'
    const reasons = (catalog?.[defaultSubjectRole]?.reasons || []).filter((r) => r.active !== false)
    setEscalateForm({
      subjectRole: defaultSubjectRole,
      subjectAccountId: '',
      reasonCode: reasons[0]?.code || '',
      connectionId: ticket.referenceId || '',
      reason: '',
    })
    setEscalateError('')
  }

  const loadDetail = useCallback(async (id) => {
    if (!id) return
    setSelectedId(id)
    setReplyError('')
    setEscalateOpen(false)
    setDetail((cur) => ({ ...cur, loading: true, error: '' }))
    try {
      const payload = await apiRequest(`/api/admin/support/${encodeURIComponent(id)}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setDetail({
        loading: false,
        error: '',
        ticket: payload.ticket,
        reasonCatalog: payload.reasonCatalog ?? null,
      })
      setReplyForm({
        text: '',
        nextStatus: payload.ticket.status === 'open' ? 'in_progress' : payload.ticket.status,
      })
      initEscalateForm(payload.ticket, payload.reasonCatalog)
    } catch (error) {
      setDetail((cur) => ({
        ...cur,
        loading: false,
        error: error.message || 'Không thể tải chi tiết hỗ trợ.',
      }))
    }
  }, [user])

  const activeEscalateReasons = useMemo(() => {
    const list = detail.reasonCatalog?.[escalateForm.subjectRole]?.reasons || []
    return list.filter((r) => r.active !== false)
  }, [detail.reasonCatalog, escalateForm.subjectRole])

  const submitCreate = async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setCreateError('')
    setActionMessage(null)
    try {
      const res = await mutate('/api/admin/support', {
        requesterId: createForm.requesterId.trim(),
        requesterRole: createForm.requesterRole,
        category: createForm.category,
        ...(createForm.referenceId.trim() ? { referenceId: createForm.referenceId.trim() } : {}),
        subject: createForm.subject.trim(),
        content: createForm.content.trim(),
      })
      setCreateOpen(false)
      setCreateForm({ requesterId: '', requesterRole: 'parent', category: 'account', referenceId: '', subject: '', content: '' })
      setActionMessage({ kind: 'success', text: `Đã tạo yêu cầu hỗ trợ ${res.ticket.id}.` })
      refresh()
      await loadDetail(res.ticket.id)
    } catch (error) {
      setCreateError(formatApiError(error, 'Không thể tạo yêu cầu hỗ trợ.'))
    } finally {
      setBusy(false)
    }
  }

  const handleAssign = async () => {
    const ticket = detail.ticket
    if (!ticket || busy) return
    setBusy(true)
    setReplyError('')
    setActionMessage(null)
    try {
      const res = await mutate(`/api/admin/support/${encodeURIComponent(ticket.id)}/assign`, {
        version: ticket.version,
      })
      setDetail((cur) => ({ ...cur, ticket: res.ticket }))
      setActionMessage({ kind: 'success', text: `Đã nhận xử lý yêu cầu ${res.ticket.id}.` })
      refresh()
    } catch (error) {
      setReplyError(formatApiError(error, 'Không thể nhận xử lý.'))
    } finally {
      setBusy(false)
    }
  }

  const submitReply = async (event) => {
    event.preventDefault()
    const ticket = detail.ticket
    if (!ticket || busy) return
    setBusy(true)
    setReplyError('')
    setActionMessage(null)
    try {
      const res = await mutate(`/api/admin/support/${encodeURIComponent(ticket.id)}/reply`, {
        version: ticket.version,
        text: replyForm.text.trim(),
        nextStatus: replyForm.nextStatus,
      })
      setDetail((cur) => ({ ...cur, ticket: res.ticket }))
      setReplyForm({
        text: '',
        nextStatus: res.ticket.status === 'open' ? 'in_progress' : res.ticket.status,
      })
      setActionMessage({ kind: 'success', text: `Đã gửi phản hồi (v${res.ticket.version}).` })
      refresh()
    } catch (error) {
      setReplyError(formatApiError(error, 'Không thể gửi phản hồi.'))
    } finally {
      setBusy(false)
    }
  }

  const submitEscalate = async (event) => {
    event.preventDefault()
    const ticket = detail.ticket
    if (!ticket || busy) return
    setBusy(true)
    setEscalateError('')
    setActionMessage(null)
    try {
      const res = await mutate(`/api/admin/support/${encodeURIComponent(ticket.id)}/escalate`, {
        version: ticket.version,
        subjectRole: escalateForm.subjectRole,
        subjectAccountId: escalateForm.subjectAccountId.trim(),
        reasonCode: escalateForm.reasonCode,
        ...(escalateForm.connectionId.trim() ? { connectionId: escalateForm.connectionId.trim() } : {}),
        reason: escalateForm.reason.trim(),
      })
      setDetail((cur) => ({ ...cur, ticket: res.ticket }))
      setEscalateOpen(false)
      setActionMessage({
        kind: 'success',
        text: `Đã chuyển vụ việc ${res.escalatedCase._id} sang UC10 (tham chiếu ${res.escalatedCase.referenceId}).`,
      })
      refresh()
    } catch (error) {
      setEscalateError(formatApiError(error, 'Không thể chuyển sang vụ việc UC10.'))
    } finally {
      setBusy(false)
    }
  }

  const ticket = detail.ticket

  useEffect(() => {
    const socket = io('/support-admin', { transports: ['websocket'], forceNew: true })
    const controller = new AbortController()
    async function sync() {
      setReloadCount(c => c + 1)
      if (!selectedId) return
      try {
        const { ticket: next } = await apiRequest('/api/admin/support/' + encodeURIComponent(selectedId), {
          signal: controller.signal, headers: { 'x-active-role': 'admin' },
        })
        setDetail(cur => cur.ticket?.id === next.id && next.version > cur.ticket.version
          ? { ...cur, ticket: next } : cur)
      } catch {
        if (!controller.signal.aborted) setReplyError('Không cập nhật được tin nhắn. Hãy tải lại yêu cầu.')
      }
    }
    socket.on('connect', sync)
    socket.on('support:changed', sync)
    return () => { controller.abort(); socket.disconnect() }
  }, [selectedId])

  return (
    <div className="admin-stack">
      <FaqEditor />
      <div className="admin-tabs-bar">
        <div className="admin-tabs" role="tablist" aria-label="Trạng thái hỗ trợ">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.key}
              className={`admin-tab${statusFilter === tab.key ? ' is-active' : ''}`}
              onClick={() => updateParams({ status: tab.key })}
            >
              {tab.label} ({state.counts[tab.key] ?? 0})
            </button>
          ))}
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
          {createOpen ? 'Đóng biểu mẫu' : '+ Ghi nhận yêu cầu'}
        </button>
      </div>

      {actionMessage && (
        <div className={`form-message form-message--${actionMessage.kind}`} role="status">
          {actionMessage.text}
        </div>
      )}

      {createOpen && (
        <form className="dashboard-card admin-stack" onSubmit={submitCreate}>
          <div className="dashboard-card__heading">
            <h2>Ghi nhận yêu cầu hỗ trợ</h2>
            <button type="button" className="button button--ghost button--small" onClick={() => setCreateOpen(false)}>
              Đóng
            </button>
          </div>
          {createError && <div className="form-message form-message--error" role="alert">{createError}</div>}
          <div className="account-form__grid">
            <label className="form-field">
              <span>Mã tài khoản người gửi *</span>
              <input
                required
                value={createForm.requesterId}
                onChange={(e) => setCreateForm((c) => ({ ...c, requesterId: e.target.value }))}
              />
            </label>
            <label className="form-field">
              <span>Vai trò</span>
              <select
                value={createForm.requesterRole}
                onChange={(e) => setCreateForm((c) => ({ ...c, requesterRole: e.target.value }))}
              >
                <option value="parent">Phụ huynh</option>
                <option value="tutor">Gia sư</option>
              </select>
            </label>
            <label className="form-field">
              <span>Danh mục</span>
              <select
                value={createForm.category}
                onChange={(e) => setCreateForm((c) => ({ ...c, category: e.target.value }))}
              >
                {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Mã tham chiếu (kết nối / đơn)</span>
              <input
                maxLength={128}
                value={createForm.referenceId}
                onChange={(e) => setCreateForm((c) => ({ ...c, referenceId: e.target.value }))}
              />
            </label>
          </div>
          <label className="form-field">
            <span>Tiêu đề *</span>
            <input
              required
              minLength={5}
              maxLength={160}
              value={createForm.subject}
              onChange={(e) => setCreateForm((c) => ({ ...c, subject: e.target.value }))}
            />
          </label>
          <label className="form-field">
            <span>Nội dung chi tiết *</span>
            <textarea
              required
              minLength={10}
              maxLength={2000}
              value={createForm.content}
              onChange={(e) => setCreateForm((c) => ({ ...c, content: e.target.value }))}
            />
          </label>
          <div className="account-form__actions">
            <button type="submit" className="button button--primary" disabled={busy}>
              {busy ? 'Đang tạo…' : 'Tạo yêu cầu'}
            </button>
          </div>
        </form>
      )}

      <div className={`admin-split${selectedId ? ' has-selection' : ''}`}>
        <article className="dashboard-card admin-stack">
          <div className="dashboard-card__heading">
            <h2>Danh sách yêu cầu ({state.items.length})</h2>
            <label className="admin-checkbox-inline">
              <input
                type="checkbox"
                checked={mineOnly}
                onChange={(e) => updateParams({ mine: e.target.checked ? 'true' : '' })}
              />
              Chỉ hiện yêu cầu tôi phụ trách
            </label>
          </div>
          <div className="admin-filters">
            <label className="form-field">
              <span>Tìm mã, tiêu đề, người gửi</span>
              <input
                type="search"
                value={queryText}
                onChange={(e) => updateParams({ q: e.target.value })}
                placeholder="Mã ticket, tham chiếu, tiêu đề"
              />
            </label>
            <label className="form-field">
              <span>Danh mục</span>
              <select
                value={categoryFilter}
                onChange={(e) => updateParams({ category: e.target.value })}
              >
                <option value="all">Tất cả</option>
                {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Vai trò gửi</span>
              <select
                value={roleFilter}
                onChange={(e) => updateParams({ requesterRole: e.target.value })}
              >
                <option value="all">Tất cả</option>
                <option value="parent">Phụ huynh</option>
                <option value="tutor">Gia sư</option>
              </select>
            </label>
          </div>

          {state.error ? (
            <div className="form-message form-message--error" role="alert">
              <span>{state.error}</span>{' '}
              <button type="button" className="button button--outline button--small" onClick={refresh}>
                Thử lại
              </button>
            </div>
          ) : state.loading ? (
            <p role="status">Đang tải danh sách hỗ trợ…</p>
          ) : state.items.length === 0 ? (
            <p className="empty-state">Không có yêu cầu hỗ trợ nào khớp bộ lọc.</p>
          ) : (
            <>
              <div className="offers-table-wrap">
                <table className="offers-table mobile-cards">
                  <thead>
                    <tr>
                      <th>Mã &amp; Tiêu đề</th>
                      <th>Người gửi</th>
                      <th>Danh mục</th>
                      <th>Trạng thái</th>
                      <th>Phụ trách</th>
                      <th>Cập nhật</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.items.map((item) => (
                      <tr key={item.id} className={selectedId === item.id ? 'is-selected' : ''} data-openable="true" tabIndex={0} aria-label="Xem chi tiết" onClick={event => { if (!event.target.closest('button, a, input, select, textarea, summary')) (() => loadDetail(item.id))(event) }} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); (() => loadDetail(item.id))(event) } }}>
                        <td data-label="Mã &amp; Tiêu đề">
                          <strong>{item.subject}</strong>
                          <div><code>{formatAdminReference(item.id)}</code></div>
                        </td>
                        <td data-label="Người gửi">
                          {item.requesterName || item.requesterId}
                          <div><small className="muted">{ROLE_LABELS[item.requesterRole] || item.requesterRole}</small></div>
                        </td>
                        <td data-label="Danh mục">{CATEGORY_LABELS[item.category] || item.category}</td>
                        <td data-label="Trạng thái">
                          <span className="admin-badge">{STATUS_LABELS[item.status] || item.status}</span>
                          {item.escalatedCaseId && <div><small className="muted">Đã chuyển UC10</small></div>}
                        </td>
                        <td data-label="Phụ trách">{item.assigneeName || 'Chưa nhận'}</td>
                        <td data-label="Cập nhật">{formatVnDateTime(item.updatedAt)}</td>
                        <td data-label="Thao tác"><ActionMenu label="Thao tác">
                          <button
                            type="button"
                            className="button button--outline button--small"
                            onClick={() => loadDetail(item.id)}
                          >
                            Xem
                          </button>
                        </ActionMenu></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {state.nextCursor && (
                <div className="directory-results__more">
                  <button
                    type="button"
                    className="button button--outline"
                    disabled={state.loadingMore}
                    onClick={loadMore}
                  >
                    {state.loadingMore ? 'Đang tải thêm…' : `Xem thêm (${state.items.length}/${state.total})`}
                  </button>
                </div>
              )}
            </>
          )}
        </article>

        {selectedId && (
          <Drawer title="Chi tiết hỗ trợ" onClose={() => {
                        setSelectedId('')
                        setDetail({ loading: false, error: '', ticket: null, reasonCatalog: null })
                      }}><aside className="dashboard-card admin-detail-panel admin-stack" aria-label="Chi tiết yêu cầu hỗ trợ">
            <div className="dashboard-card__heading">
              <div>
                <span className="eyebrow">Hỗ trợ {ticket ? `· v${ticket.version}` : ''}</span>
                <h2>{ticket?.subject || 'Đang tải…'}</h2>
              </div>
            </div>

            {detail.loading ? (
              <p role="status">Đang tải chi tiết…</p>
            ) : detail.error ? (
              <div className="form-message form-message--error" role="alert">
                <span>{detail.error}</span>{' '}
                <button type="button" className="button button--outline button--small" onClick={() => loadDetail(selectedId)}>
                  Thử lại
                </button>
              </div>
            ) : ticket && (
              <>
                <div className="admin-actions-row">
                  <span className="admin-badge">{STATUS_LABELS[ticket.status] || ticket.status}</span>
                  {ticket.status !== 'closed' && ticket.assigneeId !== user?.id && (
                    <button
                      type="button"
                      className="button button--primary button--small"
                      disabled={busy}
                      onClick={handleAssign}
                    >
                      Nhận xử lý
                    </button>
                  )}
                  {!ticket.escalatedCaseId && (
                    <button type="button" className="button button--outline button--small" disabled={busy} onClick={() => { setEscalateError(''); setEscalateOpen(value => !value) }}>
                      {escalateOpen ? 'Hủy chuyển' : 'Chuyển thành vụ việc'}
                    </button>
                  )}
                </div>

                <div className="admin-impact-box">
                  <p>
                    <strong>Người gửi:</strong> {ticket.requesterName || ticket.requesterId} ({ROLE_LABELS[ticket.requesterRole]}) ·{' '}
                    <code>{ticket.requesterId}</code>
                  </p>
                  <p>
                    <strong>Danh mục:</strong> {CATEGORY_LABELS[ticket.category] || ticket.category} ·{' '}
                    <strong>Tham chiếu:</strong> {ticket.referenceId ? <code>{ticket.referenceId}</code> : '—'}
                  </p>
                  {ticket.escalatedCaseId && (
                    <p>
                      <strong>Vụ việc UC10:</strong>{' '}
                      <Link className="text-link" to={`/admin/cases?q=${encodeURIComponent(ticket.escalatedCaseId)}`}>
                        <code>{ticket.escalatedCaseId}</code>
                      </Link>
                    </p>
                  )}
                </div>

                <div className="admin-preview-box">
                  <strong>Nội dung yêu cầu</strong>
                  <p>{ticket.content}</p>
                </div>

                {ticket.messages?.length > 0 && (
                  <div className="admin-timeline">
                    {ticket.messages.map((msg) => (
                      <div key={msg.id} className="admin-timeline__item">
                        <div>
                          <strong>{msg.senderName || msg.senderRole}</strong>{' '}
                          <small className="muted">· {formatVnDateTime(msg.createdAt)}</small>
                        </div>
                        <div>{msg.text}</div>
                      </div>
                    ))}
                  </div>
                )}

                {escalateOpen && !ticket.escalatedCaseId && (
                  <form className="dashboard-card admin-stack" onSubmit={submitEscalate}>
                    <h3>Chuyển sang vụ việc UC10</h3>
                    {escalateError && <div className="form-message form-message--error" role="alert">{escalateError}</div>}
                    <div className="account-form__grid">
                      <label className="form-field">
                        <span>Vai trò bị phản ánh</span>
                        <select
                          value={escalateForm.subjectRole}
                          onChange={(e) => {
                            const nextRole = e.target.value
                            const nextReasons = (detail.reasonCatalog?.[nextRole]?.reasons || []).filter((r) => r.active !== false)
                            setEscalateForm((c) => ({
                              ...c,
                              subjectRole: nextRole,
                              reasonCode: nextReasons[0]?.code || '',
                            }))
                          }}
                        >
                          <option value="tutor">Gia sư</option>
                          <option value="parent">Phụ huynh</option>
                        </select>
                      </label>
                      <label className="form-field">
                        <span>Mã tài khoản bị phản ánh *</span>
                        <input
                          required
                          value={escalateForm.subjectAccountId}
                          onChange={(e) => setEscalateForm((c) => ({ ...c, subjectAccountId: e.target.value }))}
                        />
                      </label>
                      <label className="form-field">
                        <span>Mã lý do UC10 *</span>
                        <select
                          required
                          value={escalateForm.reasonCode}
                          onChange={(e) => setEscalateForm((c) => ({ ...c, reasonCode: e.target.value }))}
                        >
                          {activeEscalateReasons.map((r) => (
                            <option key={r.code} value={r.code}>{r.code} · {r.label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="form-field">
                        <span>Mã kết nối (tùy chọn)</span>
                        <input
                          maxLength={128}
                          value={escalateForm.connectionId}
                          onChange={(e) => setEscalateForm((c) => ({ ...c, connectionId: e.target.value }))}
                        />
                      </label>
                    </div>
                    <label className="form-field">
                      <span>Lý do chuyển vụ việc *</span>
                      <input
                        required
                        maxLength={1000}
                        value={escalateForm.reason}
                        onChange={(e) => setEscalateForm((c) => ({ ...c, reason: e.target.value }))}
                      />
                    </label>
                    <div className="account-form__actions">
                      <button type="submit" className="button button--primary button--small" disabled={busy}>
                        {busy ? 'Đang chuyển…' : 'Xác nhận chuyển UC10'}
                      </button>
                    </div>
                  </form>
                )}

                {ticket.status !== 'closed' && (
                  <form className="admin-stack" onSubmit={submitReply}>
                    <h3>Phản hồi người dùng</h3>
                    {replyError && (
                      <div className="form-message form-message--error" role="alert">
                        <span>{replyError}</span>{' '}
                        <button type="button" className="button button--outline button--small" onClick={() => loadDetail(ticket.id)}>
                          Tải lại
                        </button>
                      </div>
                    )}
                    <label className="form-field">
                      <span>Nội dung phản hồi *</span>
                      <textarea
                        required
                        maxLength={2000}
                        value={replyForm.text}
                        onChange={(e) => setReplyForm((c) => ({ ...c, text: e.target.value }))}
                      />
                    </label>
                    <label className="form-field">
                      <span>Trạng thái sau phản hồi</span>
                      <select
                        value={replyForm.nextStatus}
                        onChange={(e) => setReplyForm((c) => ({ ...c, nextStatus: e.target.value }))}
                      >
                        <option value="in_progress">Đang xử lý</option>
                        <option value="waiting_user">Chờ phản hồi người dùng</option>
                        <option value="resolved">Đã giải quyết</option>
                        <option value="closed">Hoàn thành</option>
                      </select>
                    </label>
                    <div className="account-form__actions">
                      <button type="submit" className="button button--primary button--small" disabled={busy}>
                        {busy ? 'Đang gửi…' : 'Gửi phản hồi'}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </aside></Drawer>
        )}
      </div>
    </div>
  )
}

export default AdminSupportPage
