import ActionMenu from '../../components/ActionMenu.jsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { formatAdminDateTime } from '../../utils/adminFormat.js'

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
  { value: 'account', label: 'Tài khoản người dùng' },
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

function formatJson(value) {
  if (value === null || value === undefined) return 'Không có dữ liệu'
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}
const ACTION_LABELS = Object.freeze({
  create: 'Tạo mới', update: 'Cập nhật', edit: 'Chỉnh sửa', delete: 'Xóa',
  soft_delete: 'Xóa', restore: 'Khôi phục', soft_delete_role: 'Xóa vai trò', restore_role: 'Khôi phục vai trò',
  disable_account: 'Khóa tài khoản', enable_account: 'Mở khóa tài khoản',
  assign: 'Nhận xử lý', claim: 'Nhận xử lý', unclaim: 'Bỏ nhận xử lý', reply: 'Trả lời',
  finish: 'Hoàn thành', close: 'Đóng yêu cầu', publish: 'Công bố', retire: 'Ngừng áp dụng',
  approve: 'Phê duyệt', reject: 'Từ chối', execute: 'Thực thi bồi hoàn', decide: 'Kết luận',
  reverse: 'Đảo quyết định', merge: 'Gộp vụ việc', create_appeal: 'Tạo khiếu nại',
  request_supplement: 'Yêu cầu bổ sung', escalate_to_case: 'Chuyển thành vụ việc',
  review_image: 'Duyệt ảnh', retry_ocr: 'Kiểm tra lại ảnh', moderate: 'Kiểm duyệt',
  create_draft: 'Tạo bản nháp', update_draft: 'Sửa bản nháp',
  confirm_payment: 'Xác nhận thanh toán', review_payment: 'Kiểm tra thanh toán',
  sandbox_confirm_payment: 'Xác nhận thanh toán giả lập',
  verification_approved: 'Duyệt hồ sơ', verification_rejected: 'Từ chối hồ sơ',
  verification_pending: 'Chờ duyệt hồ sơ', verification_in_review: 'Đang xét hồ sơ',
  verification_supplement_required: 'Yêu cầu bổ sung hồ sơ', verification_decided: 'Kết luận hồ sơ',
  verification_verified: 'Duyệt hồ sơ', verification_supplement: 'Yêu cầu bổ sung hồ sơ',
  'status:published': 'Công bố bài đăng', 'status:hidden': 'Ẩn bài đăng',
  'status:pending': 'Chờ duyệt bài đăng', 'status:rejected': 'Từ chối bài đăng',
  'status:draft': 'Lưu bài nháp', 'status:changes_requested': 'Yêu cầu sửa bài đăng',
})
const actionLabel = (value) => ACTION_LABELS[value] || 'Thao tác khác'
const targetLabel = (value) => TARGET_TYPE_LABELS[value] || 'Đối tượng khác'

function AuditDateFilter({ id, label, value, onChange }) {
  const initial = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const [text, setText] = useState(initial ? initial[3] + '/' + initial[2] + '/' + initial[1] : value)
  function commit(event) {
    const input = event.currentTarget
    if (!text.trim()) { input.setCustomValidity(''); onChange(''); return }
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text)
    const iso = match ? match[3] + '-' + match[2] + '-' + match[1] : ''
    const date = new Date(iso + 'T00:00:00Z')
    const valid = match && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso
    input.setCustomValidity(valid ? '' : 'Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.')
    if (valid) onChange(iso)
    else input.reportValidity()
  }
  return <div className="form-field">
    <label htmlFor={id}>{label}</label>
    <input id={id} type="text" inputMode="numeric" placeholder="dd/mm/yyyy" maxLength={10}
      value={text} onChange={event => { event.target.setCustomValidity(''); setText(event.target.value) }}
      onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') commit(event) }} />
  </div>
}


function AdminAuditPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [selected, setSelected] = useState(null)
  const loadMoreAbortRef = useRef(null)
  const detailRef = useRef(null)
  const returnFocusRef = useRef(null)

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
    queryKey: '',
    loading: true,
    loadingMore: false,
    error: '',
    items: [],
    total: 0,
    nextCursor: null,
  })

  const [pageState, setPageState] = useState({ queryKey: '', index: 0 })
  const currentPage = pageState.queryKey === queryKey ? pageState.index : 0
  const matchingQuery = state.queryKey === queryKey
  const visibleItems = matchingQuery ? state.items.slice(currentPage * 20, (currentPage + 1) * 20) : []

  useEffect(() => {
    if (!selected) return undefined
    const returnFocus = returnFocusRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    detailRef.current?.focus()
    function onKeyDown(event) {
      if (event.key === 'Escape') setSelected(null)
      if (event.key === 'Tab') {
        const controls = detailRef.current?.querySelectorAll('button:not([disabled]), summary')
        const first = controls?.[0]
        const last = controls?.[controls.length - 1]
        if (event.shiftKey && (document.activeElement === first || document.activeElement === detailRef.current)) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      returnFocus?.focus()
    }
  }, [selected])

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

        setPageState({ queryKey, index: 0 })
        setState({
          queryKey,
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
    setSelected(null)
    setPageState({ queryKey: '', index: 0 })
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value && value !== 'all') next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const loadMore = async () => {
    if (!state.nextCursor || state.loadingMore) return false
    loadMoreAbortRef.current?.abort()
    const controller = new AbortController()
    loadMoreAbortRef.current = controller
    setState((cur) => ({ ...cur, loadingMore: true, error: '' }))
    try {
      const payload = await apiRequest(
        `/api/admin/audit?${queryKey}&cursor=${encodeURIComponent(state.nextCursor)}`,
        { signal: controller.signal, headers: user ? { 'x-active-role': user.role } : {} },
      )
      if (controller.signal.aborted) return false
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
      return true
    } catch (error) {
      if (controller.signal.aborted) return
      setState((cur) => ({
        ...cur,
        loadingMore: false,
        error: error.message || 'Không thể tải thêm nhật ký.',
      }))
    }
  }

  async function nextPage() {
    setSelected(null)
    if (state.items.length > (currentPage + 1) * 20 || await loadMore()) {
      setPageState({ queryKey, index: currentPage + 1 })
    }
  }

  const loading = state.loading || (!matchingQuery && !state.error)
  const hasNext = state.items.length > (currentPage + 1) * 20 || Boolean(state.nextCursor)

  return (
    <section className="admin-stack admin-audit">
      <article className="dashboard-card">
        <div className="dashboard-card__heading">
          <div><h2>Nhật ký quản trị</h2><p className="muted">Theo dõi thao tác và thay đổi trong hệ thống.</p></div>
          <span className="neutral-status">{state.total} bản ghi</span>
        </div>
        <div className="admin-audit-filters">
          <div className="form-field">
            <label htmlFor="audit-target-type">Đối tượng</label>
            <select id="audit-target-type" value={targetType} onChange={event => updateParams({ targetType: event.target.value })}>
              {TARGET_TYPE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          <AuditDateFilter key={'from:' + fromDate} id="audit-from" label="Từ ngày" value={fromDate} onChange={value => updateParams({ from: value })} />
          <AuditDateFilter key={'to:' + toDate} id="audit-to" label="Đến ngày" value={toDate} onChange={value => updateParams({ to: value })} />
          <div className="form-field">
            <label htmlFor="audit-search">Tìm kiếm</label>
            <input id="audit-search" type="search" value={queryText}
              onChange={event => updateParams({ q: event.target.value })} placeholder="Tìm theo lý do, từ khóa…" />
          </div>
        </div>
        <details className="admin-audit-advanced">
          <summary>Nâng cao</summary>
          <div className="admin-audit-advanced__fields">
            <div className="form-field">
              <label htmlFor="audit-action">Thao tác</label>
              <select id="audit-action" value={actionFilter} onChange={event => updateParams({ action: event.target.value })}>
                <option value="">Tất cả thao tác</option>
                {actionFilter && !ACTION_LABELS[actionFilter] && <option value={actionFilter}>Thao tác đang lọc</option>}
                {Object.entries(ACTION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="audit-actor-id">Người thực hiện cụ thể</label>
              <input id="audit-actor-id" value={actorIdFilter} onChange={event => updateParams({ actorId: event.target.value })} placeholder="Nhập định danh người thực hiện" />
            </div>
            <div className="form-field">
              <label htmlFor="audit-target-id">Đối tượng cụ thể</label>
              <input id="audit-target-id" value={targetIdFilter} onChange={event => updateParams({ targetId: event.target.value })} placeholder="Nhập định danh đối tượng" />
            </div>
          </div>
          <button type="button" className="button button--outline button--small" onClick={() => updateParams({
            targetType: 'all', action: '', actorId: '', targetId: '', from: '', to: '', q: '',
          })}>Xóa bộ lọc</button>
        </details>
      </article>

      <article className="dashboard-card admin-audit-list">
        <div className="dashboard-card__heading">
          <h2>Lịch sử thao tác</h2><span className="muted">20 dòng mỗi trang</span>
        </div>
        {state.error && <p className="form-message form-message--error" role="alert">{state.error}</p>}
        {loading ? <p role="status">Đang tải nhật ký quản trị…</p> : visibleItems.length === 0 ? (
          <div className="empty-state">Không có nhật ký khớp bộ lọc hiện tại.</div>
        ) : (
          <div className="offers-table-wrap">
            <table className="offers-table mobile-cards admin-audit-table">
              <colgroup><col className="audit-col-time" /><col className="audit-col-actor" /><col className="audit-col-target" /><col className="audit-col-action" /><col /><col className="audit-col-view" /></colgroup>
              <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Đối tượng</th><th>Thao tác</th><th>Lý do</th><th>Xem</th></tr></thead>
              <tbody>
                {visibleItems.map(item => (
                  <tr key={item._id} className={selected?._id === item._id ? 'is-selected' : undefined} data-openable="true" tabIndex={0} aria-label="Xem chi tiết" onClick={event => { if (!event.target.closest('button, a, input, select, textarea, summary')) (event => { returnFocusRef.current = event.currentTarget; setSelected(item) })(event) }} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); (event => { returnFocusRef.current = event.currentTarget; setSelected(item) })(event) } }}>
                    <td data-label="Thời gian"><time dateTime={item.createdAt ?? undefined}>{formatAdminDateTime(item.createdAt)}</time></td>
                    <td data-label="Người thực hiện"><strong>{item.actorName || 'Quản trị viên'}</strong></td>
                    <td data-label="Đối tượng">{targetLabel(item.targetType)}</td>
                    <td data-label="Thao tác">{actionLabel(item.action)}</td>
                    <td data-label="Lý do">{item.reason || 'Không có lý do bổ sung'}</td>
                    <td data-label="Xem"><ActionMenu label="Thao tác"><button type="button" className="button button--outline button--small"
                      aria-label={'Xem chi tiết thao tác ' + actionLabel(item.action)}
                      onClick={event => { returnFocusRef.current = event.currentTarget; setSelected(item) }}>Xem</button></ActionMenu></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loading && state.total > 0 && (
          <nav className="admin-audit-pagination" aria-label="Phân trang nhật ký">
            <span>{visibleItems.length ? currentPage * 20 + 1 : 0}–{currentPage * 20 + visibleItems.length} / {state.total} bản ghi</span>
            <div className="admin-actions-row">
              <button type="button" className="button button--outline button--small" disabled={currentPage === 0 || state.loadingMore}
                onClick={() => { setSelected(null); setPageState({ queryKey, index: currentPage - 1 }) }}>Trang trước</button>
              <span aria-current="page">Trang {currentPage + 1} / {Math.max(1, Math.ceil(state.total / 20))}</span>
              <button type="button" className="button button--outline button--small" disabled={!hasNext || state.loadingMore}
                onClick={nextPage}>{state.loadingMore ? 'Đang tải…' : 'Trang sau'}</button>
            </div>
          </nav>
        )}
      </article>

      {selected && (
        <div className="admin-audit-drawer">
          <button type="button" className="admin-audit-backdrop" aria-label="Đóng chi tiết nhật ký" tabIndex={-1} onClick={() => setSelected(null)} />
          <aside className="admin-audit-detail" role="dialog" aria-modal="true" aria-labelledby="audit-detail-title" tabIndex={-1} ref={detailRef}>
            <div className="dashboard-card__heading">
              <div><span className="eyebrow">Nhật ký quản trị</span><h2 id="audit-detail-title">Chi tiết thao tác</h2></div>
              <button type="button" className="button button--outline button--small" onClick={() => setSelected(null)}>Đóng</button>
            </div>
            <dl className="admin-audit-meta">
              <div><dt>Thời gian</dt><dd>{formatAdminDateTime(selected.createdAt)}</dd></div>
              <div><dt>Người thực hiện</dt><dd>{selected.actorName || 'Quản trị viên'}</dd></div>
              <div><dt>Đối tượng</dt><dd>{targetLabel(selected.targetType)}</dd></div>
              <div><dt>Thao tác</dt><dd>{actionLabel(selected.action)}</dd></div>
              <div><dt>Lý do</dt><dd>{selected.reason || 'Không có lý do bổ sung'}</dd></div>
            </dl>
            <details className="admin-audit-identifiers" open>
              <summary>Thông tin định danh</summary>
              <dl className="admin-audit-meta">
                <div><dt>Mã nhật ký</dt><dd><code>{selected._id}</code></dd></div>
                <div><dt>Mã người thực hiện</dt><dd><code>{selected.actorId || '—'}</code></dd></div>
                <div><dt>Mã đối tượng</dt><dd><code>{selected.targetId || '—'}</code></dd></div>
                <div><dt>Mã thao tác</dt><dd><code>{selected.action}</code></dd></div>
                <div><dt>Mã liên kết</dt><dd><code>{selected.referenceId || '—'}</code></dd></div>
                <div><dt>Nguồn dữ liệu</dt><dd><code>{selected.source || '—'}</code></dd></div>
              </dl>
            </details>
            <section><h3>Trạng thái trước</h3><pre className="admin-audit-pre">{formatJson(selected.before)}</pre></section>
            <section><h3>Trạng thái sau</h3><pre className="admin-audit-pre">{formatJson(selected.after)}</pre></section>
          </aside>
        </div>
      )}
    </section>
  )
}

export default AdminAuditPage
