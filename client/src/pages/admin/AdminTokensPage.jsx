import { formatAdminReference } from '../../utils/adminFormat.js'
import { formatAdminDateTime as formatVnDateTime } from '../../utils/adminFormat.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { formatVnd } from '../../utils/tutorFormat.js'
import TokenPricingPanel from './TokenPricingPanel.jsx'

const TABS = [
  { key: 'payments', label: 'Đơn mua Token' },
  { key: 'ledger', label: 'Sổ bút toán' },
]

const PAYMENT_STATUS_LABELS = Object.freeze({
  pending: 'Chờ thanh toán',
  reconciling: 'Chờ đối soát',
  review: 'Cần kiểm tra',
  paid: 'Đã ghi có',
  cancelled: 'Đã hủy',
  expired: 'Đã hết hạn',
  failed: 'Thanh toán thất bại',
})

const LEDGER_TYPE_LABELS = Object.freeze({
  purchase: 'Mua gói (+2)',
  hold: 'Tạm giữ (-1)',
  release: 'Trả giữ (+1)',
  consume: 'Đã dùng (-1)',
  refund: 'Bồi hoàn (+1)',
})


function PaymentReview({ order, onClose, onSaved }) {
  const { mutate } = useAuth()
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [amount, setAmount] = useState('')
  const mismatch = amount && Number(amount) !== order.amount
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const result = await mutate('/api/admin/tokens/payments/' + encodeURIComponent(order.id) + '/confirm', {
        transferId: form.get('transferId'), amount: Number(amount), reference: form.get('reference'),
        verified: form.has('verified'),
      })
      onSaved(result)
    } catch (err) {
      setError(Object.values(err.fields ?? {}).join(' ') || err.message)
      setBusy(false)
    }
  }

  return <dialog className="payment-review dashboard-card" ref={dialog} aria-labelledby="review-payment"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <form className="admin-stack" onSubmit={submit}>
      <h2 id="review-payment">Đối soát chuyển khoản</h2>
      <div><strong>{order.tutorName || order.tutorId}</strong> · {formatVnd(order.amount)} · {order.quantity} Token
        <div>Mã đơn <strong>{order.id}</strong></div>
      </div>
      <label className="form-field">Mã giao dịch ngân hàng
        <input required name="transferId" maxLength={128} autoComplete="off" />
      </label>
      <label className="form-field">Mã đơn trên sao kê
        <input required name="reference" maxLength={100} autoComplete="off" />
      </label>
      <label className="form-field">Số tiền thực nhận (VND)
        <input type="number" inputMode="numeric" required min="1" step="1" name="amount" value={amount}
          onChange={e => setAmount(e.target.value)} />
      </label>
      {mismatch && <p role="status">Số tiền không khớp. Chỉ ghi nhận để kiểm tra, không cộng Token.</p>}
      <label><input type="checkbox" name="verified" required /> Tôi đã kiểm tra giao dịch ghi có trên sao kê ngân hàng.</label>
      {error && <p role="alert">{error}</p>}
      <div className="account-form__actions">
        <button type="button" className="button button--outline" disabled={busy} onClick={onClose}>Hủy</button>
        <button type="submit" className="button button--primary" disabled={busy}>
          {busy ? 'Đang ghi nhận…' : mismatch ? 'Chuyển kiểm tra' : 'Xác nhận cộng Token'}
        </button>
      </div>
    </form>
  </dialog>
}

