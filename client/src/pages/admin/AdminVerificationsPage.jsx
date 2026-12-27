import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { formatVnd } from '../../utils/tutorFormat.js'

const TABS = [
  { key: 'pending', label: 'Chờ duyệt' },
  { key: 'in_review', label: 'Đang xử lý' },
  { key: 'supplement', label: 'Cần bổ sung' },
  { key: 'verified', label: 'Đã duyệt' },
  { key: 'rejected', label: 'Từ chối' },
]

const STATUS_LABELS = Object.freeze({
  pending: 'Chờ duyệt',
  in_review: 'Đang xử lý',
  supplement: 'Cần bổ sung',
  verified: 'Đã duyệt',
  rejected: 'Từ chối',
})

const DOC_KIND_LABELS = Object.freeze({
  identity: 'CCCD',
  portrait: 'Ảnh chân dung',
  cv: 'CV',
  student: 'Thẻ sinh viên',
  degree: 'Bằng cấp',
  certificate: 'Chứng chỉ',
})

const CHOICE_OPTIONS = [
  { value: 'verified', label: 'Đạt' },
  { value: 'supplement', label: 'Cần bổ sung' },
  { value: 'rejected', label: 'Từ chối' },
]

function formatVnDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function formatApiError(error, fallback) {
  if (!error) return fallback
  const details = error.fields && typeof error.fields === 'object'
    ? Object.values(error.fields).filter((val) => typeof val === 'string' && val.trim())
    : []
  if (details.length > 0) return `${error.message || fallback} (${details[0]})`
  return error.message || fallback
}

function buildDecisionDraft(record) {
  const docChoices = {}
  for (const doc of record?.documents || []) {
    const initialStatus = ['verified', 'supplement', 'rejected'].includes(doc.status) ? doc.status : ''
    docChoices[doc.id] = { status: initialStatus, reason: doc.reason || '' }
  }
  return {
    docChoices,
    overallStatus: '',
    overallReason: '',
  }
}

