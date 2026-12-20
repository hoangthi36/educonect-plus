import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import AdminReviewModerationPanel from './AdminReviewModerationPanel.jsx'

const ROLE_TABS = [
  { key: 'tutor', label: 'Tố cáo gia sư' },
  { key: 'parent', label: 'Tố cáo phụ huynh' },
  { key: 'reviews', label: 'Nhận xét công khai' },
]

const STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'open', label: 'Mới tiếp nhận' },
  { value: 'in_review', label: 'Đang xét' },
  { value: 'pending_supplement', label: 'Chờ bổ sung' },
  { value: 'resolved', label: 'Đã kết luận' },
]

const STATUS_LABELS = Object.freeze({
  open: 'Mới tiếp nhận',
  in_review: 'Đang xét',
  pending_supplement: 'Chờ bổ sung',
  resolved: 'Đã kết luận',
})

const DECISION_LABELS = Object.freeze({
  confirmed: 'Có căn cứ',
  dismissed: 'Bị bác',
  insufficient: 'Thiếu căn cứ',
  duplicate: 'Trùng vụ',
  reversed: 'Đã đảo quyết định',
})

const VERDICT_OPTIONS = [
  { value: 'confirmed', label: 'Có căn cứ' },
  { value: 'dismissed', label: 'Bác bỏ' },
  { value: 'insufficient', label: 'Thiếu căn cứ' },
  { value: 'duplicate', label: 'Trùng vụ' },
]

function formatVnTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function formatApiError(error, fallback) {
  if (!error) return fallback
  const fields = error.fields && typeof error.fields === 'object'
    ? Object.values(error.fields).filter(Boolean)
    : []
  if (fields.length > 0) return `${error.message || fallback} (${fields[0]})`
  return error.message || fallback
}

function buildEmptyCreateForm(subjectRole, catalogReasons, overrides = {}) {
  const defaultCode = catalogReasons?.[0]?.code || (subjectRole === 'tutor' ? 'T01' : 'P01')
  return {
    subjectRole,
    subjectAccountId: overrides.subjectAccountId || '',
    reporterId: overrides.reporterId || '',
    parentCaseId: overrides.parentCaseId || '',
    connectionId: overrides.connectionId || '',
    teachingId: overrides.teachingId || '',
    summary: overrides.summary || '',
    evidenceSummary: '',
    items: [{ reasonCode: defaultCode, description: '', evidenceRef: '' }],
  }
}

