import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'

const TARGET_TYPE_OPTIONS = [
  { value: 'all', label: 'Tất cả đối tượng' },
  { value: 'faq', label: 'Câu hỏi thường gặp' },
  { value: 'support_ticket', label: 'Yêu cầu hỗ trợ' },
  { value: 'payment', label: 'Thanh toán Token' },
  { value: 'post', label: 'Bài đăng' },
  { value: 'review', label: 'Nhận xét công khai' },
  { value: 'report_policy', label: 'Cấu hình tố cáo' },
  { value: 'moderation_case', label: 'Vụ việc & khiếu nại' },
  { value: 'refund_request', label: 'Bồi hoàn Token' },
  { value: 'account', label: 'Tài khoản Client' },
  { value: 'verification', label: 'Duyệt hồ sơ gia sư' },
]

const TARGET_TYPE_LABELS = Object.freeze({
  faq: 'Câu hỏi thường gặp',
  support_ticket: 'Yêu cầu hỗ trợ',
  payment: 'Thanh toán Token',
  post: 'Bài đăng',
  review: 'Nhận xét',
  report_policy: 'Cấu hình tố cáo',
  moderation_case: 'Vụ việc',
  refund_request: 'Bồi hoàn',
  account: 'Tài khoản',
  verification: 'Hồ sơ gia sư',
})

function formatVnTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function formatJson(value) {
  if (value === null || value === undefined) return 'Không có dữ liệu'
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function AdminAuditPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [selected, setSelected] = useState(null)
  const loadMoreAbortRef = useRef(null)

  const rawTargetType = searchParams.get('targetType') || 'all'
  const targetType = TARGET_TYPE_OPTIONS.some((o) => o.value === rawTargetType) ? rawTargetType : 'all'
  const actionFilter = searchParams.get('action') || ''
  const actorIdFilter = searchParams.get('actorId') || ''
  const targetIdFilter = searchParams.get('targetId') || ''
  const fromDate = searchParams.get('from') || ''
  const toDate = searchParams.get('to') || ''
  const queryText = searchParams.get('q') || ''

  const queryKey = useMemo(() => {
    const params = new URLSearchParams()
    if (targetType !== 'all') params.set('targetType', targetType)
    if (actionFilter.trim()) params.set('action', actionFilter.trim())
    if (actorIdFilter.trim()) params.set('actorId', actorIdFilter.trim())
    if (targetIdFilter.trim()) params.set('targetId', targetIdFilter.trim())
    if (fromDate) params.set('from', fromDate)
    if (toDate) params.set('to', toDate)
    if (queryText.trim()) params.set('q', queryText.trim())
    params.set('limit', '20')
    return params.toString()
  }, [targetType, actionFilter, actorIdFilter, targetIdFilter, fromDate, toDate, queryText])

  const [state, setState] = useState({
    loading: true,
    loadingMore: false,
    error: '',
    items: [],
    total: 0,
    nextCursor: null,
  })

  useEffect(() => {
    loadMoreAbortRef.current?.abort()
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((cur) => ({ ...cur, loading: true, error: '' }))
      try {
        const payload = await apiRequest(`/api/admin/audit?${queryKey}`, {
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
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((cur) => ({
          ...cur,
          loading: false,
          loadingMore: false,
          error: error.message || 'Không thể tải nhật ký quản trị.',
        }))
      }
    }, 120)

    return () => {
      clearTimeout(timer)
      controller.abort()
      loadMoreAbortRef.current?.abort()
    }
  }, [queryKey, user])

  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value && value !== 'all') next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const loadMore = async () => {
    if (!state.nextCursor || state.loadingMore) return
    loadMoreAbortRef.current?.abort()
    const controller = new AbortController()
    loadMoreAbortRef.current = controller
    setState((cur) => ({ ...cur, loadingMore: true, error: '' }))
    try {
      const payload = await apiRequest(
        `/api/admin/audit?${queryKey}&cursor=${encodeURIComponent(state.nextCursor)}`,
        { signal: controller.signal, headers: user ? { 'x-active-role': user.role } : {} },
      )
      if (controller.signal.aborted) return
      setState((cur) => {
        const seen = new Set(cur.items.map((item) => item._id))
        const appended = (payload.items ?? []).filter((item) => !seen.has(item._id))
        return {
          ...cur,
          loadingMore: false,
          items: [...cur.items, ...appended],
          total: payload.total ?? cur.total,
          nextCursor: payload.nextCursor ?? null,
        }
      })
    } catch (error) {
      if (controller.signal.aborted) return
      setState((cur) => ({
        ...cur,
        loadingMore: false,
        error: error.message || 'Không thể tải thêm nhật ký.',
      }))
    }
  }

  return (
    <section className="admin-stack">
      <article className="dashboard-card">
        <div className="dashboard-card__heading">
          <div>
            <h2>Nhật ký thao tác quản trị tổng hợp</h2>
            <p className="muted">
              Tổng hợp lịch sử từ <code>adminAudit</code>, <code>accountDecisions</code> và <code>verificationHistory</code>.
              Mọi trường nhạy cảm (CCCD, CV, tệp riêng, cookie, mật khẩu, email, ghi chú nội bộ) đều được tự động lọc bỏ trước khi hiển thị.
            </p>
          </div>
          <span className="neutral-status">Tổng khớp: {state.total}</span>
        </div>

        <div className="admin-filters">
          <div className="form-field">
            <label htmlFor="audit-target-type">Loại đối tượng</label>
            <select
              id="audit-target-type"
              value={targetType}
              onChange={(e) => updateParams({ targetType: e.target.value })}
            >
              {TARGET_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="audit-action">Hành động (action)</label>
            <input
              id="audit-action"
              type="text"
              value={actionFilter}
              onChange={(e) => updateParams({ action: e.target.value })}
              placeholder="Ví dụ: create, publish, decide..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="audit-actor-id">Mã người thực hiện (actorId)</label>
            <input
              id="audit-actor-id"
              type="text"
              value={actorIdFilter}
              onChange={(e) => updateParams({ actorId: e.target.value })}
              placeholder="ObjectId admin..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="audit-target-id">Mã đối tượng (targetId)</label>
            <input
              id="audit-target-id"
              type="text"
              value={targetIdFilter}
              onChange={(e) => updateParams({ targetId: e.target.value })}
              placeholder="ID vụ việc, bài đăng, tài khoản..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="audit-from">Từ ngày (UTC+7)</label>
            <input
              id="audit-from"
              type="date"
              value={fromDate}
              onChange={(e) => updateParams({ from: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label htmlFor="audit-to">Đến ngày (UTC+7)</label>
            <input
              id="audit-to"
              type="date"
              value={toDate}
              onChange={(e) => updateParams({ to: e.target.value })}
            />
          </div>
        </div>

        <div className="admin-filters">
          <div className="form-field">
            <label htmlFor="audit-search">Tìm theo lý do, mã liên kết hoặc từ khóa</label>
            <input
              id="audit-search"
              type="search"
              value={queryText}
              onChange={(e) => updateParams({ q: e.target.value })}
              placeholder="Tìm nhanh theo lý do hoặc mã..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="audit-reset">Đặt lại bộ lọc</label>
            <button
              id="audit-reset"
              type="button"
              className="button button--outline"
              onClick={() => updateParams({
                targetType: 'all',
                action: '',
                actorId: '',
                targetId: '',
                from: '',
                to: '',
                q: '',
              })}
            >
              Xóa bộ lọc
            </button>
          </div>
        </div>
      </article>

      {selected ? (
        <article className="dashboard-card">
          <div className="dashboard-card__heading">
            <div>
              <h2>Chi tiết nhật ký {selected._id}</h2>
              <p className="muted">
                Nguồn: <code>{selected.source}</code> · Thời điểm: {formatVnTime(selected.createdAt)} ·
                Người thực hiện: <strong>{selected.actorName || selected.actorId}</strong> ({selected.actorId})
              </p>
            </div>
            <button type="button" className="button button--ghost button--small" onClick={() => setSelected(null)}>
              Đóng
            </button>
          </div>
          <p>
            <strong>Đối tượng:</strong> {TARGET_TYPE_LABELS[selected.targetType] || selected.targetType} ({selected.targetId}) ·{' '}
            <strong>Hành động:</strong> <code>{selected.action}</code> ·{' '}
            <strong>Mã liên kết:</strong> {selected.referenceId || '—'}
          </p>
          <p><strong>Lý do:</strong> {selected.reason || '—'}</p>
          <div className="admin-audit-grid">
            <div>
              <strong>Trạng thái trước (before)</strong>
              <pre className="admin-audit-pre">{formatJson(selected.before)}</pre>
            </div>
            <div>
              <strong>Trạng thái sau (after)</strong>
              <pre className="admin-audit-pre">{formatJson(selected.after)}</pre>
            </div>
          </div>
        </article>
      ) : null}

      <article className="dashboard-card">
        <div className="dashboard-card__heading">
          <h2>Dòng thời gian thao tác ({state.items.length}/{state.total})</h2>
        </div>

        {state.error ? <p className="form-message form-message--error">{state.error}</p> : null}

        {state.loading ? (
          <p className="muted">Đang tải nhật ký quản trị...</p>
        ) : state.items.length === 0 ? (
          <div className="empty-state">
            Chưa có bản ghi nhật ký nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          <div className="offers-table-wrap">
            <table className="offers-table mobile-cards">
              <thead>
                <tr>
                  <th>Thời điểm</th>
                  <th>Người thực hiện</th>
                  <th>Đối tượng</th>
                  <th>Thao tác &amp; Mã liên kết</th>
                  <th>Lý do</th>
                  <th>Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {state.items.map((item) => (
                  <tr key={item._id}>
                    <td data-label="Thời điểm">
                      <small>{formatVnTime(item.createdAt)}</small>
                      <div><small className="muted">{item.source}</small></div>
                    </td>
                    <td data-label="Người thực hiện">
                      <strong>{item.actorName || 'Quản trị viên'}</strong>
                      <div><small className="muted">{item.actorId}</small></div>
                    </td>
                    <td data-label="Đối tượng">
                      <span className="admin-badge">
                        {TARGET_TYPE_LABELS[item.targetType] || item.targetType}
                      </span>
                      <div><small className="muted">{item.targetId}</small></div>
                    </td>
                    <td data-label="Thao tác &amp; Mã liên kết">
                      <code>{item.action}</code>
                      {item.referenceId ? (
                        <div><small className="muted">Liên kết: {item.referenceId}</small></div>
                      ) : null}
                    </td>
                    <td data-label="Lý do">{item.reason || '—'}</td>
                    <td data-label="Chi tiết">
                      <button
                        type="button"
                        className="button button--outline button--small"
                        onClick={() => setSelected(item)}
                      >
                        Xem thay đổi
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {state.nextCursor ? (
          <div className="account-form__actions">
            <button
              type="button"
              className="button button--outline"
              disabled={state.loadingMore}
              onClick={loadMore}
            >
              {state.loadingMore ? 'Đang tải thêm...' : 'Tải thêm nhật ký'}
            </button>
          </div>
        ) : null}
      </article>
    </section>
  )
}

export default AdminAuditPage