function AdminTokensPage() {
  const { user } = useAuth()
  const [review, setReview] = useState(null)
  const [notice, setNotice] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)

  const rawTab = searchParams.get('tab') || 'payments'
  const activeTab = TABS.some((t) => t.key === rawTab) ? rawTab : 'payments'
  const rawMonth = searchParams.get('month') || ''
  const monthFilter = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth) ? rawMonth : ''
  const queryText = searchParams.get('q') || ''
  const paymentStatus = searchParams.get('status') || 'all'
  const ledgerType = searchParams.get('type') || 'all'

  const [state, setState] = useState({
    loading: true,
    loadingMore: false,
    error: '',
    items: [],
    total: 0,
    nextCursor: null,
    summary: null,
    counts: null,
    integrationStatus: null,
  })

  const buildQuery = useCallback((cursor = '') => {
    const params = new URLSearchParams()
    if (monthFilter) params.set('month', monthFilter)
    if (queryText.trim()) params.set('q', queryText.trim())
    if (activeTab === 'payments' && paymentStatus !== 'all') {
      params.set('status', paymentStatus)
    }
    if (activeTab === 'ledger' && ledgerType !== 'all') {
      params.set('type', ledgerType)
    }
    if (cursor) params.set('cursor', cursor)
    return params.toString()
  }, [activeTab, monthFilter, queryText, paymentStatus, ledgerType])

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((cur) => ({ ...cur, loading: true, error: '' }))
      try {
        const endpoint = activeTab === 'ledger' ? '/api/admin/tokens/ledger' : '/api/admin/tokens/payments'
        const qs = buildQuery()
        const payload = await apiRequest(`${endpoint}${qs ? `?${qs}` : ''}`, {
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
          summary: payload.summary ?? null,
          counts: payload.counts ?? null,
          integrationStatus: payload.integrationStatus ?? null,
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((cur) => ({
          ...cur,
          loading: false,
          loadingMore: false,
          error: error.message || 'Không thể tải dữ liệu Token.',
        }))
      }
    }, 120)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [activeTab, buildQuery, reloadCount, user])

  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value && value !== 'all' && !(key === 'tab' && value === 'payments')) {
        next.set(key, value)
      } else {
        next.delete(key)
      }
    }
    setSearchParams(next, { replace: true })
  }

  const refresh = () => setReloadCount((c) => c + 1)

  const loadMore = async () => {
    if (!state.nextCursor || state.loadingMore) return
    setState((cur) => ({ ...cur, loadingMore: true }))
    try {
      const endpoint = activeTab === 'ledger' ? '/api/admin/tokens/ledger' : '/api/admin/tokens/payments'
      const payload = await apiRequest(`${endpoint}?${buildQuery(state.nextCursor)}`, {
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
        error: error.message || 'Không thể tải thêm dữ liệu.',
      }))
    }
  }

  return (
    <div className="admin-stack">
      <TokenPricingPanel />
      {review && <PaymentReview order={review} onClose={() => setReview(null)} onSaved={({ code, status }) => {
        setNotice('Đơn ' + code + (status === 'paid' ? ' đã ghi có 2 Token.' : ' cần kiểm tra. Chưa cộng Token.'))
        setReview(null)
        refresh()
      }} />}
      {notice && <div role="status">{notice}</div>}
      <div className="admin-tabs-bar">
        <div className="admin-tabs" role="tablist" aria-label="Phân mục Thanh toán và Token">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              className={`admin-tab${activeTab === tab.key ? ' is-active' : ''}`}
              onClick={() => updateParams({ tab: tab.key, status: 'all', type: 'all' })}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {activeTab === 'payments' && state.integrationStatus && (
          <span className="admin-badge">
            {state.integrationStatus.reconciliationConfigured ? 'Đối soát tự động' : 'Đối soát thủ công'}
          </span>
        )}
      </div>

      {activeTab === 'payments' && state.summary && (
        <div className="admin-stats-compact">
          <article className="dashboard-card">
            <span className="muted">Doanh thu đã ghi có</span>
            <strong>{formatVnd(state.summary.paidAmountVnd)}</strong>
          </article>
          <article className="dashboard-card">
            <span className="muted">Đơn thành công</span>
            <strong>{state.summary.paidOrders}</strong>
          </article>
          <article className="dashboard-card">
            <span className="muted">Cần kiểm tra</span>
            <strong>{state.summary.reviewOrders}</strong>
          </article>
          <article className="dashboard-card">
            <span className="muted">Chờ đối soát / TT</span>
            <strong>{state.summary.reconcilingOrders + state.summary.pendingOrders}</strong>
          </article>
        </div>
      )}

      <article className="dashboard-card admin-stack">
        <div className="admin-filters">
          <label className="form-field">
            <span>Tìm mã giao dịch, kết nối, gia sư</span>
            <input
              type="search"
              value={queryText}
              onChange={(e) => updateParams({ q: e.target.value })}
              placeholder={activeTab === 'payments' ? 'Mã đơn EC..., mã chuyển khoản, gia sư' : 'Mã tham chiếu, vụ việc, gia sư'}
            />
          </label>
          <label className="form-field">
            <span>Tháng (giờ Việt Nam)</span>
            <div className="admin-actions-row">
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => updateParams({ month: e.target.value })}
              />
              {monthFilter && (
                <button
                  type="button"
                  className="button button--outline button--small"
                  onClick={() => updateParams({ month: '' })}
                >
                  Xóa tháng
                </button>
              )}
            </div>
          </label>
          {activeTab === 'payments' ? (
            <label className="form-field">
              <span>Trạng thái đơn</span>
              <select
                value={paymentStatus}
                onChange={(e) => updateParams({ status: e.target.value })}
              >
                <option value="all">Tất cả trạng thái</option>
                {Object.entries(PAYMENT_STATUS_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className="form-field">
              <span>Loại bút toán</span>
              <select
                value={ledgerType}
                onChange={(e) => updateParams({ type: e.target.value })}
              >
                <option value="all">Tất cả ({state.counts?.total ?? 0})</option>
                {Object.entries(LEDGER_TYPE_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label} ({state.counts?.[val] ?? 0})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {state.error ? (
          <div className="form-message form-message--error" role="alert">
            <span>{state.error}</span>{' '}
            <button type="button" className="button button--outline button--small" onClick={refresh}>
              Thử lại
            </button>
          </div>
        ) : state.loading ? (
          <p role="status">Đang tải dữ liệu…</p>
        ) : state.items.length === 0 ? (
          <p className="empty-state">Không có dữ liệu phù hợp bộ lọc.</p>
        ) : activeTab === 'payments' ? (
          <>
            <div className="offers-table-wrap">
              <table className="offers-table mobile-cards">
                <thead>
                  <tr>
                    <th>Mã đơn</th>
                    <th>Gia sư</th>
                    <th>Số tiền / Token</th>
                    <th>Mã giao dịch ngân hàng</th>
                    <th>Trạng thái</th>
                    <th>Thời gian cập nhật</th>
                  </tr>
                </thead>
                <tbody>
                  {state.items.map((item) => (
                    <tr key={item.id}>
                      <td data-label="Mã đơn"><code>{formatAdminReference(item.id)}</code>{item.sandbox && <div className="admin-badge">Sandbox · Giả lập</div>}
                        {item.provider === 'payos' && <div className="admin-badge">PayOS</div>}
                        {item.provider === 'free' && <div className="admin-badge">Miễn phí · 0đ</div>}
                      </td>
                      <td data-label="Gia sư">
                        <strong>{item.tutorName || item.tutorId}</strong>
                        <div><code>{formatAdminReference(item.tutorId)}</code></div>
                      </td>
                      <td data-label="Số tiền / Token">{formatVnd(item.amount)} · {item.quantity} Token
                        {item.status === 'review' && item.receivedAmount != null &&
                          <div>Thực nhận {formatVnd(item.receivedAmount)}</div>}
                      </td>
                      <td data-label="Mã giao dịch ngân hàng">{item.transferId ? <code>{item.transferId}</code> : '—'}</td>
                      <td data-label="Trạng thái">
                        <span className={`admin-badge admin-badge--${item.status === 'paid' ? 'published' : item.status === 'review' ? 'rejected' : 'pending'}`}>
                          {PAYMENT_STATUS_LABELS[item.status] || item.status}
                        </span>
                        {!item.sandbox && !['payos', 'free'].includes(item.provider) && ['pending', 'reconciling', 'review'].includes(item.status) && (
                          <div className="payment-review-action"><button type="button" className="button button--outline button--small"
                            onClick={() => { setNotice(''); setReview(item) }}>Đối soát</button></div>
                        )}
                      </td>
                      <td data-label="Thời gian cập nhật">{formatVnDateTime(item.updatedAt ?? item.createdAt)}</td>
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
        ) : (
          <>
            <div className="offers-table-wrap">
              <table className="offers-table mobile-cards">
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Loại bút toán</th>
                    <th>Mã tham chiếu</th>
                    <th>Gia sư</th>
                    <th>Phụ huynh</th>
                    <th>Vụ việc</th>
                  </tr>
                </thead>
                <tbody>
                  {state.items.map((entry) => (
                    <tr key={entry.id}>
                      <td data-label="Thời gian">{formatVnDateTime(entry.createdAt)}</td>
                      <td data-label="Loại bút toán">
                        <span className="admin-badge">
                          {LEDGER_TYPE_LABELS[entry.type] || entry.type}
                        </span>
                      </td>
                      <td data-label="Mã tham chiếu"><code>{formatAdminReference(entry.reference)}</code></td>
                      <td data-label="Gia sư">{entry.tutorName || entry.tutorId}</td>
                      <td data-label="Phụ huynh">{entry.parentId ? (entry.parentName || entry.parentId) : '—'}</td>
                      <td data-label="Vụ việc">{entry.caseId ? <code>{formatAdminReference(entry.caseId)}</code> : '—'}</td>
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
    </div>
  )
}

export default AdminTokensPage