function AdminCasesPage() {
  const { user, mutate } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState(null)

  const [createForm, setCreateForm] = useState(null)
  const [createError, setCreateError] = useState('')

  const [detailState, setDetailState] = useState({
    loading: false,
    error: '',
    caseDoc: null,
    decisions: [],
    appeals: [],
    evidenceFiles: [],
    impactPreview: null,
    reasonCatalog: null,
  })
  const [itemDrafts, setItemDrafts] = useState({})
  const [decideForm, setDecideForm] = useState({
    reason: '',
    publicConclusion: '',
    internalNote: '',
  })
  const [decideError, setDecideError] = useState('')
  const [subAction, setSubAction] = useState(null)
  const [subReason, setSubReason] = useState('')
  const [subPublic, setSubPublic] = useState('')
  const [subTargetCaseId, setSubTargetCaseId] = useState('')
  const [subError, setSubError] = useState('')

  const rawTab = searchParams.get('tab')
  const rawRole = searchParams.get('subjectRole')
  const subjectRole = rawRole === 'parent' ? 'parent' : 'tutor'
  const activeTab = rawTab === 'reviews' ? 'reviews' : subjectRole
  const rawStatus = searchParams.get('status') || 'all'
  const statusFilter = STATUS_OPTIONS.some((o) => o.value === rawStatus) ? rawStatus : 'all'
  const primaryGroup = searchParams.get('primaryGroup') || 'all'
  const reasonCodeFilter = searchParams.get('reasonCode') || ''
  const queryText = searchParams.get('q') || ''

  const [state, setState] = useState({
    loading: true,
    error: '',
    items: [],
    counts: { total: 0, open: 0, in_review: 0, pending_supplement: 0, resolved: 0, confirmed: 0 },
    reasonCatalog: {
      tutor: { reasons: [] },
      parent: { reasons: [] },
    },
  })

  useEffect(() => {
    if (activeTab === 'reviews') return undefined
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((cur) => ({ ...cur, loading: true, error: '' }))
      try {
        const params = new URLSearchParams({ subjectRole })
        if (statusFilter !== 'all') params.set('status', statusFilter)
        if (primaryGroup && primaryGroup !== 'all') params.set('primaryGroup', primaryGroup)
        if (reasonCodeFilter.trim()) params.set('reasonCode', reasonCodeFilter.trim())
        if (queryText.trim()) params.set('q', queryText.trim())

        const payload = await apiRequest(`/api/admin/cases?${params.toString()}`, {
          signal: controller.signal,
          headers: user ? { 'x-active-role': user.role } : {},
        })
        if (controller.signal.aborted) return

        setState({
          loading: false,
          error: '',
          items: payload.items ?? [],
          counts: payload.counts ?? { total: 0, open: 0, in_review: 0, pending_supplement: 0, resolved: 0, confirmed: 0 },
          reasonCatalog: payload.reasonCatalog ?? { tutor: { reasons: [] }, parent: { reasons: [] } },
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((cur) => ({
          ...cur,
          loading: false,
          error: error.message || 'Không thể tải danh sách vụ việc.',
        }))
      }
    }, 120)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [activeTab, subjectRole, statusFilter, primaryGroup, reasonCodeFilter, queryText, reloadCount, user])

  const activeCatalogReasons = useMemo(
    () => (state.reasonCatalog?.[subjectRole]?.reasons || []).filter((r) => r.active !== false),
    [state.reasonCatalog, subjectRole],
  )

  const groupOptions = useMemo(() => {
    const map = new Map()
    for (const reason of state.reasonCatalog?.[subjectRole]?.reasons || []) {
      if (reason.groupCode && !map.has(reason.groupCode)) {
        map.set(reason.groupCode, reason.groupLabel || reason.groupCode)
      }
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }))
  }, [state.reasonCatalog, subjectRole])

  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value && value !== 'all') next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const refreshList = () => setReloadCount((c) => c + 1)

  const loadCaseDetail = useCallback(async (caseId) => {
    setDetailState((cur) => ({ ...cur, loading: true, error: '' }))
    setDecideError('')
    setSubAction(null)
    setSubError('')
    try {
      const payload = await apiRequest(`/api/admin/cases/${encodeURIComponent(caseId)}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      const doc = payload.case
      const drafts = {}
      for (const item of doc.items || []) {
        drafts[item.itemId] = {
          verdict: item.verdict && item.verdict !== 'pending' ? item.verdict : 'confirmed',
          reclassifiedCode: item.reclassifiedCode || '',
        }
      }
      setItemDrafts(drafts)
      setDecideForm({
        reason: '',
        publicConclusion: doc.publicConclusion || '',
        internalNote: doc.internalNote || '',
      })
      setDetailState({
        loading: false,
        error: '',
        caseDoc: doc,
        decisions: payload.decisions ?? [],
        appeals: payload.appeals ?? [],
        evidenceFiles: payload.evidenceFiles ?? [],
        impactPreview: payload.impactPreview ?? null,
        reasonCatalog: payload.reasonCatalog ?? null,
      })
    } catch (error) {
      setDetailState((cur) => ({
        ...cur,
        loading: false,
        error: error.message || 'Không thể tải chi tiết vụ việc.',
      }))
    }
  }, [user])

  const switchRoleTab = (nextRole) => {
    setCreateForm(null)
    setActionMessage(null)
    setDetailState({
      loading: false,
      error: '',
      caseDoc: null,
      decisions: [],
      appeals: [],
      impactPreview: null,
      reasonCatalog: null,
    })
    if (nextRole === 'reviews') {
      updateParams({ tab: 'reviews', primaryGroup: 'all', reasonCode: '' })
      return
    }
    updateParams({ tab: '', subjectRole: nextRole, primaryGroup: 'all', reasonCode: '' })
  }

  const openCreateForm = (overrides = {}) => {
    const role = overrides.subjectRole || subjectRole
    const reasons = (state.reasonCatalog?.[role]?.reasons || []).filter((r) => r.active !== false)
    setCreateError('')
    setCreateForm(buildEmptyCreateForm(role, reasons, overrides))
  }

  const submitCreateCase = async (event) => {
    event.preventDefault()
    if (!createForm || busy) return
    setBusy(true)
    setCreateError('')
    setActionMessage(null)
    try {
      const payload = {
        subjectRole: createForm.subjectRole,
        subjectAccountId: createForm.subjectAccountId.trim(),
        ...(createForm.reporterId.trim() ? { reporterId: createForm.reporterId.trim() } : {}),
        ...(createForm.parentCaseId.trim() ? { parentCaseId: createForm.parentCaseId.trim() } : {}),
        ...(createForm.connectionId.trim() ? { connectionId: createForm.connectionId.trim() } : {}),
        ...(createForm.teachingId.trim() ? { teachingId: createForm.teachingId.trim() } : {}),
        ...(createForm.summary.trim() ? { summary: createForm.summary.trim() } : {}),
        ...(createForm.evidenceSummary.trim() ? { evidenceSummary: createForm.evidenceSummary.trim() } : {}),
        items: createForm.items.map((item) => ({
          reasonCode: item.reasonCode,
          description: item.description,
          ...(item.evidenceRef.trim() ? { evidenceRef: item.evidenceRef.trim() } : {}),
        })),
      }
      const res = await mutate('/api/admin/cases', payload)
      const created = res.case
      setCreateForm(null)
      setActionMessage({ kind: 'success', text: `Đã ghi nhận vụ việc ${created._id}.` })
      refreshList()
      await loadCaseDetail(created._id)
    } catch (error) {
      setCreateError(formatApiError(error, 'Không thể ghi nhận vụ việc mới.'))
    } finally {
      setBusy(false)
    }
  }

  const assignToMe = async () => {
    const doc = detailState.caseDoc
    if (!doc || busy) return
    setBusy(true)
    setActionMessage(null)
    try {
      await mutate(`/api/admin/cases/${encodeURIComponent(doc._id)}/assign`, {
        version: doc.version,
      })
      setActionMessage({ kind: 'success', text: 'Đã nhận xử lý vụ việc.' })
      refreshList()
      await loadCaseDetail(doc._id)
    } catch (error) {
      setActionMessage({ kind: 'error', text: formatApiError(error, 'Không thể nhận xử lý vụ việc.') })
    } finally {
      setBusy(false)
    }
  }

  const buildItemVerdictsPayload = () => {
    const doc = detailState.caseDoc
    if (!doc) return []
    return (doc.items || []).map((item) => {
      const draft = itemDrafts[item.itemId] || { verdict: 'confirmed', reclassifiedCode: '' }
      return {
        itemId: item.itemId,
        verdict: draft.verdict,
        ...(item.isOther && draft.reclassifiedCode ? { reclassifiedCode: draft.reclassifiedCode } : {}),
      }
    })
  }

  const runPreviewImpact = async () => {
    const doc = detailState.caseDoc
    if (!doc || busy) return
    setBusy(true)
    setDecideError('')
    try {
      const res = await mutate(`/api/admin/cases/${encodeURIComponent(doc._id)}/preview`, {
        itemVerdicts: buildItemVerdictsPayload(),
      })
      setDetailState((cur) => ({ ...cur, impactPreview: res.impactPreview }))
    } catch (error) {
      setDecideError(formatApiError(error, 'Không thể xem trước ảnh hưởng.'))
    } finally {
      setBusy(false)
    }
  }

  const submitDecision = async (event) => {
    event.preventDefault()
    const doc = detailState.caseDoc
    if (!doc || busy) return
    setBusy(true)
    setDecideError('')
    setActionMessage(null)
    try {
      await mutate(`/api/admin/cases/${encodeURIComponent(doc._id)}/decide`, {
        version: doc.version,
        reason: decideForm.reason.trim(),
        publicConclusion: decideForm.publicConclusion.trim(),
        internalNote: decideForm.internalNote.trim(),
        itemVerdicts: buildItemVerdictsPayload(),
      })
      setActionMessage({ kind: 'success', text: `Đã ban hành quyết định cho vụ ${doc._id}.` })
      refreshList()
      await loadCaseDetail(doc._id)
    } catch (error) {
      setDecideError(formatApiError(error, 'Không thể ban hành quyết định vụ việc.'))
    } finally {
      setBusy(false)
    }
  }

  const openSubActionPanel = (type) => {
    setSubAction(type)
    setSubReason('')
    setSubPublic('')
    setSubTargetCaseId('')
    setSubError('')
  }

  const submitSubAction = async (event) => {
    event.preventDefault()
    const doc = detailState.caseDoc
    if (!doc || !subAction || busy) return
    setBusy(true)
    setSubError('')
    setActionMessage(null)
    try {
      if (subAction === 'supplement') {
        await mutate(`/api/admin/cases/${encodeURIComponent(doc._id)}/supplement`, {
          version: doc.version,
          reason: subReason.trim(),
        })
        setActionMessage({ kind: 'success', text: 'Đã chuyển vụ việc sang trạng thái Chờ bổ sung.' })
      } else if (subAction === 'merge') {
        await mutate(`/api/admin/cases/${encodeURIComponent(doc._id)}/merge`, {
          version: doc.version,
          targetCaseId: subTargetCaseId.trim(),
          reason: subReason.trim(),
        })
        setActionMessage({ kind: 'success', text: `Đã gộp vụ ${doc._id} vào ${subTargetCaseId.trim()}.` })
      } else if (subAction === 'reverse') {
        await mutate(`/api/admin/cases/${encodeURIComponent(doc._id)}/reverse`, {
          version: doc.version,
          reason: subReason.trim(),
          ...(subPublic.trim() ? { publicConclusion: subPublic.trim() } : {}),
        })
        setActionMessage({ kind: 'success', text: `Đã đảo quyết định cho vụ ${doc._id}.` })
      }
      setSubAction(null)
      refreshList()
      await loadCaseDetail(doc._id)
    } catch (error) {
      setSubError(formatApiError(error, 'Thao tác vụ việc không thành công.'))
    } finally {
      setBusy(false)
    }
  }

  const detailCase = detailState.caseDoc
  const detailReclassifyOptions = useMemo(() => {
    const reasons = detailState.reasonCatalog?.reasons || activeCatalogReasons
    return reasons.filter((r) => r.active !== false && !r.isOther)
  }, [detailState.reasonCatalog, activeCatalogReasons])

  return (
    <section className="admin-stack">
      <div className="admin-tabs-bar">
        <div className="admin-tabs" role="tablist" aria-label="Quản lý vụ việc và nhận xét">
          {ROLE_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              className={`admin-tab${activeTab === tab.key ? ' is-active' : ''}`}
              onClick={() => switchRoleTab(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab !== 'reviews' ? (
          <button
            type="button"
            className="button button--primary"
            disabled={busy}
            onClick={() => openCreateForm()}
          >
            + Ghi nhận vụ việc
          </button>
        ) : null}
      </div>

      {activeTab === 'reviews' ? <AdminReviewModerationPanel /> : (
        <>
      {actionMessage ? (
        <p className={`form-message ${actionMessage.kind === 'error' ? 'form-message--error' : 'form-message--success'}`}>
          {actionMessage.text}
        </p>
      ) : null}

      <div className="admin-stats-compact">
        <article className="dashboard-card">
          <span className="muted">Tổng vụ ({subjectRole === 'tutor' ? 'Gia sư' : 'Phụ huynh'})</span>
          <strong>{state.counts.total}</strong>
        </article>
        <article className="dashboard-card">
          <span className="muted">Mới tiếp nhận</span>
          <strong>{state.counts.open}</strong>
        </article>
        <article className="dashboard-card">
          <span className="muted">Đang xét / Chờ bổ sung</span>
          <strong>{(state.counts.in_review ?? 0) + (state.counts.pending_supplement ?? 0)}</strong>
        </article>
        <article className="dashboard-card">
          <span className="muted">Đã xác nhận vi phạm</span>
          <strong>{state.counts.confirmed}</strong>
        </article>
      </div>

      {createForm ? (
        <article className="dashboard-card">
          <div className="dashboard-card__heading">
            <div>
              <h2>
                {createForm.parentCaseId
                  ? `Tạo vụ khiếu nại liên kết vụ ${createForm.parentCaseId}`
                  : `Ghi nhận vụ việc mới (${createForm.subjectRole === 'tutor' ? 'Gia sư' : 'Phụ huynh'})`}
              </h2>
              <p className="muted">
                Mức trừ điểm và thời hạn được chốt trực tiếp từ cấu hình tố cáo trên máy chủ.
              </p>
            </div>
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => setCreateForm(null)}
            >
              Đóng
            </button>
          </div>

          <form className="admin-stack" onSubmit={submitCreateCase}>
            <div className="account-form__grid">
              <div className="form-field">
                <label htmlFor="case-subject-id">Mã tài khoản bị phản ánh (ObjectId)</label>
                <input
                  id="case-subject-id"
                  type="text"
                  required
                  value={createForm.subjectAccountId}
                  onChange={(e) => setCreateForm((c) => ({ ...c, subjectAccountId: e.target.value }))}
                  placeholder="24 ký tự hex ObjectId"
                />
              </div>
              <div className="form-field">
                <label htmlFor="case-reporter-id">Mã tài khoản người gửi (tùy chọn)</label>
                <input
                  id="case-reporter-id"
                  type="text"
                  value={createForm.reporterId}
                  onChange={(e) => setCreateForm((c) => ({ ...c, reporterId: e.target.value }))}
                  placeholder="24 ký tự hex ObjectId"
                />
              </div>
            </div>

            <div className="account-form__grid">
              <div className="form-field">
                <label htmlFor="case-connection-id">Mã kết nối liên quan (tùy chọn)</label>
                <input
                  id="case-connection-id"
                  type="text"
                  value={createForm.connectionId}
                  onChange={(e) => setCreateForm((c) => ({ ...c, connectionId: e.target.value }))}
                />
              </div>
              <div className="form-field">
                <label htmlFor="case-parent-id">Mã vụ gốc nếu là khiếu nại (tùy chọn)</label>
                <input
                  id="case-parent-id"
                  type="text"
                  value={createForm.parentCaseId}
                  onChange={(e) => setCreateForm((c) => ({ ...c, parentCaseId: e.target.value }))}
                />
              </div>
            </div>

            <div className="account-form__grid">
              <div className="form-field">
                <label htmlFor="case-summary">Tóm tắt vụ việc</label>
                <input
                  id="case-summary"
                  type="text"
                  maxLength={500}
                  value={createForm.summary}
                  onChange={(e) => setCreateForm((c) => ({ ...c, summary: e.target.value }))}
                />
              </div>
              <div className="form-field">
                <label htmlFor="case-evidence">Tóm tắt bằng chứng / giải trình</label>
                <input
                  id="case-evidence"
                  type="text"
                  maxLength={1000}
                  value={createForm.evidenceSummary}
                  onChange={(e) => setCreateForm((c) => ({ ...c, evidenceSummary: e.target.value }))}
                />
              </div>
            </div>

            <div className="admin-tabs-bar">
              <strong>Các mục cáo buộc ({createForm.items.length})</strong>
              <button
                type="button"
                className="button button--outline button--small"
                onClick={() => setCreateForm((c) => ({
                  ...c,
                  items: [
                    ...c.items,
                    {
                      reasonCode: activeCatalogReasons[0]?.code || 'OTHER',
                      description: '',
                      evidenceRef: '',
                    },
                  ],
                }))}
              >
                + Thêm mục cáo buộc
              </button>
            </div>

            {createForm.items.map((item, idx) => (
              <div key={idx} className="admin-impact-box">
                <div className="account-form__grid">
                  <div className="form-field">
                    <label htmlFor={`create-item-code-${idx}`}>Lý do #{idx + 1}</label>
                    <select
                      id={`create-item-code-${idx}`}
                      value={item.reasonCode}
                      onChange={(e) => setCreateForm((c) => ({
                        ...c,
                        items: c.items.map((row, i) => (i === idx ? { ...row, reasonCode: e.target.value } : row)),
                      }))}
                    >
                      {activeCatalogReasons.map((reason) => (
                        <option key={reason.code} value={reason.code}>
                          {reason.code} · {reason.groupLabel} · {reason.label} (-{reason.penaltyPoints}đ)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor={`create-item-ev-${idx}`}>Mã bằng chứng / tệp đính kèm</label>
                    <input
                      id={`create-item-ev-${idx}`}
                      type="text"
                      maxLength={300}
                      value={item.evidenceRef}
                      onChange={(e) => setCreateForm((c) => ({
                        ...c,
                        items: c.items.map((row, i) => (i === idx ? { ...row, evidenceRef: e.target.value } : row)),
                      }))}
                    />
                  </div>
                </div>
                <div className="form-field">
                  <label htmlFor={`create-item-desc-${idx}`}>Mô tả hành vi</label>
                  <input
                    id={`create-item-desc-${idx}`}
                    type="text"
                    required
                    maxLength={1000}
                    value={item.description}
                    onChange={(e) => setCreateForm((c) => ({
                      ...c,
                      items: c.items.map((row, i) => (i === idx ? { ...row, description: e.target.value } : row)),
                    }))}
                  />
                </div>
                {createForm.items.length > 1 ? (
                  <button
                    type="button"
                    className="button button--danger button--small"
                    onClick={() => setCreateForm((c) => ({
                      ...c,
                      items: c.items.filter((_row, i) => i !== idx),
                    }))}
                  >
                    Xóa mục #{idx + 1}
                  </button>
                ) : null}
              </div>
            ))}

            {createError ? <p className="form-message form-message--error">{createError}</p> : null}

            <div className="account-form__actions">
              <button type="submit" className="button button--primary" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Tạo vụ việc'}
              </button>
              <button type="button" className="button button--outline" onClick={() => setCreateForm(null)}>
                Hủy
              </button>
            </div>
          </form>
        </article>
      ) : null}

      {detailCase ? (
        <article className="dashboard-card">
          <div className="dashboard-card__heading">
            <div>
              <h2>
                Chi tiết vụ việc {detailCase._id} · v{detailCase.version}
              </h2>
              <p className="muted">
                Đối tượng: <strong>{detailCase.subjectName}</strong> ({detailCase.subjectAccountId}) ·
                Chính sách v{detailCase.policyVersion ?? 0} ·
                Phụ trách: {detailCase.assigneeId || 'Chưa phân công'}
              </p>
            </div>
            <div className="admin-actions-row">
              <span className={`admin-badge admin-badge--${detailCase.status}`}>
                {STATUS_LABELS[detailCase.status] || detailCase.status}
              </span>
              {detailCase.decision ? (
                <span className={`admin-badge admin-badge--${detailCase.decision}`}>
                  {DECISION_LABELS[detailCase.decision] || detailCase.decision} (v{detailCase.decisionVersion})
                </span>
              ) : null}
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={() => setDetailState((c) => ({ ...c, caseDoc: null }))}
              >
                Đóng chi tiết
              </button>
            </div>
          </div>

          {detailState.error ? <p className="form-message form-message--error">{detailState.error}</p> : null}

          <div className="admin-impact-box">
            <p>
              <strong>Tóm tắt:</strong> {detailCase.summary}
            </p>
            <p>
              <strong>Bằng chứng tổng hợp:</strong> {detailCase.evidenceSummary || 'Chưa đính kèm'}
            </p>
            {detailCase.replies?.map(reply => (
              <p key={reply.requestId} style={{ overflowWrap: 'anywhere' }}>
                <strong>Giải trình · {detailCase.items.find(item => item.itemId === reply.itemId)?.label}</strong>
                {' · '}{new Date(reply.createdAt).toLocaleString('vi-VN')}<br />{reply.text}{' '}
                {reply.fileId && <a className="text-link" href={'/api/reports/evidence/' + encodeURIComponent(reply.fileId)} target="_blank" rel="noreferrer">Chứng cứ đối chứng</a>}
              </p>
            ))}
            {detailState.evidenceFiles?.length > 0 ? (
              <div className="admin-actions-row">
                <strong>Tệp chứng cứ:</strong>
                {detailState.evidenceFiles.map((file, idx) => (
                  <a
                    key={file.id}
                    className="button button--outline button--small"
                    href={`/api/reports/evidence/${encodeURIComponent(file.id)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {file.filename || `Tệp #${idx + 1}`}
                  </a>
                ))}
              </div>
            ) : null}
            {detailCase.supplementNote ? (
              <p>
                <strong>Yêu cầu bổ sung:</strong> {detailCase.supplementNote}
              </p>
            ) : null}
            {detailCase.parentCaseId ? (
              <p>
                <strong>Khiếu nại từ vụ gốc:</strong>{' '}
                <button
                  type="button"
                  className="text-link"
                  onClick={() => loadCaseDetail(detailCase.parentCaseId)}
                >
                  {detailCase.parentCaseId}
                </button>{' '}
                (phiên bản quyết định #{detailCase.originalDecisionVersion})
              </p>
            ) : null}
            {detailCase.mergedIntoCaseId ? (
              <p>
                <strong>Đã gộp vào vụ:</strong>{' '}
                <button
                  type="button"
                  className="text-link"
                  onClick={() => loadCaseDetail(detailCase.mergedIntoCaseId)}
                >
                  {detailCase.mergedIntoCaseId}
                </button>
              </p>
            ) : null}
            {detailState.appeals.length > 0 ? (
              <p>
                <strong>Vụ khiếu nại liên kết ({detailState.appeals.length}):</strong>{' '}
                {detailState.appeals.map((appeal) => (
                  <button
                    key={appeal._id}
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => loadCaseDetail(appeal._id)}
                  >
                    {appeal._id}
                  </button>
                ))}
              </p>
            ) : null}
          </div>

          <div className="admin-actions-row">
            {detailCase.status !== 'resolved' ? (
              <>
                <button type="button" className="button button--outline button--small" disabled={busy} onClick={assignToMe}>
                  Nhận xử lý
                </button>
                <button type="button" className="button button--outline button--small" disabled={busy} onClick={() => openSubActionPanel('supplement')}>
                  Yêu cầu bổ sung
                </button>
                <button type="button" className="button button--outline button--small" disabled={busy} onClick={() => openSubActionPanel('merge')}>
                  Gộp trùng
                </button>
              </>
            ) : (
              <>
                {detailCase.decision !== 'reversed' ? (
                  <button type="button" className="button button--danger button--small" disabled={busy} onClick={() => openSubActionPanel('reverse')}>
                    Đảo quyết định
                  </button>
                ) : null}
                <button
                  type="button"
                  className="button button--outline button--small"
                  disabled={busy}
                  onClick={() => openCreateForm({
                    subjectRole: detailCase.subjectRole,
                    subjectAccountId: detailCase.subjectAccountId,
                    reporterId: detailCase.reporterId || '',
                    parentCaseId: detailCase._id,
                    connectionId: detailCase.connectionId || '',
                    summary: `Khiếu nại quyết định vụ ${detailCase._id}`,
                  })}
                >
                  Tạo vụ khiếu nại liên kết
                </button>
              </>
            )}
          </div>

          {subAction ? (
            <form className="admin-impact-box admin-stack" onSubmit={submitSubAction}>
              <div className="dashboard-card__heading">
                <strong>
                  {subAction === 'supplement'
                    ? 'Yêu cầu bổ sung chứng cứ'
                    : subAction === 'merge'
                      ? 'Gộp trùng sang vụ việc chính'
                      : 'Đảo quyết định và tính lại uy tín'}
                </strong>
                <button type="button" className="button button--ghost button--small" onClick={() => setSubAction(null)}>
                  Đóng
                </button>
              </div>
              {subAction === 'merge' ? (
                <div className="form-field">
                  <label htmlFor="case-merge-target">Mã vụ việc đích (cùng tài khoản và vai trò)</label>
                  <input
                    id="case-merge-target"
                    type="text"
                    required
                    value={subTargetCaseId}
                    onChange={(e) => setSubTargetCaseId(e.target.value)}
                    placeholder="UUID vụ việc đích"
                  />
                </div>
              ) : null}
              <div className="form-field">
                <label htmlFor="case-sub-reason">Lý do thực hiện (bắt buộc)</label>
                <textarea
                  id="case-sub-reason"
                  rows={2}
                  required
                  maxLength={500}
                  value={subReason}
                  onChange={(e) => setSubReason(e.target.value)}
                />
              </div>
              {subAction === 'reverse' ? (
                <div className="form-field">
                  <label htmlFor="case-sub-public">Thông báo kết luận gửi người dùng (tùy chọn)</label>
                  <textarea
                    id="case-sub-public"
                    rows={2}
                    maxLength={1000}
                    value={subPublic}
                    onChange={(e) => setSubPublic(e.target.value)}
                  />
                </div>
              ) : null}
              {subError ? <p className="form-message form-message--error">{subError}</p> : null}
              <div className="account-form__actions">
                <button
                  type="submit"
                  className={`button ${subAction === 'reverse' ? 'button--danger' : 'button--primary'} button--small`}
                  disabled={busy}
                >
                  {busy ? 'Đang xử lý...' : 'Xác nhận'}
                </button>
              </div>
            </form>
          ) : null}

          <div className="offers-table-wrap">
            <table className="offers-table mobile-cards">
              <thead>
                <tr>
                  <th>Mã mục</th>
                  <th>Mô tả &amp; Bằng chứng</th>
                  <th>Mức trừ / Hạn</th>
                  <th>Kết luận mục</th>
                </tr>
              </thead>
              <tbody>
                {(detailCase.items || []).map((item) => {
                  const draft = itemDrafts[item.itemId] || { verdict: 'confirmed', reclassifiedCode: '' }
                  return (
                    <tr key={item.itemId}>
                      <td data-label="Mã mục">
                        <strong>{item.reasonCode}</strong>
                        <div><small className="muted">{item.groupLabel}</small></div>
                        {item.countsTowardK ? <div><small className="muted">Tính ngưỡng K</small></div> : null}
                        {item.mergedFromCaseId ? <div><small className="muted">Gộp từ {item.mergedFromCaseId}</small></div> : null}
                      </td>
                      <td data-label="Mô tả &amp; Bằng chứng">
                        <div><strong>{item.label}</strong></div>
                        <div>{item.description}</div>
                        <small className="muted">
                          Bằng chứng: {item.evidenceRef || 'Chưa đính kèm'} · Gợi ý: {item.evidenceRules || '—'}
                        </small>
                      </td>
                      <td data-label="Mức trừ / Hạn">
                        {item.isOther && !item.reclassifiedCode
                          ? '0đ (Khác)'
                          : `-${item.penaltyPoints}đ / ${item.durationDays} ngày`}
                      </td>
                      <td data-label="Kết luận mục">
                        {detailCase.status !== 'resolved' ? (
                          <div className="admin-policy-cell-stack">
                            <select
                              aria-label={`Kết luận mục ${item.reasonCode}`}
                              value={draft.verdict}
                              onChange={(e) => setItemDrafts((cur) => ({
                                ...cur,
                                [item.itemId]: { ...draft, verdict: e.target.value },
                              }))}
                            >
                              {VERDICT_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            {item.isOther ? (
                              <select
                                aria-label={`Gán lại mã cho mục Khác ${item.itemId}`}
                                value={draft.reclassifiedCode}
                                onChange={(e) => setItemDrafts((cur) => ({
                                  ...cur,
                                  [item.itemId]: { ...draft, reclassifiedCode: e.target.value },
                                }))}
                              >
                                <option value="">Giữ OTHER (0 điểm)</option>
                                {detailReclassifyOptions.map((opt) => (
                                  <option key={opt.code} value={opt.code}>
                                    Gán {opt.code} (-{opt.penaltyPoints}đ)
                                  </option>
                                ))}
                              </select>
                            ) : null}
                          </div>
                        ) : (
                          <span>{DECISION_LABELS[item.verdict] || item.verdict}</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {detailState.impactPreview ? (
            <div className="admin-impact-box">
              <strong>Xem trước ảnh hưởng điểm &amp; quyền</strong>
              {detailState.impactPreview.subjectRole === 'tutor' ? (
                <p>
                  Mức phạt vụ này: <strong>-{detailState.impactPreview.effectivePenalty} điểm</strong> ({detailState.impactPreview.effectiveDurationDays} ngày) ·
                  Điểm phạt D: <strong>{detailState.impactPreview.beforeD} → {detailState.impactPreview.afterD}</strong> ·
                  Ngưỡng K (90 ngày): <strong>{detailState.impactPreview.beforeK} → {detailState.impactPreview.afterK}</strong> ·
                  Số vụ xác nhận: <strong>{detailState.impactPreview.beforeIncidentCount} → {detailState.impactPreview.afterIncidentCount}/4</strong>
                  {detailState.impactPreview.willLockTutor ? ' (Chạm ngưỡng khóa 4 vụ!)' : ''}
                </p>
              ) : (
                <p>
                  Mức phạt vụ này: <strong>-{detailState.impactPreview.effectivePenalty} điểm</strong> ({detailState.impactPreview.effectiveDurationDays} ngày) ·
                  Chỉ số tuân thủ C: <strong>{detailState.impactPreview.beforeC} → {detailState.impactPreview.afterC}</strong>
                  {detailState.impactPreview.requiresPostModeration ? ' (Dưới 80: bài nhu cầu mới cần duyệt!)' : ''}
                </p>
              )}
            </div>
          ) : null}

          {detailCase.status !== 'resolved' ? (
            <form className="admin-stack" onSubmit={submitDecision}>
              <div className="account-form__grid">
                <div className="form-field">
                  <label htmlFor="case-public-conclusion">Kết luận công khai gửi người dùng (bắt buộc)</label>
                  <textarea
                    id="case-public-conclusion"
                    rows={3}
                    required
                    maxLength={1000}
                    value={decideForm.publicConclusion}
                    onChange={(e) => setDecideForm((c) => ({ ...c, publicConclusion: e.target.value }))}
                    placeholder="Nội dung hiển thị cho các bên, không chứa bằng chứng nhạy cảm..."
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="case-internal-note">Ghi chú nội bộ (chỉ Admin xem)</label>
                  <textarea
                    id="case-internal-note"
                    rows={3}
                    maxLength={1000}
                    value={decideForm.internalNote}
                    onChange={(e) => setDecideForm((c) => ({ ...c, internalNote: e.target.value }))}
                    placeholder="Nhận định đối soát nội bộ, không gửi ra ngoài..."
                  />
                </div>
              </div>
              <div className="form-field">
                <label htmlFor="case-decision-reason">Lý do ban hành quyết định (bắt buộc)</label>
                <input
                  id="case-decision-reason"
                  type="text"
                  required
                  maxLength={500}
                  value={decideForm.reason}
                  onChange={(e) => setDecideForm((c) => ({ ...c, reason: e.target.value }))}
                />
              </div>
              {decideError ? <p className="form-message form-message--error">{decideError}</p> : null}
              <div className="account-form__actions">
                <button type="button" className="button button--outline" disabled={busy} onClick={runPreviewImpact}>
                  Xem trước ảnh hưởng
                </button>
                <button type="submit" className="button button--primary" disabled={busy}>
                  {busy ? 'Đang ban hành...' : 'Ban hành quyết định'}
                </button>
              </div>
            </form>
          ) : (
            <div className="admin-impact-box">
              <p><strong>Kết luận công khai:</strong> {detailCase.publicConclusion || '—'}</p>
              <p><strong>Ghi chú nội bộ:</strong> {detailCase.internalNote || '—'}</p>
            </div>
          )}

          {detailState.decisions.length > 0 ? (
            <div className="admin-timeline">
              <strong>Lịch sử quyết định ({detailState.decisions.length})</strong>
              {detailState.decisions.map((entry) => (
                <div key={entry._id} className="admin-timeline__item">
                  <div>
                    <strong>v{entry.decisionVersion} · {entry.type === 'reversal' ? 'Đảo quyết định' : 'Kết luận'}</strong> ·{' '}
                    <span>{DECISION_LABELS[entry.decision] || entry.decision}</span> ·{' '}
                    <span className="muted">-{entry.penaltyPoints}đ ({entry.durationDays} ngày) · {formatVnTime(entry.createdAt)}</span>
                  </div>
                  <div className="muted">Lý do: {entry.reason} · Kết luận: {entry.publicConclusion}</div>
                </div>
              ))}
            </div>
          ) : null}
        </article>
      ) : null}

      <article className="dashboard-card">
        <div className="dashboard-card__heading">
          <h2>Danh sách vụ việc ({state.items.length})</h2>
        </div>

        <div className="admin-filters">
          <div className="form-field">
            <label htmlFor="cases-filter-status">Trạng thái</label>
            <select
              id="cases-filter-status"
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
            <label htmlFor="cases-filter-group">Nhóm hành vi</label>
            <select
              id="cases-filter-group"
              value={primaryGroup}
              onChange={(e) => updateParams({ primaryGroup: e.target.value })}
            >
              <option value="all">Tất cả nhóm</option>
              {groupOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="cases-filter-search">Tìm theo mã vụ, tên hoặc mô tả</label>
            <input
              id="cases-filter-search"
              type="search"
              value={queryText}
              onChange={(e) => updateParams({ q: e.target.value })}
              placeholder="UUID, T02, tên gia sư/phụ huynh..."
            />
          </div>
        </div>

        {state.error ? <p className="form-message form-message--error">{state.error}</p> : null}

        {state.loading ? (
          <p className="muted">Đang tải danh sách vụ việc...</p>
        ) : state.items.length === 0 ? (
          <div className="empty-state">
            Chưa có vụ việc nào khớp bộ lọc. Nhấn &ldquo;+ Ghi nhận vụ việc&rdquo; để mở vụ việc mới.
          </div>
        ) : (
          <div className="offers-table-wrap">
            <table className="offers-table mobile-cards">
              <thead>
                <tr>
                  <th>Mã vụ &amp; Thời điểm</th>
                  <th>Đối tượng bị phản ánh</th>
                  <th>Lý do chính &amp; Nhóm</th>
                  <th>Trạng thái &amp; Kết luận</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {state.items.map((item) => (
                  <tr key={item._id}>
                    <td data-label="Mã vụ &amp; Thời điểm">
                      <strong>{item._id.slice(0, 8)}...</strong>
                      <div><small className="muted">{formatVnTime(item.createdAt)}</small></div>
                      {item.isAppeal ? <div><small className="muted">Khiếu nại vụ gốc</small></div> : null}
                      {item.mergedIntoCaseId ? <div><small className="muted">Gộp → {item.mergedIntoCaseId.slice(0, 8)}...</small></div> : null}
                    </td>
                    <td data-label="Đối tượng bị phản ánh">
                      <strong>{item.subjectName || item.subjectAccountId}</strong>
                      <div><small className="muted">{item.subjectAccountId}</small></div>
                    </td>
                    <td data-label="Lý do chính &amp; Nhóm">
                      <strong>{item.primaryReasonCode}</strong> · {item.primaryGroup}
                      <div><small className="muted">{item.summary}</small></div>
                    </td>
                    <td data-label="Trạng thái &amp; Kết luận">
                      <span className={`admin-badge admin-badge--${item.status}`}>
                        {STATUS_LABELS[item.status] || item.status}
                      </span>
                      {item.decision ? (
                        <div>
                          <small className="muted">
                            {DECISION_LABELS[item.decision] || item.decision} ({item.penaltyPoints ? `-${item.penaltyPoints}đ` : '0đ'})
                          </small>
                        </div>
                      ) : null}
                    </td>
                    <td data-label="Thao tác">
                      <button
                        type="button"
                        className="button button--outline button--small"
                        onClick={() => loadCaseDetail(item._id)}
                      >
                        Mở chi tiết
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
        </>
      )}
    </section>
  )
}

export default AdminCasesPage
