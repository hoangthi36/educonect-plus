import { useEffect, useState } from 'react'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'

const MODERATION_STATUS_LABELS = Object.freeze({
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Đã từ chối',
})

function formatVnDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function AdminReviewModerationPanel() {
  const { user, mutate } = useAuth()
  const [statusFilter, setStatusFilter] = useState('pending')
  const [queryText, setQueryText] = useState('')
  const [reloadCount, setReloadCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [banner, setBanner] = useState(null)

  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [removeFromScore, setRemoveFromScore] = useState(false)
  const [rejectError, setRejectError] = useState('')

  const [state, setState] = useState({
    loading: true,
    error: '',
    items: [],
    counts: { pending: 0, approved: 0, rejected: 0, all: 0 },
    nextCursor: null,
  })

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((cur) => ({ ...cur, loading: true, error: '' }))
      try {
        const params = new URLSearchParams({ moderationStatus: statusFilter })
        if (queryText.trim()) params.set('q', queryText.trim())
        const payload = await apiRequest(`/api/admin/reviews?${params.toString()}`, {
          signal: controller.signal,
          headers: user ? { 'x-active-role': user.role } : {},
        })
        if (controller.signal.aborted) return
        setState({
          loading: false,
          error: '',
          items: payload.items ?? [],
          counts: payload.counts ?? { pending: 0, approved: 0, rejected: 0, all: 0 },
          nextCursor: payload.nextCursor ?? null,
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((cur) => ({
          ...cur,
          loading: false,
          error: error.message || 'Không thể tải danh sách nhận xét.',
        }))
      }
    }, 120)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [statusFilter, queryText, reloadCount, user])

  const loadMore = async () => {
    if (!state.nextCursor || busy) return
    setBusy(true)
    try {
      const params = new URLSearchParams({
        moderationStatus: statusFilter,
        cursor: state.nextCursor,
      })
      if (queryText.trim()) params.set('q', queryText.trim())
      const payload = await apiRequest(`/api/admin/reviews?${params.toString()}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setState((cur) => ({
        ...cur,
        items: [...cur.items, ...(payload.items ?? [])],
        nextCursor: payload.nextCursor ?? null,
      }))
    } catch (error) {
      setBanner({ kind: 'error', text: error.message || 'Không thể tải thêm.' })
    } finally {
      setBusy(false)
    }
  }

  const approveReview = async (item) => {
    if (busy) return
    setBusy(true)
    setBanner(null)
    try {
      await mutate(`/api/admin/reviews/${encodeURIComponent(item.id)}/moderate`, {
        decision: 'approved',
      })
      setBanner({ kind: 'success', text: 'Đã duyệt hiển thị nhận xét công khai.' })
      setReloadCount((c) => c + 1)
    } catch (error) {
      setBanner({ kind: 'error', text: error.message || 'Không thể duyệt nhận xét.' })
    } finally {
      setBusy(false)
    }
  }

  const submitReject = async (event) => {
    event.preventDefault()
    if (!rejectTarget || busy) return
    const reason = rejectReason.trim()
    if (!reason) {
      setRejectError('Vui lòng nhập lý do từ chối.')
      return
    }
    setBusy(true)
    setRejectError('')
    setBanner(null)
    try {
      await mutate(`/api/admin/reviews/${encodeURIComponent(rejectTarget.id)}/moderate`, {
        decision: 'rejected',
        reason,
        removeFromScore,
      })
      setBanner({
        kind: 'success',
        text: removeFromScore
          ? 'Đã từ chối nhận xét và gỡ phiếu khỏi điểm ưu tiên gia sư.'
          : 'Đã từ chối hiển thị nhận xét công khai.',
      })
      setRejectTarget(null)
      setRejectReason('')
      setRemoveFromScore(false)
      setReloadCount((c) => c + 1)
    } catch (error) {
      const fields = error.fields ? Object.values(error.fields).join(' ') : ''
      setRejectError(fields || error.message || 'Không thể từ chối nhận xét.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="dashboard-card admin-stack">
      <div className="dashboard-card__heading">
        <h2>Kiểm duyệt nhận xét công khai ({state.items.length})</h2>
        <button
          type="button"
          className="button button--outline button--small"
          disabled={busy}
          onClick={() => setReloadCount((c) => c + 1)}
        >
          Tải lại
        </button>
      </div>

      {banner ? (
        <p className={`form-message ${banner.kind === 'error' ? 'form-message--error' : 'form-message--success'}`}>
          {banner.text}
        </p>
      ) : null}

      <div className="admin-filters">
        <div className="form-field">
          <label htmlFor="reviews-filter-status">Trạng thái</label>
          <select
            id="reviews-filter-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="pending">Chờ duyệt ({state.counts.pending})</option>
            <option value="approved">Đã duyệt ({state.counts.approved})</option>
            <option value="rejected">Đã từ chối ({state.counts.rejected})</option>
            <option value="all">Tất cả ({state.counts.all})</option>
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="reviews-filter-search">Tìm kiếm</label>
          <input
            id="reviews-filter-search"
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Tên gia sư, phụ huynh, nội dung..."
          />
        </div>
      </div>

      {rejectTarget ? (
        <form className="admin-impact-box admin-stack" onSubmit={submitReject}>
          <div className="dashboard-card__heading">
            <strong>Từ chối nhận xét ({rejectTarget.tutorName})</strong>
            <button
              type="button"
              className="button button--ghost button--small"
              disabled={busy}
              onClick={() => setRejectTarget(null)}
            >
              Đóng
            </button>
          </div>
          <p>{rejectTarget.comment}</p>
          <div className="form-field">
            <label htmlFor="review-reject-reason">Lý do từ chối (bắt buộc)</label>
            <input
              id="review-reject-reason"
              type="text"
              required
              maxLength={500}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ví dụ: Chứa thông tin liên hệ hoặc ngôn từ không phù hợp"
            />
          </div>
          <label className="filter-checkbox">
            <input
              type="checkbox"
              checked={removeFromScore}
              disabled={busy}
              onChange={(e) => setRemoveFromScore(e.target.checked)}
            />
            <span>Gỡ phiếu khỏi điểm ưu tiên P (phiếu gian lận/thao túng)</span>
          </label>
          {rejectError ? <p className="form-message form-message--error">{rejectError}</p> : null}
          <div className="account-form__actions">
            <button type="submit" className="button button--danger button--small" disabled={busy}>
              {busy ? 'Đang xử lý...' : 'Xác nhận từ chối'}
            </button>
            <button
              type="button"
              className="button button--outline button--small"
              disabled={busy}
              onClick={() => setRejectTarget(null)}
            >
              Hủy
            </button>
          </div>
        </form>
      ) : null}

      {state.error ? <p className="form-message form-message--error">{state.error}</p> : null}

      {state.loading ? (
        <p className="muted">Đang tải danh sách nhận xét...</p>
      ) : state.items.length === 0 ? (
        <div className="empty-state">Không có nhận xét công khai nào trong mục này.</div>
      ) : (
        <div className="offers-table-wrap">
          <table className="offers-table mobile-cards">
            <thead>
              <tr>
                <th>Gia sư</th>
                <th>Phụ huynh / Kỳ</th>
                <th>Sao</th>
                <th>Nhận xét</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((item) => (
                <tr key={item.id}>
                  <td data-label="Gia sư">
                    <strong>{item.tutorName}</strong>
                    <div><small className="muted">{formatVnDate(item.submittedAt)}</small></div>
                  </td>
                  <td data-label="Phụ huynh / Kỳ">
                    <strong>{item.parentName}</strong>
                    <div><small className="muted">{item.periodKey}</small></div>
                  </td>
                  <td data-label="Sao">{Number.isFinite(item.rating) ? `${item.rating.toFixed(1)}/5` : 'FEEDBACK_ONLY'}</td>
                  <td data-label="Nhận xét">
                    <div>{item.comment}</div>
                    {item.hasContactWarning ? (
                      <span className="admin-badge admin-badge--flagged">Nghi chứa liên hệ</span>
                    ) : null}
                    {item.commentModerationReason ? (
                      <div><small className="muted">Lý do: {item.commentModerationReason}</small></div>
                    ) : null}
                  </td>
                  <td data-label="Trạng thái">
                    <span className={`admin-badge admin-badge--${item.commentModerationStatus}`}>
                      {MODERATION_STATUS_LABELS[item.commentModerationStatus] || item.commentModerationStatus}
                    </span>
                    {item.removed ? (
                      <div><span className="admin-badge admin-badge--rejected">Đã gỡ khỏi điểm P</span></div>
                    ) : null}
                  </td>
                  <td data-label="Thao tác">
                    <div className="admin-actions-row">
                      <button
                        type="button"
                        className="button button--primary button--small"
                        disabled={busy || item.commentModerationStatus === 'approved'}
                        onClick={() => approveReview(item)}
                      >
                        Duyệt
                      </button>
                      <button
                        type="button"
                        className="button button--outline button--small"
                        disabled={busy}
                        onClick={() => {
                          setRejectTarget(item)
                          setRejectReason('')
                          setRemoveFromScore(false)
                          setRejectError('')
                        }}
                      >
                        Từ chối
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {state.nextCursor ? (
        <div className="account-form__actions">
          <button type="button" className="button button--outline" disabled={busy} onClick={loadMore}>
            {busy ? 'Đang tải...' : 'Tải thêm'}
          </button>
        </div>
      ) : null}
    </article>
  )
}

export default AdminReviewModerationPanel
