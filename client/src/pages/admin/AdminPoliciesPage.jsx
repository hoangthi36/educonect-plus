import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'

const ROLE_TABS = [
  { key: 'tutor', label: 'Tố cáo gia sư (Phụ huynh gửi)' },
  { key: 'parent', label: 'Tố cáo phụ huynh (Gia sư gửi)' },
]

const STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'draft', label: 'Nháp' },
  { value: 'published', label: 'Đang áp dụng' },
  { value: 'retired', label: 'Đã ngừng áp dụng' },
]

const STATUS_LABELS = Object.freeze({
  draft: 'Nháp',
  published: 'Đang áp dụng',
  retired: 'Đã ngừng áp dụng',
})

const PENALTY_OPTIONS = [5, 10, 20]

function toVnDateInput(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

function formatVnDateTime(value) {
  if (!value) return 'Ngay khi công bố'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function formatVnDateOnly(value) {
  if (!value) return 'Ngay khi công bố'
  const isoDay = toVnDateInput(value)
  if (!isoDay) return '—'
  const [year, month, day] = isoDay.split('-')
  return `${day}/${month}/${year}`
}

function formatApiError(error, fallback) {
  if (!error) return fallback
  const fieldMessages = error.fields && typeof error.fields === 'object'
    ? Object.values(error.fields).filter(Boolean)
    : []
  if (fieldMessages.length > 0) {
    return `${error.message || fallback} (${fieldMessages[0]})`
  }
  return error.message || fallback
}

function createDraftEditor(policy) {
  return {
    id: policy._id,
    subjectRole: policy.subjectRole,
    version: policy.version,
    editVersion: policy.editVersion,
    title: policy.title || '',
    summary: policy.summary || '',
    effectiveFrom: toVnDateInput(policy.effectiveFrom),
    reason: '',
    reasons: (policy.reasons || []).map((item) => ({
      code: item.code || '',
      groupCode: item.groupCode || '',
      groupLabel: item.groupLabel || '',
      label: item.label || '',
      penaltyPoints: Number(item.penaltyPoints) || 0,
      durationDays: Number(item.durationDays) || 0,
      evidenceRules: item.evidenceRules || '',
      countsTowardK: Boolean(item.countsTowardK),
      isOther: Boolean(item.isOther) || item.code === 'OTHER',
      active: item.active !== false,
    })),
  }
}

function buildNewBlankReason(existingReasons, subjectRole) {
  const prefix = subjectRole === 'tutor' ? 'T' : 'P'
  const usedCodes = new Set(existingReasons.map((item) => String(item.code || '').trim().toUpperCase()))
  let index = existingReasons.length + 1
  while (usedCodes.has(`${prefix}${String(index).padStart(2, '0')}`)) {
    index += 1
  }
  return {
    code: `${prefix}${String(index).padStart(2, '0')}`,
    groupCode: 'custom',
    groupLabel: 'Bổ sung',
    label: '',
    penaltyPoints: 10,
    durationDays: 60,
    evidenceRules: '',
    countsTowardK: false,
    isOther: false,
    active: true,
  }
}

function AdminPoliciesPage() {
  const { user, mutate } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState(null)
  const [editor, setEditor] = useState(null)
  const [editorError, setEditorError] = useState('')
  const [viewer, setViewer] = useState(null)
  const [confirmAction, setConfirmAction] = useState(null)
  const [confirmReason, setConfirmReason] = useState('')
  const [confirmError, setConfirmError] = useState('')

  const rawRole = searchParams.get('subjectRole')
  const subjectRole = rawRole === 'parent' ? 'parent' : 'tutor'
  const rawStatus = searchParams.get('status') || 'all'
  const statusFilter = STATUS_OPTIONS.some((item) => item.value === rawStatus) ? rawStatus : 'all'
  const queryText = searchParams.get('q') || ''

  const [state, setState] = useState({
    loading: true,
    error: '',
    items: [],
    activeByRole: { tutor: null, parent: null },
    defaults: { tutor: [], parent: [] },
  })

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((current) => ({ ...current, loading: true, error: '' }))
      try {
        const params = new URLSearchParams({ subjectRole })
        if (statusFilter !== 'all') params.set('status', statusFilter)
        if (queryText.trim()) params.set('q', queryText.trim())

        const payload = await apiRequest(`/api/admin/report-policies?${params.toString()}`, {
          signal: controller.signal,
          headers: user ? { 'x-active-role': user.role } : {},
        })
        if (controller.signal.aborted) return

        setState({
          loading: false,
          error: '',
          items: payload.items ?? [],
          activeByRole: payload.activeByRole ?? { tutor: null, parent: null },
          defaults: payload.defaults ?? { tutor: [], parent: [] },
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((current) => ({
          ...current,
          loading: false,
          error: error.message || 'Không thể tải danh sách cấu hình tố cáo.',
        }))
      }
    }, 120)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [subjectRole, statusFilter, queryText, reloadCount, user])

  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value && value !== 'all') next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const switchRoleTab = (nextRole) => {
    setEditor(null)
    setViewer(null)
    setConfirmAction(null)
    setActionMessage(null)
    updateParams({ subjectRole: nextRole })
  }

  const refresh = () => setReloadCount((count) => count + 1)

  const handleCreateDraft = async ({ sourcePolicy = null } = {}) => {
    if (busy) return
    setBusy(true)
    setActionMessage(null)
    setEditorError('')
    try {
      const body = sourcePolicy
        ? {
            subjectRole: sourcePolicy.subjectRole,
            sourcePolicyId: sourcePolicy._id,
            reason: `Tạo bản nháp mới từ v${sourcePolicy.version}`,
          }
        : {
            subjectRole,
            useDefaultTemplate: true,
            reason: 'Tạo bản nháp từ mẫu chuẩn UC10.7',
          }
      const res = await mutate('/api/admin/report-policies', body)
      const created = res.policy
      setViewer(null)
      setConfirmAction(null)
      setEditor(createDraftEditor(created))
      setActionMessage({
        kind: 'success',
        text: `Đã tạo bản nháp v${created.version} cho ${created.subjectRole === 'tutor' ? 'gia sư' : 'phụ huynh'}.`,
      })
      refresh()
    } catch (error) {
      setActionMessage({ kind: 'error', text: formatApiError(error, 'Không thể tạo bản nháp mới.') })
    } finally {
      setBusy(false)
    }
  }

  const openDraftEditor = (policy) => {
    setViewer(null)
    setConfirmAction(null)
    setEditorError('')
    setEditor(createDraftEditor(policy))
  }

  const openPolicyViewer = (policy) => {
    setEditor(null)
    setConfirmAction(null)
    setViewer(policy)
  }

  const updateReasonRow = (index, field, value) => {
    setEditor((current) => {
      if (!current) return current
      const nextReasons = current.reasons.map((row, idx) => (
        idx === index ? { ...row, [field]: value } : row
      ))
      return { ...current, reasons: nextReasons }
    })
  }

  const addReasonRow = () => {
    setEditor((current) => {
      if (!current) return current
      const newRow = buildNewBlankReason(current.reasons, current.subjectRole)
      const otherIndex = current.reasons.findIndex((item) => item.isOther || item.code === 'OTHER')
      if (otherIndex === -1) {
        return { ...current, reasons: [...current.reasons, newRow] }
      }
      const nextReasons = [
        ...current.reasons.slice(0, otherIndex),
        newRow,
        ...current.reasons.slice(otherIndex),
      ]
      return { ...current, reasons: nextReasons }
    })
  }

  const removeReasonRow = (index) => {
    setEditor((current) => {
      if (!current || current.reasons.length <= 1) return current
      const target = current.reasons[index]
      if (target?.isOther) return current
      return {
        ...current,
        reasons: current.reasons.filter((_row, idx) => idx !== index),
      }
    })
  }

  const applyDefaultTemplateToEditor = () => {
    if (!editor) return
    const template = state.defaults[editor.subjectRole] || []
    if (!template.length) return
    setEditor((current) => (
      current
        ? {
            ...current,
            reasons: template.map((item) => ({
              ...item,
              isOther: Boolean(item.isOther) || item.code === 'OTHER',
              active: item.active !== false,
            })),
          }
        : current
    ))
  }

  const saveDraftEditor = async (event) => {
    event.preventDefault()
    if (!editor || busy) return
    setBusy(true)
    setEditorError('')
    setActionMessage(null)

    try {
      const payload = {
        editVersion: editor.editVersion,
        title: editor.title,
        summary: editor.summary,
        effectiveFrom: editor.effectiveFrom || null,
        reasons: editor.reasons.map((item) => ({
          code: item.code,
          groupCode: item.groupCode,
          groupLabel: item.groupLabel,
          label: item.label,
          penaltyPoints: item.isOther ? 0 : Number(item.penaltyPoints),
          durationDays: item.isOther ? 0 : Number(item.durationDays),
          evidenceRules: item.evidenceRules,
          countsTowardK: item.isOther || editor.subjectRole !== 'tutor' ? false : Boolean(item.countsTowardK),
          isOther: Boolean(item.isOther),
          active: Boolean(item.active),
        })),
        ...(editor.reason.trim() ? { reason: editor.reason.trim() } : {}),
      }
      const res = await mutate(
        `/api/admin/report-policies/${encodeURIComponent(editor.id)}`,
        payload,
        'PATCH',
      )
      const saved = res.policy
      setEditor(createDraftEditor(saved))
      setActionMessage({
        kind: 'success',
        text: `Đã lưu bản nháp v${saved.version} (lần sửa #${saved.editVersion}).`,
      })
      refresh()
    } catch (error) {
      setEditorError(formatApiError(error, 'Không thể lưu bản nháp cấu hình.'))
    } finally {
      setBusy(false)
    }
  }

  const openLifecycleConfirm = (type, policy) => {
    setConfirmAction({ type, policy })
    setConfirmReason('')
    setConfirmError('')
  }

  const submitLifecycleConfirm = async (event) => {
    event.preventDefault()
    if (!confirmAction || busy) return
    if (!confirmReason.trim()) {
      setConfirmError('Vui lòng nhập lý do thao tác.')
      return
    }
    setBusy(true)
    setConfirmError('')
    setActionMessage(null)

    try {
      const { type, policy } = confirmAction
      const endpoint = type === 'publish'
        ? `/api/admin/report-policies/${encodeURIComponent(policy._id)}/publish`
        : `/api/admin/report-policies/${encodeURIComponent(policy._id)}/retire`
      const res = await mutate(endpoint, {
        editVersion: policy.editVersion,
        reason: confirmReason.trim(),
      })
      const updated = res.policy
      if (editor?.id === updated._id) setEditor(null)
      if (viewer?._id === updated._id) setViewer(updated)
      setConfirmAction(null)
      setActionMessage({
        kind: 'success',
        text: type === 'publish'
          ? `Đã công bố phiên bản v${updated.version}. Bản đã công bố trước đó (nếu có) đã chuyển sang ngừng áp dụng.`
          : `Đã ngừng áp dụng phiên bản v${updated.version}.`,
      })
      refresh()
    } catch (error) {
      setConfirmError(formatApiError(error, 'Thao tác không thành công.'))
    } finally {
      setBusy(false)
    }
  }

  const activePolicy = state.activeByRole?.[subjectRole] || null

  return (
    <section className="admin-stack">
      <div className="admin-tabs-bar">
        <div className="admin-tabs" role="tablist" aria-label="Vai trò bị tố cáo">
          {ROLE_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={subjectRole === tab.key}
              className={`admin-tab${subjectRole === tab.key ? ' is-active' : ''}`}
              onClick={() => switchRoleTab(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="button button--primary"
          disabled={busy}
          onClick={() => handleCreateDraft()}
        >
          + Tạo nháp từ mẫu UC10.7
        </button>
      </div>

      {actionMessage ? (
        <p className={`form-message ${actionMessage.kind === 'error' ? 'form-message--error' : 'form-message--success'}`}>
          {actionMessage.text}
        </p>
      ) : null}

      <article className="dashboard-card">
        <div className="dashboard-card__heading">
          <div>
            <h2>Phiên bản đang áp dụng ({subjectRole === 'tutor' ? 'Tố cáo gia sư' : 'Tố cáo phụ huynh'})</h2>
            {activePolicy ? (
              <p className="muted">
                v{activePolicy.version} · {activePolicy.title} · {activePolicy.reasons?.length ?? 0} lý do ·
                Hiệu lực từ {formatVnDateOnly(activePolicy.effectiveFrom)} ·
                Công bố lúc {formatVnDateTime(activePolicy.publishedAt)}
              </p>
            ) : (
              <p className="muted">
                Chưa có phiên bản chính thức nào đang áp dụng cho vai trò này. Hãy tạo bản nháp và công bố để kích hoạt bảng lý do UC10.7.
              </p>
            )}
          </div>
          {activePolicy ? (
            <div className="admin-actions-row">
              <button
                type="button"
                className="button button--outline button--small"
                onClick={() => openPolicyViewer(activePolicy)}
              >
                Xem chi tiết
              </button>
              <button
                type="button"
                className="button button--outline button--small"
                disabled={busy}
                onClick={() => handleCreateDraft({ sourcePolicy: activePolicy })}
              >
                Tạo nháp từ bản đang áp dụng
              </button>
            </div>
          ) : null}
        </div>
      </article>

      {confirmAction ? (
        <article className="dashboard-card">
          <div className="dashboard-card__heading">
            <h2>
              {confirmAction.type === 'publish'
                ? `Công bố phiên bản v${confirmAction.policy.version}`
                : `Ngừng áp dụng phiên bản v${confirmAction.policy.version}`}
            </h2>
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => setConfirmAction(null)}
            >
              Đóng
            </button>
          </div>
          <p className="muted">
            {confirmAction.type === 'publish'
              ? 'Sau khi công bố, cấu hình này trở thành bất biến (không thể sửa trực tiếp) và mọi bản đang áp dụng trước đó của cùng vai trò sẽ tự động ngừng áp dụng.'
              : 'Ngừng áp dụng sẽ dừng sử dụng phiên bản này cho các tố cáo mới, nhưng vẫn giữ nguyên dữ liệu lịch sử để đối chiếu vụ việc.'}
          </p>
          <form className="admin-stack" onSubmit={submitLifecycleConfirm}>
            <div className="form-field">
              <label htmlFor="policy-lifecycle-reason">Lý do thực hiện (bắt buộc)</label>
              <textarea
                id="policy-lifecycle-reason"
                rows={3}
                maxLength={500}
                value={confirmReason}
                onChange={(event) => setConfirmReason(event.target.value)}
                placeholder="Ghi rõ lý do công bố hoặc ngừng áp dụng phiên bản này..."
              />
            </div>
            {confirmError ? <p className="form-message form-message--error">{confirmError}</p> : null}
            <div className="account-form__actions">
              <button
                type="submit"
                className={`button ${confirmAction.type === 'retire' ? 'button--danger' : 'button--primary'}`}
                disabled={busy}
              >
                {busy
                  ? 'Đang xử lý...'
                  : confirmAction.type === 'publish' ? 'Xác nhận công bố' : 'Xác nhận ngừng áp dụng'}
              </button>
              <button
                type="button"
                className="button button--outline"
                disabled={busy}
                onClick={() => setConfirmAction(null)}
              >
                Hủy
              </button>
            </div>
          </form>
        </article>
      ) : null}

      {editor ? (
        <article className="dashboard-card">
          <div className="dashboard-card__heading">
            <div>
              <h2>
                Chỉnh sửa bản nháp v{editor.version} · Lần sửa #{editor.editVersion}
              </h2>
              <p className="muted">
                Mức trừ điểm chuẩn chỉ nhận 5, 10 hoặc 20 điểm. Lý do Khác (OTHER) luôn là 0 điểm để Admin tự quyết định.
              </p>
            </div>
            <div className="admin-actions-row">
              <button
                type="button"
                className="button button--outline button--small"
                disabled={busy}
                onClick={applyDefaultTemplateToEditor}
              >
                Nạp lại mẫu UC10.7
              </button>
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={() => setEditor(null)}
              >
                Đóng trình sửa
              </button>
            </div>
          </div>

          <form className="admin-stack" onSubmit={saveDraftEditor}>
            <div className="account-form__grid">
              <div className="form-field">
                <label htmlFor="policy-title">Tiêu đề phiên bản</label>
                <input
                  id="policy-title"
                  type="text"
                  maxLength={160}
                  value={editor.title}
                  onChange={(event) => setEditor((cur) => ({ ...cur, title: event.target.value }))}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="policy-effective-from">Ngày hiệu lực dự kiến (tùy chọn)</label>
                <input
                  id="policy-effective-from"
                  type="date"
                  value={editor.effectiveFrom}
                  onChange={(event) => setEditor((cur) => ({ ...cur, effectiveFrom: event.target.value }))}
                />
              </div>
            </div>

            <div className="account-form__grid">
              <div className="form-field">
                <label htmlFor="policy-summary">Ghi chú mô tả (tùy chọn)</label>
                <input
                  id="policy-summary"
                  type="text"
                  maxLength={500}
                  value={editor.summary}
                  onChange={(event) => setEditor((cur) => ({ ...cur, summary: event.target.value }))}
                  placeholder="Phạm vi áp dụng hoặc ghi chú nâng cấp phiên bản..."
                />
              </div>
              <div className="form-field">
                <label htmlFor="policy-edit-reason">Lý do cập nhật nháp (tùy chọn)</label>
                <input
                  id="policy-edit-reason"
                  type="text"
                  maxLength={500}
                  value={editor.reason}
                  onChange={(event) => setEditor((cur) => ({ ...cur, reason: event.target.value }))}
                  placeholder="Ghi chú nhật ký chỉnh sửa..."
                />
              </div>
            </div>

            <div className="admin-tabs-bar">
              <strong>Danh sách lý do tố cáo ({editor.reasons.length})</strong>
              <button
                type="button"
                className="button button--outline button--small"
                onClick={addReasonRow}
              >
                + Thêm lý do
              </button>
            </div>

            <div className="offers-table-wrap">
              <table className="offers-table admin-policy-table">
                <thead>
                  <tr>
                    <th>Mã</th>
                    <th>Nhóm</th>
                    <th>Nội dung &amp; Bằng chứng</th>
                    <th>Mức phạt &amp; Hạn</th>
                    <th>Tùy chọn</th>
                  </tr>
                </thead>
                <tbody>
                  {editor.reasons.map((row, idx) => (
                    <tr key={`${row.code}-${idx}`} className="admin-policy-row">
                      <td>
                        <input
                          type="text"
                          aria-label={`Mã lý do dòng ${idx + 1}`}
                          value={row.code}
                          disabled={row.isOther}
                          maxLength={24}
                          onChange={(event) => updateReasonRow(idx, 'code', event.target.value.toUpperCase())}
                        />
                        {row.isOther ? <small className="muted">Cố định Khác</small> : null}
                      </td>
                      <td>
                        <div className="admin-policy-cell-stack">
                          <input
                            type="text"
                            aria-label={`Mã nhóm dòng ${idx + 1}`}
                            placeholder="Mã nhóm"
                            value={row.groupCode}
                            maxLength={40}
                            onChange={(event) => updateReasonRow(idx, 'groupCode', event.target.value)}
                          />
                          <input
                            type="text"
                            aria-label={`Tên nhóm dòng ${idx + 1}`}
                            placeholder="Tên nhóm"
                            value={row.groupLabel}
                            maxLength={80}
                            onChange={(event) => updateReasonRow(idx, 'groupLabel', event.target.value)}
                          />
                        </div>
                      </td>
                      <td>
                        <div className="admin-policy-cell-stack">
                          <input
                            type="text"
                            aria-label={`Tên lý do dòng ${idx + 1}`}
                            placeholder="Mô tả lý do hiển thị cho người gửi"
                            value={row.label}
                            maxLength={200}
                            onChange={(event) => updateReasonRow(idx, 'label', event.target.value)}
                          />
                          <input
                            type="text"
                            aria-label={`Yêu cầu bằng chứng dòng ${idx + 1}`}
                            placeholder="Yêu cầu bằng chứng / hướng dẫn"
                            value={row.evidenceRules}
                            maxLength={500}
                            onChange={(event) => updateReasonRow(idx, 'evidenceRules', event.target.value)}
                          />
                        </div>
                      </td>
                      <td>
                        {row.isOther ? (
                          <div className="admin-policy-cell-stack">
                            <span className="admin-badge">0 điểm (Admin tự quyết)</span>
                            <small className="muted">0 ngày</small>
                          </div>
                        ) : (
                          <div className="admin-policy-cell-stack">
                            <select
                              aria-label={`Mức phạt dòng ${idx + 1}`}
                              value={String(row.penaltyPoints)}
                              onChange={(event) => updateReasonRow(idx, 'penaltyPoints', Number(event.target.value))}
                            >
                              {PENALTY_OPTIONS.map((pts) => (
                                <option key={pts} value={String(pts)}>
                                  -{pts} điểm
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              aria-label={`Số ngày hiệu lực dòng ${idx + 1}`}
                              min={1}
                              max={365}
                              value={row.durationDays}
                              onChange={(event) => updateReasonRow(idx, 'durationDays', Number(event.target.value))}
                            />
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="admin-policy-cell-stack">
                          <label className="admin-checkbox-inline">
                            <input
                              type="checkbox"
                              checked={row.active}
                              onChange={(event) => updateReasonRow(idx, 'active', event.target.checked)}
                            />
                            <span>Bật</span>
                          </label>
                          {editor.subjectRole === 'tutor' && !row.isOther ? (
                            <label className="admin-checkbox-inline">
                              <input
                                type="checkbox"
                                checked={row.countsTowardK}
                                onChange={(event) => updateReasonRow(idx, 'countsTowardK', event.target.checked)}
                              />
                              <span>Tính ngưỡng K</span>
                            </label>
                          ) : null}
                          {!row.isOther && editor.reasons.length > 1 ? (
                            <button
                              type="button"
                              className="button button--danger button--small"
                              onClick={() => removeReasonRow(idx)}
                            >
                              Xóa dòng
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editorError ? <p className="form-message form-message--error">{editorError}</p> : null}

            <div className="account-form__actions">
              <button type="submit" className="button button--primary" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu bản nháp'}
              </button>
              <button
                type="button"
                className="button button--outline"
                disabled={busy}
                onClick={() => setEditor(null)}
              >
                Đóng
              </button>
            </div>
          </form>
        </article>
      ) : null}

      {viewer ? (
        <article className="dashboard-card">
          <div className="dashboard-card__heading">
            <div>
              <h2>
                Chi tiết phiên bản v{viewer.version} · {viewer.title}
              </h2>
              <p className="muted">
                Trạng thái: {STATUS_LABELS[viewer.status] || viewer.status} ·
                Hiệu lực từ: {formatVnDateOnly(viewer.effectiveFrom)} ·
                Phiên bản đã khóa bất biến để đối chiếu vụ việc cũ.
              </p>
            </div>
            <div className="admin-actions-row">
              <button
                type="button"
                className="button button--outline button--small"
                disabled={busy}
                onClick={() => handleCreateDraft({ sourcePolicy: viewer })}
              >
                Tạo nháp từ bản này
              </button>
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={() => setViewer(null)}
              >
                Đóng
              </button>
            </div>
          </div>
          {viewer.lastReason ? (
            <p className="muted">Ghi chú gần nhất: {viewer.lastReason}</p>
          ) : null}
          <div className="offers-table-wrap">
            <table className="offers-table mobile-cards">
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Nhóm</th>
                  <th>Nội dung lý do</th>
                  <th>Bằng chứng gợi ý</th>
                  <th>Mức phạt</th>
                  <th>Hiệu lực</th>
                </tr>
              </thead>
              <tbody>
                {(viewer.reasons || []).map((row) => (
                  <tr key={row.code}>
                    <td data-label="Mã">
                      <strong>{row.code}</strong>
                      {row.countsTowardK ? <div><small className="muted">Tính ngưỡng K</small></div> : null}
                      {!row.active ? <div><small className="muted">Đang tắt</small></div> : null}
                    </td>
                    <td data-label="Nhóm">{row.groupLabel}</td>
                    <td data-label="Nội dung lý do">{row.label}</td>
                    <td data-label="Bằng chứng gợi ý">{row.evidenceRules || '—'}</td>
                    <td data-label="Mức phạt">{row.isOther ? 'Admin tự quyết (0)' : `-${row.penaltyPoints} điểm`}</td>
                    <td data-label="Hiệu lực">{row.isOther ? '—' : `${row.durationDays} ngày`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ) : null}

      <article className="dashboard-card">
        <div className="dashboard-card__heading">
          <h2>Lịch sử phiên bản ({state.items.length})</h2>
        </div>

        <div className="admin-filters">
          <div className="form-field">
            <label htmlFor="policy-filter-status">Trạng thái</label>
            <select
              id="policy-filter-status"
              value={statusFilter}
              onChange={(event) => updateParams({ status: event.target.value })}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="policy-filter-search">Tìm theo tiêu đề hoặc mã lý do</label>
            <input
              id="policy-filter-search"
              type="search"
              value={queryText}
              onChange={(event) => updateParams({ q: event.target.value })}
              placeholder="Ví dụ: T02, Cam kết, v1..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="policy-filter-reset">Thao tác bộ lọc</label>
            <button
              id="policy-filter-reset"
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
          <p className="muted">Đang tải danh sách phiên bản cấu hình...</p>
        ) : state.items.length === 0 ? (
          <div className="empty-state">
            Chưa có phiên bản cấu hình tố cáo nào phù hợp. Nhấn &ldquo;+ Tạo nháp từ mẫu UC10.7&rdquo; để khởi tạo.
          </div>
        ) : (
          <div className="offers-table-wrap">
            <table className="offers-table mobile-cards">
              <thead>
                <tr>
                  <th>Phiên bản</th>
                  <th>Tiêu đề &amp; Ghi chú</th>
                  <th>Số lý do</th>
                  <th>Hiệu lực từ</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {state.items.map((policy) => (
                  <tr key={policy._id}>
                    <td data-label="Phiên bản">
                      <strong>v{policy.version}</strong>
                      <div>
                        <small className="muted">Sửa #{policy.editVersion}</small>
                      </div>
                      {policy.sourceVersion ? (
                        <div>
                          <small className="muted">Từ v{policy.sourceVersion}</small>
                        </div>
                      ) : null}
                    </td>
                    <td data-label="Tiêu đề &amp; Ghi chú">
                      <strong>{policy.title}</strong>
                      {policy.summary ? <div><small className="muted">{policy.summary}</small></div> : null}
                      {policy.lastReason ? <div><small className="muted">{policy.lastReason}</small></div> : null}
                    </td>
                    <td data-label="Số lý do">{policy.reasons?.length ?? 0}</td>
                    <td data-label="Hiệu lực từ">{formatVnDateOnly(policy.effectiveFrom)}</td>
                    <td data-label="Trạng thái">
                      <span className={`admin-badge admin-badge--${policy.status}`}>
                        {STATUS_LABELS[policy.status] || policy.status}
                      </span>
                    </td>
                    <td data-label="Thao tác">
                      <div className="admin-actions-row">
                        {policy.status === 'draft' ? (
                          <>
                            <button
                              type="button"
                              className="button button--outline button--small"
                              onClick={() => openDraftEditor(policy)}
                            >
                              Sửa nháp
                            </button>
                            <button
                              type="button"
                              className="button button--primary button--small"
                              disabled={busy}
                              onClick={() => openLifecycleConfirm('publish', policy)}
                            >
                              Công bố
                            </button>
                            <button
                              type="button"
                              className="button button--danger button--small"
                              disabled={busy}
                              onClick={() => openLifecycleConfirm('retire', policy)}
                            >
                              Ngừng áp dụng
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="button button--outline button--small"
                              onClick={() => openPolicyViewer(policy)}
                            >
                              Xem
                            </button>
                            {policy.status === 'published' ? (
                              <button
                                type="button"
                                className="button button--danger button--small"
                                disabled={busy}
                                onClick={() => openLifecycleConfirm('retire', policy)}
                              >
                                Ngừng áp dụng
                              </button>
                            ) : null}
                          </>
                        )}
                        <button
                          type="button"
                          className="button button--ghost button--small"
                          disabled={busy}
                          onClick={() => handleCreateDraft({ sourcePolicy: policy })}
                        >
                          Nhân bản
                        </button>
                      </div>
                    </td>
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

export default AdminPoliciesPage