function DocumentReviewSection({ title, docs, editable, docChoices, onChangeChoice }) {
  if (!docs.length) return null
  return (
    <div className="admin-stack">
      <h3>{title}</h3>
      {docs.map((doc) => {
        const choice = docChoices[doc.id] || { status: '', reason: '' }
        const badgeKey = ['verified', 'supplement', 'rejected'].includes(doc.status) ? doc.status : 'pending'
        return (
          <div key={doc.id} className="admin-impact-box">
            <div className="admin-tabs-bar">
              <strong>{DOC_KIND_LABELS[doc.kind] || doc.kind}</strong>
              <div className="admin-actions-row">
                <span className={`admin-badge admin-badge--${badgeKey === 'verified' ? 'published' : badgeKey === 'supplement' ? 'pending_supplement' : badgeKey === 'rejected' ? 'rejected' : 'pending'}`}>
                  {STATUS_LABELS[badgeKey] || 'Chờ xét'}
                </span>
                {doc.downloadUrl && (
                  <a className="button button--outline button--small" href={doc.downloadUrl} download>
                    Tải bản gốc
                  </a>
                )}
              </div>
            </div>
            {editable ? (
              <div className="account-form__grid">
                <label className="form-field">
                  <span>Kết quả</span>
                  <select
                    required
                    value={choice.status}
                    onChange={(e) => onChangeChoice(doc.id, { status: e.target.value, reason: e.target.value === 'verified' ? '' : choice.reason })}
                  >
                    <option value="">Chọn kết quả</option>
                    {CHOICE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </label>
                {choice.status && choice.status !== 'verified' && (
                  <label className="form-field">
                    <span>Lý do *</span>
                    <input
                      required
                      maxLength={1000}
                      value={choice.reason}
                      onChange={(e) => onChangeChoice(doc.id, { ...choice, reason: e.target.value })}
                    />
                  </label>
                )}
              </div>
            ) : (
              doc.reason && <div className="muted">Lý do: {doc.reason}</div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function AdminVerificationsPage() {
  const { user, mutate } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState(null)

  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState({ loading: false, error: '', record: null, history: [] })
  const [draft, setDraft] = useState({ docChoices: {}, overallStatus: '', overallReason: '' })
  const [decisionError, setDecisionError] = useState('')

  const rawTab = searchParams.get('status') || 'pending'
  const activeTab = TABS.some((t) => t.key === rawTab) ? rawTab : 'pending'
  const queryText = searchParams.get('q') || ''
  const mineOnly = activeTab === 'in_review' && searchParams.get('mine') === 'true'

  const [state, setState] = useState({
    loading: true,
    loadingMore: false,
    error: '',
    items: [],
    total: 0,
    nextCursor: null,
    counts: { pending: 0, in_review: 0, supplement: 0, verified: 0, rejected: 0, total: 0 },
  })

  const buildQuery = useCallback((cursor = '') => {
    const params = new URLSearchParams({ status: activeTab })
    if (queryText.trim()) params.set('q', queryText.trim())
    if (mineOnly) params.set('mine', 'true')
    if (cursor) params.set('cursor', cursor)
    return params.toString()
  }, [activeTab, queryText, mineOnly])

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((cur) => ({ ...cur, loading: true, error: '' }))
      try {
        const payload = await apiRequest(`/api/admin/verifications?${buildQuery()}`, {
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
          counts: payload.counts ?? { pending: 0, in_review: 0, supplement: 0, verified: 0, rejected: 0, total: 0 },
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((cur) => ({
          ...cur,
          loading: false,
          loadingMore: false,
          error: error.message || 'Không thể tải hàng chờ xác minh.',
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
      if (value && !(key === 'status' && value === 'pending')) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const refresh = () => setReloadCount((c) => c + 1)

  const loadMore = async () => {
    if (!state.nextCursor || state.loadingMore) return
    setState((cur) => ({ ...cur, loadingMore: true }))
    try {
      const payload = await apiRequest(`/api/admin/verifications?${buildQuery(state.nextCursor)}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setState((cur) => ({
        ...cur,
        loadingMore: false,
        items: [...cur.items, ...(payload.items ?? [])],
        total: payload.total ?? cur.total,
        nextCursor: payload.nextCursor ?? null,
        counts: payload.counts ?? cur.counts,
      }))
    } catch (error) {
      setState((cur) => ({
        ...cur,
        loadingMore: false,
        error: error.message || 'Không thể tải thêm hồ sơ.',
      }))
    }
  }

  const loadDetail = useCallback(async (id) => {
    if (!id) return
    setSelectedId(id)
    setDecisionError('')
    setDetail((cur) => ({ ...cur, loading: true, error: '' }))
    try {
      const payload = await apiRequest(`/api/admin/verifications/${encodeURIComponent(id)}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setDetail({
        loading: false,
        error: '',
        record: payload.record,
        history: payload.history ?? [],
      })
      setDraft(buildDecisionDraft(payload.record))
    } catch (error) {
      setDetail((cur) => ({
        ...cur,
        loading: false,
        error: error.message || 'Không thể tải chi tiết hồ sơ.',
      }))
    }
  }, [user])

  const handleClaimToggle = async (action) => {
    const record = detail.record
    if (!record || busy) return
    setBusy(true)
    setDecisionError('')
    setActionMessage(null)
    try {
      const res = await mutate(`/api/admin/verifications/${encodeURIComponent(record.id)}/${action}`, {
        version: record.version,
      })
      setDetail({
        loading: false,
        error: '',
        record: res.record,
        history: res.history ?? [],
      })
      setActionMessage({
        kind: 'success',
        text: action === 'claim' ? `Đã nhận xử lý hồ sơ ${record.name}.` : `Đã trả hồ sơ ${record.name} về hàng chờ.`,
      })
      refresh()
    } catch (error) {
      setDecisionError(formatApiError(error, 'Không thể cập nhật trạng thái nhận xử lý.'))
    } finally {
      setBusy(false)
    }
  }

  const handleSubmitDecision = async (event) => {
    event.preventDefault()
    const record = detail.record
    if (!record || busy) return
    setBusy(true)
    setDecisionError('')
    setActionMessage(null)

    const documents = (record.documents || []).map((doc) => {
      const choice = draft.docChoices[doc.id] || { status: '', reason: '' }
      return {
        id: doc.id,
        status: choice.status,
        reason: choice.status === 'verified' ? '' : choice.reason.trim(),
      }
    })

    try {
      const res = await mutate(`/api/admin/verifications/${encodeURIComponent(record.id)}/decision`, {
        version: record.version,
        status: draft.overallStatus,
        reason: draft.overallStatus === 'verified' ? '' : draft.overallReason.trim(),
        documents,
      })
      setDetail({
        loading: false,
        error: '',
        record: res.record,
        history: res.history ?? [],
      })
      setActionMessage({
        kind: 'success',
        text: `Đã lưu kết luận ${STATUS_LABELS[res.record.status] || res.record.status} cho ${res.record.name} (v${res.record.version}).`,
      })
      refresh()
    } catch (error) {
      setDecisionError(formatApiError(error, 'Không thể lưu quyết định duyệt hồ sơ.'))
    } finally {
      setBusy(false)
    }
  }

  const record = detail.record
  const isPending = record?.status === 'pending'
  const lockedByOther = Boolean(isPending && record?.assigneeId && record.assigneeId !== user?.id)
  const requiredDocs = (record?.documents || []).filter((doc) => doc.group === 'required')
  const missing = ['identity', 'portrait', 'cv'].filter(kind => !requiredDocs.some(doc => doc.kind === kind))
  const optionalDocs = (record?.documents || []).filter((doc) => doc.group === 'optional')

  return (
    <div className="admin-stack">
      <div className="admin-tabs" role="tablist" aria-label="Trạng thái hồ sơ xác minh">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`admin-tab${activeTab === tab.key ? ' is-active' : ''}`}
            onClick={() => updateParams({ status: tab.key, mine: '' })}
          >
            {tab.label} ({state.counts[tab.key] ?? 0})
          </button>
        ))}
      </div>

      {actionMessage && (
        <div className={`form-message form-message--${actionMessage.kind}`} role="status">
          {actionMessage.text}
        </div>
      )}

      <div className={`admin-split${selectedId ? ' has-selection' : ''}`}>
        <article className="dashboard-card admin-stack">
          <div className="admin-toolbar">
            <label className="form-field">
              <span>Tìm kiếm hồ sơ</span>
              <input
                type="search"
                value={queryText}
                onChange={(e) => updateParams({ q: e.target.value })}
                placeholder="Tên, mã hồ sơ, khu vực"
              />
            </label>
            {activeTab === 'in_review' && (
              <label className="admin-checkbox-inline">
                <input
                  type="checkbox"
                  checked={mineOnly}
                  onChange={(e) => updateParams({ mine: e.target.checked ? 'true' : '' })}
                />
                Hồ sơ tôi nhận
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
            <p role="status">Đang tải danh sách hồ sơ…</p>
          ) : state.items.length === 0 ? (
            <p className="empty-state">Không có hồ sơ nào trong mục {STATUS_LABELS[activeTab]}.</p>
          ) : (
            <>
              <div className="offers-table-wrap">
                <table className="offers-table mobile-cards">
                  <thead>
                    <tr>
                      <th>Gia sư &amp; Mã hồ sơ</th>
                      <th>Phiên bản</th>
                      <th>Tài liệu đạt</th>
                      <th>Thời điểm nộp</th>
                      <th>Người xử lý</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.items.map((item) => (
                      <tr key={item.id} className={selectedId === item.id ? 'is-selected' : ''}>
                        <td data-label="Gia sư &amp; Mã hồ sơ">
                          <strong>{item.name}</strong>
                          <div><code>{item.id}</code></div>
                          {item.location && <small className="muted">{item.location}</small>}
                        </td>
                        <td data-label="Phiên bản">v{item.version}</td>
                        <td data-label="Tài liệu đạt">{item.passedDocs}/{item.totalDocs}</td>
                        <td data-label="Thời điểm nộp">{formatVnDateTime(item.submittedAt)}</td>
                        <td data-label="Người xử lý">{item.assigneeName || item.reviewerName || 'Chưa nhận'}</td>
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
          <aside className="dashboard-card admin-detail-panel admin-stack" aria-label="Chi tiết hồ sơ xác minh">
            <div className="dashboard-card__heading">
              <div>
                <span className="eyebrow">Hồ sơ xác minh {record ? `· v${record.version}` : ''}</span>
                <h2>{record?.name || 'Đang tải…'}</h2>
              </div>
              <button
                type="button"
                className="button button--outline button--small"
                onClick={() => {
                  setSelectedId('')
                  setDetail({ loading: false, error: '', record: null, history: [] })
                }}
              >
                ← Quay lại
              </button>
            </div>

            {detail.loading ? (
              <p role="status">Đang tải hồ sơ…</p>
            ) : detail.error ? (
              <div className="form-message form-message--error" role="alert">
                <span>{detail.error}</span>{' '}
                <button type="button" className="button button--outline button--small" onClick={() => loadDetail(selectedId)}>
                  Thử lại
                </button>
              </div>
            ) : record && (
              <>
                <div className="admin-actions-row">
                  <span className="admin-badge">
                    {STATUS_LABELS[record.tabStatus] || record.status}
                  </span>
                  {isPending && !record.assigneeId && (
                    <button
                      type="button"
                      className="button button--primary button--small"
                      disabled={busy}
                      onClick={() => handleClaimToggle('claim')}
                    >
                      Nhận xử lý
                    </button>
                  )}
                  {isPending && record.assigneeId === user?.id && (
                    <button
                      type="button"
                      className="button button--outline button--small"
                      disabled={busy}
                      onClick={() => handleClaimToggle('unclaim')}
                    >
                      Trả về hàng chờ
                    </button>
                  )}
                </div>

                {lockedByOther && (
                  <div className="form-message form-message--error" role="alert">
                    Hồ sơ đang được {record.assigneeName || record.assigneeId} xử lý.
                  </div>
                )}

                <div className="admin-impact-box">
                  <p><strong>Mã gia sư:</strong> <code>{record.id}</code></p>
                  {record.profile.location && (
                    <p>
                      <strong>Khu vực:</strong> {record.profile.location}
                      {record.profile.ward ? `, ${record.profile.ward}` : ''}
                    </p>
                  )}
                  {(record.profile.degree || record.profile.major || record.profile.institution) && (
                    <p>
                      <strong>Học vấn / Cơ quan:</strong>{' '}
                      {[record.profile.degree, record.profile.major, record.profile.institution].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {record.profile.offers?.length > 0 && (
                    <p>
                      <strong>Bảng giá:</strong>{' '}
                      {record.profile.offers
                        .map((o) => `${o.subject} (${o.level}): ${formatVnd(o.fee)}/${o.minutes}p`)
                        .join(' · ')}
                    </p>
                  )}
                  {record.reason && <p><strong>Lý do kết luận:</strong> {record.reason}</p>}
                </div>

                {decisionError && (
                  <div className="form-message form-message--error" role="alert">
                    <span>{decisionError}</span>{' '}
                    <button type="button" className="button button--outline button--small" onClick={() => loadDetail(record.id)}>
                      Tải lại
                    </button>
                  </div>
                )}

                {isPending && !lockedByOther ? (
                  <form className="admin-stack" onSubmit={handleSubmitDecision}>
                    <DocumentReviewSection
                      title="Tài liệu bắt buộc"
                      docs={requiredDocs}
                      editable
                      docChoices={draft.docChoices}
                      onChangeChoice={(docId, nextChoice) => setDraft((cur) => ({
                        ...cur,
                        docChoices: { ...cur.docChoices, [docId]: nextChoice },
                      }))}
                    />
                    <DocumentReviewSection
                      title="Tài liệu bổ sung"
                      docs={optionalDocs}
                      editable
                      docChoices={draft.docChoices}
                      onChangeChoice={(docId, nextChoice) => setDraft((cur) => ({
                        ...cur,
                        docChoices: { ...cur.docChoices, [docId]: nextChoice },
                      }))}
                    />
                    <div className="admin-stack">
                      <h3>Kết luận toàn hồ sơ</h3>
                      {missing.length > 0 && <p role="status">Thiếu {missing.map(kind => DOC_KIND_LABELS[kind]).join(', ')}. Hãy yêu cầu bổ sung trước khi duyệt.</p>}
                      <div className="account-form__grid">
                        <label className="form-field">
                          <span>Kết luận *</span>
                          <select
                            required
                            value={draft.overallStatus}
                            onChange={(e) => setDraft((cur) => ({
                              ...cur,
                              overallStatus: e.target.value,
                              overallReason: e.target.value === 'verified' ? '' : cur.overallReason,
                            }))}
                          >
                            <option value="">Chọn kết luận</option>
                            <option value="verified" disabled={missing.length > 0}>Đã xác minh</option>
                            <option value="supplement">Cần bổ sung</option>
                            <option value="rejected">Từ chối</option>
                          </select>
                        </label>
                        {draft.overallStatus && draft.overallStatus !== 'verified' && (
                          <label className="form-field">
                            <span>Lý do kết luận *</span>
                            <input
                              required
                              maxLength={1000}
                              value={draft.overallReason}
                              onChange={(e) => setDraft((cur) => ({ ...cur, overallReason: e.target.value }))}
                            />
                          </label>
                        )}
                      </div>
                      <div className="account-form__actions">
                        <button type="submit" className="button button--primary" disabled={busy}>
                          {busy ? 'Đang lưu…' : 'Lưu quyết định'}
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <>
                    <DocumentReviewSection
                      title="Tài liệu bắt buộc"
                      docs={requiredDocs}
                      editable={false}
                      docChoices={draft.docChoices}
                    />
                    <DocumentReviewSection
                      title="Tài liệu bổ sung"
                      docs={optionalDocs}
                      editable={false}
                      docChoices={draft.docChoices}
                    />
                  </>
                )}

                {detail.history.length > 0 && (
                  <div className="admin-stack">
                    <h3>Lịch sử duyệt ({detail.history.length})</h3>
                    <div className="admin-timeline">
                      {detail.history.map((item) => (
                        <div key={item.id} className="admin-timeline__item">
                          <div>
                            <strong>v{item.version} · {STATUS_LABELS[item.status] || item.status}</strong>{' '}
                            <small className="muted">
                              · {formatVnDateTime(item.decidedAt)} · {item.reviewerName || item.reviewerId}
                            </small>
                          </div>
                          {item.reason && <div>{item.reason}</div>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}

export default AdminVerificationsPage
