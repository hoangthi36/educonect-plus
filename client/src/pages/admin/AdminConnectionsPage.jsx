import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { formatVnd } from '../../utils/tutorFormat.js'

const STATUS_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'pending', label: 'Chờ phản hồi' },
  { key: 'chat', label: 'Đang trao đổi' },
  { key: 'confirmed', label: 'Đã xác nhận' },
  { key: 'declined', label: 'Từ chối' },
  { key: 'closed', label: 'Đã đóng' },
]

const STATUS_LABELS = Object.freeze({
  pending: 'Chờ phản hồi',
  chat: 'Đang trao đổi',
  confirmed: 'Đã xác nhận',
  declined: 'Từ chối',
  closed: 'Đã đóng',
})

const TEACHING_LABELS = Object.freeze({
  active: 'Đang dạy',
  ended: 'Đã nghỉ',
  none: 'Chưa mở lớp',
})

const HOLD_LABELS = Object.freeze({
  held: 'Đang giữ 1',
  release: 'Đã trả giữ',
  consume: 'Đã dùng 1',
  refund: 'Đã hoàn 1',
  none: '—',
})

const LEDGER_LABELS = Object.freeze({
  purchase: 'Mua gói',
  hold: 'Tạm giữ',
  release: 'Trả khoản giữ',
  consume: 'Sử dụng',
  refund: 'Bồi hoàn',
})

function formatVnDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function AdminConnectionsPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState({ loading: false, error: '', data: null })

  const rawStatus = searchParams.get('status') || 'all'
  const statusFilter = STATUS_TABS.some((t) => t.key === rawStatus) ? rawStatus : 'all'
  const rawTeaching = searchParams.get('teachingStatus') || 'all'
  const teachingFilter = ['all', 'active', 'ended', 'none'].includes(rawTeaching) ? rawTeaching : 'all'
  const queryText = searchParams.get('q') || ''
  const fromDate = searchParams.get('from') || ''
  const toDate = searchParams.get('to') || ''

  const [state, setState] = useState({
    loading: true,
    loadingMore: false,
    error: '',
    items: [],
    total: 0,
    nextCursor: null,
    counts: { total: 0, pending: 0, chat: 0, confirmed: 0, declined: 0, closed: 0, activeClasses: 0 },
  })

  const buildQuery = useCallback((cursor = '') => {
    const params = new URLSearchParams()
    if (statusFilter !== 'all') params.set('status', statusFilter)
    if (teachingFilter !== 'all') params.set('teachingStatus', teachingFilter)
    if (queryText.trim()) params.set('q', queryText.trim())
    if (fromDate) params.set('from', fromDate)
    if (toDate) params.set('to', toDate)
    if (cursor) params.set('cursor', cursor)
    return params.toString()
  }, [statusFilter, teachingFilter, queryText, fromDate, toDate])

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((cur) => ({ ...cur, loading: true, error: '' }))
      try {
        const qs = buildQuery()
        const payload = await apiRequest(`/api/admin/connections${qs ? `?${qs}` : ''}`, {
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
          counts: payload.counts ?? { total: 0, pending: 0, chat: 0, confirmed: 0, declined: 0, closed: 0, activeClasses: 0 },
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((cur) => ({
          ...cur,
          loading: false,
          loadingMore: false,
          error: error.message || 'Không thể tải danh sách kết nối.',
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
      const payload = await apiRequest(`/api/admin/connections?${buildQuery(state.nextCursor)}`, {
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
        error: error.message || 'Không thể tải thêm kết nối.',
      }))
    }
  }

  const loadDetail = async (id) => {
    setSelectedId(id)
    setDetail({ loading: true, error: '', data: null })
    try {
      const payload = await apiRequest(`/api/admin/connections/${encodeURIComponent(id)}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setDetail({ loading: false, error: '', data: payload })
    } catch (error) {
      setDetail({ loading: false, error: error.message || 'Không thể tải chi tiết kết nối.', data: null })
    }
  }

  return (
    <div className="admin-stack">
      <div className="admin-tabs" role="tablist" aria-label="Trạng thái kết nối">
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

      <div className={`admin-split${selectedId ? ' has-selection' : ''}`}>
        <article className="dashboard-card admin-stack">
          <div className="admin-filters">
            <label className="form-field">
              <span>Tìm mã hoặc tên</span>
              <input
                type="search"
                value={queryText}
                onChange={(e) => updateParams({ q: e.target.value })}
                placeholder="Mã bài, mã kết nối, phụ huynh, gia sư"
              />
            </label>
            <label className="form-field">
              <span>Trạng thái lớp</span>
              <select
                value={teachingFilter}
                onChange={(e) => updateParams({ teachingStatus: e.target.value })}
              >
                <option value="all">Tất cả</option>
                <option value="active">Đang dạy</option>
                <option value="ended">Đã nghỉ</option>
                <option value="none">Chưa mở lớp</option>
              </select>
            </label>
            <label className="form-field">
              <span>Từ ngày</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => updateParams({ from: e.target.value })}
              />
            </label>
            <label className="form-field">
              <span>Đến ngày</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => updateParams({ to: e.target.value })}
              />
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
            <p role="status">Đang tải danh sách kết nối…</p>
          ) : state.items.length === 0 ? (
            <p className="empty-state">Không có kết nối nào khớp bộ lọc.</p>
          ) : (
            <>
              <div className="offers-table-wrap">
                <table className="offers-table mobile-cards">
                  <thead>
                    <tr>
                      <th>Mã kết nối</th>
                      <th>Phụ huynh</th>
                      <th>Gia sư</th>
                      <th>Trạng thái</th>
                      <th>Lớp học</th>
                      <th>Token giữ</th>
                      <th>Ngày tạo</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.items.map((item) => (
                      <tr key={item.id} className={selectedId === item.id ? 'is-selected' : ''}>
                        <td data-label="Mã kết nối"><code>{item.id}</code></td>
                        <td data-label="Phụ huynh">{item.parentName || item.parentId}</td>
                        <td data-label="Gia sư">{item.tutorName || item.tutorId}</td>
                        <td data-label="Trạng thái">
                          <span className="admin-badge">
                            {STATUS_LABELS[item.status] || item.status}
                          </span>
                        </td>
                        <td data-label="Lớp học">{TEACHING_LABELS[item.teachingStatus] || item.teachingStatus}</td>
                        <td data-label="Token giữ">{HOLD_LABELS[item.holdState] || item.holdState}</td>
                        <td data-label="Ngày tạo">{formatVnDateTime(item.createdAt)}</td>
                        <td data-label="Thao tác">
                          <button
                            type="button"
                            className="button button--outline button--small"
                            onClick={() => loadDetail(item.id)}
                          >
                            Xem
                          </button>
                        </td>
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
          <aside className="dashboard-card admin-detail-panel admin-stack" aria-label="Chi tiết kết nối">
            <div className="dashboard-card__heading">
              <div>
                <span className="eyebrow">Chi tiết kết nối</span>
                <h2><code>{selectedId}</code></h2>
              </div>
              <button
                type="button"
                className="button button--outline button--small"
                onClick={() => {
                  setSelectedId('')
                  setDetail({ loading: false, error: '', data: null })
                }}
              >
                ← Quay lại
              </button>
            </div>

            {detail.loading ? (
              <p role="status">Đang tải chi tiết kết nối…</p>
            ) : detail.error ? (
              <div className="form-message form-message--error" role="alert">
                <span>{detail.error}</span>{' '}
                <button type="button" className="button button--outline button--small" onClick={() => loadDetail(selectedId)}>
                  Thử lại
                </button>
              </div>
            ) : detail.data && (
              <>
                <div className="admin-impact-box">
                  {detail.data.connection.sourcePostId && <p>Bài đăng gốc · <code>{detail.data.connection.sourcePostId}</code></p>}
                  <p>
                    <strong>Trạng thái:</strong> {STATUS_LABELS[detail.data.connection.status] || detail.data.connection.status} ·{' '}
                    <strong>Token:</strong> {HOLD_LABELS[detail.data.connection.holdState] || detail.data.connection.holdState}
                  </p>
                  <p>
                    <strong>Phụ huynh:</strong> {detail.data.connection.parentName || detail.data.connection.parentId} (<code>{detail.data.connection.parentId}</code>)
                  </p>
                  <p>
                    <strong>Gia sư:</strong> {detail.data.connection.tutorName || detail.data.connection.tutorId} (<code>{detail.data.connection.tutorId}</code>)
                  </p>
                  <p>
                    <strong>Số tin nhắn:</strong> {detail.data.connection.messageCount} ·{' '}
                    <strong>Tạo lúc:</strong> {formatVnDateTime(detail.data.connection.createdAt)}
                  </p>
                </div>

                {detail.data.connection.proposal && (
                  <div className="admin-impact-box">
                    <strong>Đề xuất học</strong>
                    <p>Nội dung: {detail.data.connection.proposal.content}</p>
                    <p>Lịch: {detail.data.connection.proposal.schedule} · Học phí: {formatVnd(detail.data.connection.proposal.fee)}</p>
                  </div>
                )}

                {detail.data.teaching && (
                  <div className="admin-impact-box">
                    <strong>Trạng thái lớp học</strong>
                    <p>
                      {TEACHING_LABELS[detail.data.teaching.status] || detail.data.teaching.status} · Xác nhận:{' '}
                      {formatVnDateTime(detail.data.teaching.confirmedAt)}
                    </p>
                    {detail.data.teaching.endedAt && (
                      <p>
                        Kết thúc: {formatVnDateTime(detail.data.teaching.endedAt)} · Bởi:{' '}
                        {detail.data.teaching.endedByName || detail.data.teaching.endedBy}
                      </p>
                    )}
                  </div>
                )}

                {(detail.data.cases.length > 0 || detail.data.refunds.length > 0) && (
                  <div className="admin-impact-box">
                    <strong>Liên kết xử lý</strong>
                    {detail.data.cases.map((c) => (
                      <p key={c.id}>
                        Vụ việc <code>{c.incidentId}</code> · {c.status}{c.decision ? ` (${c.decision})` : ''}
                      </p>
                    ))}
                    {detail.data.refunds.map((r) => (
                      <p key={r.id}>
                        Bồi hoàn <code>{r.id}</code> · {r.status}{r.ledgerEntryId ? ` · Bút toán ${r.ledgerEntryId}` : ''}
                      </p>
                    ))}
                  </div>
                )}

                <div className="admin-stack">
                  <div className="dashboard-card__heading">
                    <h3>Bút toán Token</h3>
                    {!detail.data.ledgerRestricted && (
                      <Link
                        className="text-link"
                        to={`/admin/tokens?tab=ledger&q=${encodeURIComponent(detail.data.connection.id)}`}
                      >
                        Mở ở sổ Token
                      </Link>
                    )}
                  </div>
                  {detail.data.ledgerRestricted ? (
                    <p className="muted">Ẩn do thiếu quyền <code>tokens</code>.</p>
                  ) : detail.data.ledger.length === 0 ? (
                    <p className="muted">Chưa phát sinh bút toán Token.</p>
                  ) : (
                    <div className="admin-timeline">
                      {detail.data.ledger.map((entry) => (
                        <div key={entry.id} className="admin-timeline__item">
                          <strong>{LEDGER_LABELS[entry.type] || entry.type}</strong>
                          <small className="muted">{formatVnDateTime(entry.createdAt)} · <code>{entry.id}</code></small>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}

export default AdminConnectionsPage
