import { useResource } from '../../features/auth/useResource.js'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { formatRating, formatVnd } from '../../utils/tutorFormat.js'

function AdminRanking({ id }) {
  const { mutate } = useAuth()
  const path = '/api/admin/tutors/' + encodeURIComponent(id)
  const { data, error, reload } = useResource(path + '/ranking')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function refresh() {
    setBusy(true)
    try {
      await mutate(path + '/recalculate-ranking', {})
      reload()
      setMessage('Đã tính lại điểm.')
    } catch (err) { setMessage(err.message) }
    finally { setBusy(false) }
  }
  return <section className="admin-impact-box">
    <h3>Điểm ưu tiên gia sư</h3>
    {data?.stats && <>
      <p>Hạng {data.stats.tier} · {Number(data.stats.priorityScore).toFixed(2)} điểm · {data.stats.ratingCount} đánh giá</p>
      <details><summary>Lịch sử cập nhật</summary>
        {!data.history.length && <p>Chưa có thay đổi.</p>}
        {data.history.map(h => <p key={h.revision}>{formatVnDateTime(h.changedAt)} · {h.oldScore} → {h.newScore}</p>)}
      </details>
    </>}
    {(error || message) && <p role="status">{error || message}</p>}
    <button type="button" className="button button--outline button--small" disabled={busy} onClick={refresh}>Tính lại điểm</button>
  </section>
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'Chưa xóa mềm' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'disabled', label: 'Đã khóa toàn tài khoản' },
  { value: 'deleted', label: 'Đã xóa mềm vai trò' },
]

const SORT_OPTIONS = [
  { value: 'created_desc', label: 'Mới tạo nhất' },
  { value: 'created_asc', label: 'Cũ nhất trước' },
  { value: 'name_asc', label: 'Tên A–Z' },
]

const VERIFICATION_OPTIONS = [
  { value: 'all', label: 'Tất cả trạng thái duyệt' },
  { value: 'none', label: 'Chưa nộp hồ sơ' },
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'verified', label: 'Đã xác minh' },
  { value: 'supplement', label: 'Cần bổ sung' },
  { value: 'rejected', label: 'Từ chối' },
]

const VERIFICATION_LABELS = Object.freeze({
  none: 'Chưa nộp hồ sơ',
  pending: 'Chờ duyệt',
  verified: 'Đã xác minh',
  supplement: 'Cần bổ sung',
  rejected: 'Từ chối',
})

const ACTION_LABELS = Object.freeze({
  create: 'Tạo tài khoản',
  update: 'Cập nhật hồ sơ',
  soft_delete_role: 'Xóa mềm vai trò',
  restore_role: 'Khôi phục vai trò',
  disable_account: 'Khóa toàn tài khoản',
  enable_account: 'Mở khóa toàn tài khoản',
})

function formatVnDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function formatVnDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function formatApiError(error, fallback) {
  if (!error) return fallback
  const details = []
  if (error.fields && typeof error.fields === 'object') {
    for (const [key, val] of Object.entries(error.fields)) {
      if (Array.isArray(val) && val.length > 0) {
        details.push(`${key}: ${val.join(', ')}`)
      } else if (typeof val === 'string' && val.trim()) {
        details.push(val.trim())
      }
    }
  }
  if (details.length > 0) return `${error.message || fallback} (${details.join(' · ')})`
  return error.message || fallback
}

function buildEditDraft(account, role) {
  const profile = account?.profile ?? {}
  const draft = {
    name: account?.name || '',
    displayName: profile.displayName || '',
    location: profile.location || '',
    ward: profile.ward || '',
    headline: profile.headline || '',
    phone: profile.phone || '',
    reason: '',
  }
  if (role === 'tutor') {
    draft.birthYear = profile.birthYear ? String(profile.birthYear) : ''
    draft.address = profile.address || ''
    draft.occupation = profile.occupation || ''
    draft.institution = profile.institution || ''
    draft.degree = profile.degree || ''
    draft.major = profile.major || ''
    draft.experience = profile.experience || ''
    draft.method = profile.method || ''
    draft.achievements = profile.achievements || ''
    draft.sessionFee = profile.sessionFee ? String(profile.sessionFee) : ''
    draft.sessionDurationMinutes = profile.sessionDurationMinutes ? String(profile.sessionDurationMinutes) : ''
  }
  return draft
}

function BlockerList({ blockers }) {
  if (!blockers || !blockers.blocked) return null
  const groups = [
    { key: 'activeClasses', label: 'Lớp đang dạy', items: blockers.activeClasses || [] },
    { key: 'heldTokens', label: 'Khoản giữ Token', items: blockers.heldTokens || [] },
    { key: 'pendingPayments', label: 'Đơn Token đang chờ', items: blockers.pendingPayments || [] },
    { key: 'openCases', label: 'Vụ việc đang mở', items: blockers.openCases || [] },
  ].filter((g) => g.items.length > 0)

  if (groups.length === 0) return null
  return (
    <div className="form-message form-message--error" role="alert">
      <strong>Đang có ràng buộc chưa thể xóa mềm vai trò:</strong>
      <ul className="admin-blocker-list">
        {groups.map((group) => (
          <li key={group.key}>
            {group.label}: {group.items.map((code) => <code key={code}>{code}</code>).reduce((acc, el) => (acc === null ? [el] : [...acc, ', ', el]), null)}
          </li>
        ))}
      </ul>
    </div>
  )
}

function AdminAccountsPage({ role }) {
  const isTutor = role === 'tutor'
  const segment = isTutor ? 'tutors' : 'parents'
  const roleLabel = isTutor ? 'gia sư' : 'phụ huynh'
  const endpointBase = `/api/admin/${segment}`

  const { user, mutate } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
    location: '',
    displayName: '',
    ward: '',
    headline: '',
    reason: '',
  })
  const [createError, setCreateError] = useState('')

  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState({ loading: false, error: '', account: null })
  const [editForm, setEditForm] = useState(null)
  const [editError, setEditError] = useState('')

  const [confirmModal, setConfirmModal] = useState(null)
  const [confirmReason, setConfirmReason] = useState('')
  const [confirmError, setConfirmError] = useState('')

  const filters = {
    q: searchParams.get('q') || '',
    status: STATUS_OPTIONS.some((o) => o.value === searchParams.get('status')) ? searchParams.get('status') : 'all',
    sort: SORT_OPTIONS.some((o) => o.value === searchParams.get('sort')) ? searchParams.get('sort') : 'created_desc',
    from: searchParams.get('from') || '',
    to: searchParams.get('to') || '',
    verificationStatus: VERIFICATION_OPTIONS.some((o) => o.value === searchParams.get('verificationStatus'))
      ? searchParams.get('verificationStatus')
      : 'all',
    locked: ['all', 'true', 'false'].includes(searchParams.get('locked')) ? searchParams.get('locked') : 'all',
  }

  const [state, setState] = useState({
    loading: true,
    loadingMore: false,
    error: '',
    items: [],
    total: 0,
    nextCursor: null,
    summary: { active: 0, disabled: 0, deleted: 0, locked: 0 },
  })

  const buildFilterQueryString = useCallback((cursor = '') => {
    const params = new URLSearchParams()
    if (filters.q.trim()) params.set('q', filters.q.trim())
    if (filters.status !== 'all') params.set('status', filters.status)
    if (filters.sort !== 'created_desc') params.set('sort', filters.sort)
    if (filters.from) params.set('from', filters.from)
    if (filters.to) params.set('to', filters.to)
    if (isTutor && filters.verificationStatus !== 'all') {
      params.set('verificationStatus', filters.verificationStatus)
    }
    if (isTutor && filters.locked !== 'all') {
      params.set('locked', filters.locked)
    }
    if (cursor) params.set('cursor', cursor)
    return params.toString()
  }, [filters.q, filters.status, filters.sort, filters.from, filters.to, filters.verificationStatus, filters.locked, isTutor])

  useEffect(() => {
    setSelectedId('')
    setDetail({ loading: false, error: '', account: null })
    setEditForm(null)
    setConfirmModal(null)
    setCreateOpen(false)
    setActionMessage(null)
  }, [role])

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((cur) => ({ ...cur, loading: true, error: '' }))
      try {
        const qs = buildFilterQueryString()
        const payload = await apiRequest(`${endpointBase}${qs ? `?${qs}` : ''}`, {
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
          summary: payload.summary ?? { active: 0, disabled: 0, deleted: 0, locked: 0 },
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((cur) => ({
          ...cur,
          loading: false,
          loadingMore: false,
          error: error.message || `Không thể tải danh sách ${roleLabel}.`,
        }))
      }
    }, 150)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [endpointBase, buildFilterQueryString, reloadCount, user, roleLabel])

  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value && value !== 'all' && !(key === 'sort' && value === 'created_desc')) {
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
      const qs = buildFilterQueryString(state.nextCursor)
      const payload = await apiRequest(`${endpointBase}?${qs}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setState((cur) => ({
        ...cur,
        loadingMore: false,
        items: [...cur.items, ...(payload.items ?? [])],
        total: payload.total ?? cur.total,
        nextCursor: payload.nextCursor ?? null,
        summary: payload.summary ?? cur.summary,
      }))
    } catch (error) {
      setState((cur) => ({
        ...cur,
        loadingMore: false,
        error: error.message || 'Không thể tải thêm danh sách.',
      }))
    }
  }

  const loadAccountDetail = useCallback(async (id) => {
    if (!id) return
    setSelectedId(id)
    setDetail((cur) => ({ ...cur, loading: true, error: '' }))
    setEditError('')
    setConfirmModal(null)
    setConfirmError('')
    try {
      const payload = await apiRequest(`${endpointBase}/${encodeURIComponent(id)}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setDetail({ loading: false, error: '', account: payload.account })
      setEditForm(buildEditDraft(payload.account, role))
    } catch (error) {
      setDetail((cur) => ({
        ...cur,
        loading: false,
        error: error.message || 'Không thể tải chi tiết tài khoản.',
      }))
    }
  }, [endpointBase, role, user])

  const submitCreate = async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setCreateError('')
    setActionMessage(null)

    const payload = {
      name: createForm.name,
      email: createForm.email,
      password: createForm.password,
      ...(createForm.location.trim() ? { location: createForm.location.trim() } : {}),
      ...(createForm.displayName.trim() ? { displayName: createForm.displayName.trim() } : {}),
      ...(createForm.ward.trim() ? { ward: createForm.ward.trim() } : {}),
      ...(createForm.headline.trim() ? { headline: createForm.headline.trim() } : {}),
      ...(createForm.reason.trim() ? { reason: createForm.reason.trim() } : {}),
    }

    try {
      const res = await mutate(endpointBase, payload, 'POST')
      setCreateOpen(false)
      setCreateForm({
        name: '',
        email: '',
        password: '',
        location: '',
        displayName: '',
        ward: '',
        headline: '',
        reason: '',
      })
      setActionMessage({
        kind: 'success',
        text: `Đã tạo tài khoản ${roleLabel} ${res.account.name} (${res.account.id}). ${res.inviteNotice || ''}`.trim(),
      })
      refresh()
      setSelectedId(res.account.id)
      setDetail({ loading: false, error: '', account: res.account })
      setEditForm(buildEditDraft(res.account, role))
    } catch (error) {
      setCreateError(formatApiError(error, `Không thể tạo tài khoản ${roleLabel}.`))
    } finally {
      setBusy(false)
    }
  }

  const submitEdit = async (event) => {
    event.preventDefault()
    const account = detail.account
    if (!account || !editForm || busy) return
    setBusy(true)
    setEditError('')
    setActionMessage(null)

    const baseProfile = account.profile ?? {}
    const patch = {
      version: account.version,
      reason: editForm.reason.trim(),
    }

    if (editForm.name.trim() !== (account.name || '')) patch.name = editForm.name.trim()
    for (const key of ['displayName', 'location', 'ward', 'headline', 'phone']) {
      const nextVal = editForm[key].trim()
      if (nextVal !== (baseProfile[key] || '')) patch[key] = nextVal
    }

    if (isTutor) {
      for (const key of ['address', 'occupation', 'institution', 'degree', 'major', 'experience', 'method', 'achievements']) {
        const nextVal = editForm[key].trim()
        if (nextVal !== (baseProfile[key] || '')) patch[key] = nextVal
      }
      const nextBirth = editForm.birthYear.trim() === '' ? null : Number(editForm.birthYear.trim())
      if (nextBirth !== (baseProfile.birthYear ?? null)) patch.birthYear = nextBirth
      if (editForm.sessionFee.trim() !== '' && Number(editForm.sessionFee.trim()) !== baseProfile.sessionFee) {
        patch.sessionFee = Number(editForm.sessionFee.trim())
      }
      if (
        editForm.sessionDurationMinutes.trim() !== ''
        && Number(editForm.sessionDurationMinutes.trim()) !== baseProfile.sessionDurationMinutes
      ) {
        patch.sessionDurationMinutes = Number(editForm.sessionDurationMinutes.trim())
      }
    }

    try {
      const res = await mutate(`${endpointBase}/${encodeURIComponent(account.id)}`, patch, 'PATCH')
      setDetail({ loading: false, error: '', account: res.account })
      setEditForm(buildEditDraft(res.account, role))
      setActionMessage({ kind: 'success', text: `Đã cập nhật hồ sơ ${roleLabel} (v${res.account.version}).` })
      refresh()
    } catch (error) {
      setEditError(formatApiError(error, 'Không thể lưu cập nhật tài khoản.'))
    } finally {
      setBusy(false)
    }
  }

  const submitConfirmModal = async (event) => {
    event.preventDefault()
    if (!confirmModal || !detail.account || busy) return
    setBusy(true)
    setConfirmError('')
    setActionMessage(null)

    const account = detail.account
    const reason = confirmReason.trim()
    try {
      if (confirmModal.type === 'toggle_status') {
        const nextStatus = account.accountStatus === 'active' ? 'disabled' : 'active'
        await mutate(`/api/admin/accounts/${encodeURIComponent(account.id)}/status`, {
          status: nextStatus,
          version: account.version,
          reason,
        }, 'POST')
        setConfirmModal(null)
        setConfirmReason('')
        setActionMessage({
          kind: 'success',
          text: nextStatus === 'disabled'
            ? `Đã khóa toàn tài khoản ${account.name} và thu hồi phiên đăng nhập.`
            : `Đã mở khóa tài khoản ${account.name}.`,
        })
        refresh()
        await loadAccountDetail(account.id)
      } else if (confirmModal.type === 'soft_delete') {
        const res = await mutate(`${endpointBase}/${encodeURIComponent(account.id)}`, {
          version: account.version,
          reason,
        }, 'DELETE')
        setConfirmModal(null)
        setConfirmReason('')
        setDetail({ loading: false, error: '', account: res.account })
        setEditForm(buildEditDraft(res.account, role))
        setActionMessage({
          kind: 'success',
          text: `Đã xóa mềm vai trò ${roleLabel} của ${account.name}. Sổ Token và lịch sử vẫn được bảo toàn.`,
        })
        refresh()
      } else if (confirmModal.type === 'restore') {
        const res = await mutate(`${endpointBase}/${encodeURIComponent(account.id)}/restore`, {
          version: account.version,
          reason,
        }, 'POST')
        setConfirmModal(null)
        setConfirmReason('')
        setDetail({ loading: false, error: '', account: res.account })
        setEditForm(buildEditDraft(res.account, role))
        const warnText = res.warnings?.length ? ` Lưu ý: ${res.warnings.join(' ')}` : ''
        setActionMessage({
          kind: 'success',
          text: `Đã khôi phục vai trò ${roleLabel} cho ${account.name}.${warnText}`,
        })
        refresh()
      }
    } catch (error) {
      setConfirmError(formatApiError(error, 'Thao tác chưa thành công.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="admin-stack">
      <div className="admin-tabs-bar">
        <div>
          <p className="muted">
            {isTutor
              ? 'Tra cứu hồ sơ, trạng thái xác minh, số dư Token, đánh giá và quyền nhận kết nối của gia sư.'
              : 'Quản lý phụ huynh: tìm kiếm theo mã/tên/email, chỉnh sửa trường cho phép, khóa/mở toàn tài khoản hoặc xóa mềm theo vai trò.'}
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
          {createOpen ? 'Đóng biểu mẫu thêm' : `+ Thêm ${roleLabel}`}
        </button>
      </div>

      {actionMessage && (
        <div className={`form-message form-message--${actionMessage.kind}`} role="status">
          {actionMessage.text}
        </div>
      )}

      <div className="admin-stats-compact">
        <article className="dashboard-card">
          <span className="muted">Đang hoạt động</span>
          <strong>{state.summary.active}</strong>
        </article>
        <article className="dashboard-card">
          <span className="muted">Khóa toàn tài khoản</span>
          <strong>{state.summary.disabled}</strong>
        </article>
        <article className="dashboard-card">
          <span className="muted">Đã xóa mềm vai trò</span>
          <strong>{state.summary.deleted}</strong>
        </article>
        <article className="dashboard-card">
          <span className="muted">{isTutor ? 'Khóa do 4 vụ việc' : 'Kết quả khớp lọc'}</span>
          <strong>{isTutor ? state.summary.locked : state.total}</strong>
        </article>
      </div>

      {createOpen && (
        <form className="dashboard-card admin-stack" onSubmit={submitCreate}>
          <div className="dashboard-card__heading">
            <h2>Thêm tài khoản {roleLabel}</h2>
            <button type="button" className="button button--ghost button--small" onClick={() => setCreateOpen(false)}>
              Đóng
            </button>
          </div>
          <p className="admin-integration-note" role="note">
            Chưa cấu hình dịch vụ gửi thư mời tự động. Không thể tự nâng quyền quản trị hoặc bỏ qua bước xác minh gia sư.
          </p>
          {createError && <div className="form-message form-message--error" role="alert">{createError}</div>}
          <div className="account-form__grid">
            <label className="form-field">
              <span>Họ và tên *</span>
              <input
                required
                minLength={2}
                maxLength={80}
                value={createForm.name}
                onChange={(e) => setCreateForm((c) => ({ ...c, name: e.target.value }))}
              />
            </label>
            <label className="form-field">
              <span>Email đăng nhập *</span>
              <input
                type="email"
                required
                maxLength={254}
                value={createForm.email}
                onChange={(e) => setCreateForm((c) => ({ ...c, email: e.target.value }))}
              />
            </label>
            <label className="form-field">
              <span>Mật khẩu khởi tạo (12–128 ký tự) *</span>
              <input
                type="password"
                required
                minLength={12}
                maxLength={128}
                value={createForm.password}
                onChange={(e) => setCreateForm((c) => ({ ...c, password: e.target.value }))}
              />
            </label>
            <label className="form-field">
              <span>Khu vực (Tỉnh / Thành)</span>
              <input
                maxLength={100}
                value={createForm.location}
                onChange={(e) => setCreateForm((c) => ({ ...c, location: e.target.value }))}
                placeholder="Ví dụ: Hà Nội"
              />
            </label>
            <label className="form-field">
              <span>Tên hiển thị</span>
              <input
                maxLength={100}
                value={createForm.displayName}
                onChange={(e) => setCreateForm((c) => ({ ...c, displayName: e.target.value }))}
              />
            </label>
            <label className="form-field">
              <span>Phường / Xã</span>
              <input
                maxLength={100}
                value={createForm.ward}
                onChange={(e) => setCreateForm((c) => ({ ...c, ward: e.target.value }))}
              />
            </label>
          </div>
          <label className="form-field">
            <span>Giới thiệu ngắn</span>
            <input
              maxLength={160}
              value={createForm.headline}
              onChange={(e) => setCreateForm((c) => ({ ...c, headline: e.target.value }))}
            />
          </label>
          <label className="form-field">
            <span>Ghi chú tạo tài khoản (lưu nhật ký)</span>
            <input
              maxLength={1000}
              value={createForm.reason}
              onChange={(e) => setCreateForm((c) => ({ ...c, reason: e.target.value }))}
              placeholder="Ví dụ: Tạo hồ sơ hỗ trợ người dùng mới"
            />
          </label>
          <div className="account-form__actions">
            <button type="submit" className="button button--primary" disabled={busy}>
              {busy ? 'Đang tạo…' : `Tạo tài khoản ${roleLabel}`}
            </button>
          </div>
        </form>
      )}

      <div className={`admin-split${selectedId ? ' has-selection' : ''}`}>
        <article className="dashboard-card admin-stack">
          <div className="admin-filters">
            <label className="form-field">
              <span>Tìm tên, mã, email, khu vực</span>
              <input
                type="search"
                value={filters.q}
                onChange={(e) => updateParams({ q: e.target.value })}
                placeholder="Nhập tên, email hoặc ID"
              />
            </label>
            <label className="form-field">
              <span>Trạng thái tài khoản</span>
              <select
                value={filters.status}
                onChange={(e) => updateParams({ status: e.target.value })}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Sắp xếp</span>
              <select
                value={filters.sort}
                onChange={(e) => updateParams({ sort: e.target.value })}
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Từ ngày tạo</span>
              <input
                type="date"
                value={filters.from}
                onChange={(e) => updateParams({ from: e.target.value })}
              />
            </label>
            <label className="form-field">
              <span>Đến ngày tạo</span>
              <input
                type="date"
                value={filters.to}
                onChange={(e) => updateParams({ to: e.target.value })}
              />
            </label>
            {isTutor && (
              <>
                <label className="form-field">
                  <span>Duyệt hồ sơ</span>
                  <select
                    value={filters.verificationStatus}
                    onChange={(e) => updateParams({ verificationStatus: e.target.value })}
                  >
                    {VERIFICATION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>Khóa do 4 vụ việc</span>
                  <select
                    value={filters.locked}
                    onChange={(e) => updateParams({ locked: e.target.value })}
                  >
                    <option value="all">Tất cả</option>
                    <option value="true">Đang bị khóa 4 vụ</option>
                    <option value="false">Chưa chạm ngưỡng khóa</option>
                  </select>
                </label>
              </>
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
            <p role="status">Đang tải danh sách {roleLabel}…</p>
          ) : state.items.length === 0 ? (
            <p className="empty-state">Không có tài khoản {roleLabel} nào khớp bộ lọc.</p>
          ) : (
            <>
              <div className="offers-table-wrap">
                <table className={`offers-table account-list${isTutor ? ' tutor-list' : ''}`}>
                  <thead>
                    <tr>
                      <th>Tài khoản</th>
                      <th>Email &amp; Khu vực</th>
                      <th>Kết nối / Lớp</th>
                      <th>Ngày tạo</th>
                      <th>Trạng thái</th>
                      {isTutor && (
                        <>
                          <th>Xác minh</th>
                          <th>Số dư Token</th>
                          <th>Điểm sao</th>
                          <th>Nhận kết nối</th>
                        </>
                      )}
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.items.map((item) => (
                      <tr key={item.id} className={selectedId === item.id ? 'is-selected' : ''}>
                        <td>
                          <strong>{item.name}</strong>
                          <div><code>{item.id}</code></div>
                          {item.roles.length > 1 && <span className="admin-badge">Hai vai trò</span>}
                        </td>
                        <td>
                          <div>{item.email}</div>
                          <small className="muted">{item.location || 'Chưa cập nhật khu vực'}</small>
                        </td>
                        <td>
                          {item.connectionsCount} kết nối
                          <div><small className="muted">{item.activeClassesCount} lớp đang học</small></div>
                        </td>
                        <td data-label="Ngày tạo">{formatVnDate(item.createdAt)}</td>
                        <td>
                          <div className="admin-actions-row">
                            <span
                              className={`admin-badge admin-badge--${
                                item.isDeleted ? 'rejected' : item.accountStatus === 'disabled' ? 'confirmed' : 'published'
                              }`}
                            >
                              {item.isDeleted
                                ? 'Đã xóa mềm'
                                : item.accountStatus === 'disabled'
                                  ? 'Đã khóa tài khoản'
                                  : 'Hoạt động'}
                            </span>
                            {isTutor && item.tutorLocked && (
                              <span className="admin-badge admin-badge--confirmed">Khóa 4 vụ</span>
                            )}
                          </div>
                        </td>
                        {isTutor && (
                          <>
                            <td data-label="Xác minh">
                              <span className="admin-badge">
                                {VERIFICATION_LABELS[item.verificationStatus] || item.verificationStatus}
                              </span>
                            </td>
                            <td data-label="Token">
                              {item.walletRestricted ? (
                                <small className="muted">Ẩn (thiếu quyền tokens)</small>
                              ) : (
                                <>
                                  <strong>{item.wallet?.available ?? 0}</strong> khả dụng
                                  <div><small className="muted">Giữ {item.wallet?.held ?? 0} · Dùng {item.wallet?.used ?? 0}</small></div>
                                </>
                              )}
                            </td>
                            <td data-label="Điểm sao">
                              {item.rating?.ratingCount > 0 ? (
                                <>
                                  <strong>{formatRating(item.rating.ratingAvg)}</strong> ({item.rating.ratingCount})
                                </>
                              ) : (
                                <small className="muted">Chưa có đánh giá</small>
                              )}
                            </td>
                            <td data-label="Nhận kết nối">
                              <span className={`admin-badge admin-badge--${item.canReceiveConnections ? 'published' : 'retired'}`}>
                                {item.canReceiveConnections ? 'Được phép' : 'Bị hạn chế'}
                              </span>
                            </td>
                          </>
                        )}
                        <td>
                          <button
                            type="button"
                            className="button button--outline button--small"
                            onClick={() => loadAccountDetail(item.id)}
                          >
                            Chi tiết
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
          <aside className="dashboard-card admin-detail-panel admin-stack" aria-label={`Chi tiết ${roleLabel}`}>
            <div className="dashboard-card__heading">
              <div>
                <span className="eyebrow">Chi tiết tài khoản · {isTutor ? 'Gia sư' : 'Phụ huynh'}</span>
                <h2>{detail.account?.name || 'Đang tải…'}</h2>
              </div>
              <button
                type="button"
                className="button button--outline button--small"
                onClick={() => {
                  setSelectedId('')
                  setDetail({ loading: false, error: '', account: null })
                  setEditForm(null)
                  setConfirmModal(null)
                }}
              >
                ← Quay lại
              </button>
            </div>

            {detail.loading ? (
              <p role="status">Đang tải thông tin chi tiết…</p>
            ) : detail.error ? (
              <div className="form-message form-message--error" role="alert">
                <span>{detail.error}</span>{' '}
                <button type="button" className="button button--outline button--small" onClick={() => loadAccountDetail(selectedId)}>
                  Thử lại
                </button>
              </div>
            ) : detail.account && (
              <>
                <div className="admin-impact-box">
                  <p>
                    <strong>Mã đối tượng:</strong> <code>{detail.account.id}</code> ·{' '}
                    <strong>Phiên bản:</strong> <code>v{detail.account.version}</code>
                  </p>
                  <p>
                    <strong>Email:</strong> {detail.account.email} ·{' '}
                    <strong>Vai trò sở hữu:</strong> {detail.account.roles.join(', ')}
                  </p>
                  <p>
                    <strong>Trạng thái toàn tài khoản:</strong>{' '}
                    {detail.account.accountStatus === 'active' ? 'Đang hoạt động' : 'Đã khóa (disabled)'} ·{' '}
                    <strong>Vai trò {roleLabel}:</strong> {detail.account.isDeleted ? 'Đã xóa mềm' : 'Đang mở'}
                  </p>
                  {isTutor && (
                    <p>
                      <strong>Xác minh:</strong> {VERIFICATION_LABELS[detail.account.verificationStatus] || 'Chưa nộp'} ·{' '}
                      <strong>Sự cố:</strong> {detail.account.incidentsCount}/4 vụ ·{' '}
                      <strong>Quyền nhận kết nối:</strong> {detail.account.canReceiveConnections ? 'Được phép' : 'Không được phép'}
                    </p>
                  )}
                  {isTutor && (
                    <p>
                      <strong>Token:</strong>{' '}
                      {detail.account.walletRestricted
                        ? 'Ẩn do thiếu quyền tokens'
                        : `${detail.account.wallet.available} khả dụng · ${detail.account.wallet.held} đang giữ · ${detail.account.wallet.used} đã dùng · ${detail.account.wallet.refunded} bồi hoàn`}
                    </p>
                  )}
                </div>

                {isTutor && !detail.account.isDeleted && <AdminRanking key={detail.account.id} id={detail.account.id} />}
                {(detail.account.accountStatus === 'disabled' || (isTutor && detail.account.tutorLocked)) && (
                  <div className="form-message form-message--error" role="note">
                    {detail.account.accountStatus === 'disabled' && (
                      <div>Tài khoản đang bị khóa toàn hệ thống (`disabled`). Cần mở khóa riêng để người dùng đăng nhập lại.</div>
                    )}
                    {isTutor && detail.account.tutorLocked && (
                      <div>Vai trò gia sư đang bị khóa do có {detail.account.incidentsCount} vụ vi phạm có căn cứ (chỉ gỡ khi đảo quyết định ở mục Vụ việc).</div>
                    )}
                  </div>
                )}

                {detail.account.isDeleted && detail.account.roleDeletion && (
                  <div className="admin-integration-note">
                    Vai trò đã xóa mềm lúc {formatVnDateTime(detail.account.roleDeletion.deletedAt)} · Lý do:{' '}
                    {detail.account.roleDeletion.reason}
                  </div>
                )}

                <BlockerList blockers={detail.account.blockers} />

                <div className="admin-actions-row">
                  <button
                    type="button"
                    className={`button button--small ${detail.account.accountStatus === 'active' ? 'button--outline' : 'button--primary'}`}
                    disabled={busy}
                    onClick={() => {
                      setConfirmError('')
                      setConfirmReason('')
                      setConfirmModal({ type: 'toggle_status' })
                    }}
                  >
                    {detail.account.accountStatus === 'active' ? 'Khóa toàn tài khoản' : 'Mở toàn tài khoản'}
                  </button>

                  {detail.account.isDeleted ? (
                    <button
                      type="button"
                      className="button button--primary button--small"
                      disabled={busy}
                      onClick={() => {
                        setConfirmError('')
                        setConfirmReason('')
                        setConfirmModal({ type: 'restore' })
                      }}
                    >
                      Khôi phục vai trò {roleLabel}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button button--danger button--small"
                      disabled={busy}
                      onClick={() => {
                        setConfirmError('')
                        setConfirmReason('')
                        setConfirmModal({ type: 'soft_delete' })
                      }}
                    >
                      Xóa mềm vai trò {roleLabel}
                    </button>
                  )}
                </div>

                {confirmModal && (
                  <form className="dashboard-card admin-stack" onSubmit={submitConfirmModal}>
                    <div className="dashboard-card__heading">
                      <h3>
                        {confirmModal.type === 'toggle_status'
                          ? (detail.account.accountStatus === 'active' ? 'Xác nhận khóa toàn tài khoản' : 'Xác nhận mở khóa tài khoản')
                          : confirmModal.type === 'soft_delete'
                            ? `Xác nhận xóa mềm vai trò ${roleLabel}`
                            : `Xác nhận khôi phục vai trò ${roleLabel}`}
                      </h3>
                      <button
                        type="button"
                        className="button button--ghost button--small"
                        onClick={() => setConfirmModal(null)}
                      >
                        Hủy
                      </button>
                    </div>
                    <p>
                      Đối tượng: <code>{detail.account.id}</code> · Phiên bản hiện hành: <code>v{detail.account.version}</code>
                    </p>
                    <p className="muted">
                      {confirmModal.type === 'toggle_status'
                        ? 'Phạm vi: toàn tài khoản (áp dụng cho cả hai vai trò nếu người dùng có hai hồ sơ, thu hồi phiên và socket hiện tại).'
                        : confirmModal.type === 'soft_delete'
                          ? 'Phạm vi: chỉ ẩn và thu hồi quyền vai trò này; vẫn giữ nguyên sổ Token, lịch sử kết nối và bằng chứng. Từ chối nếu còn lớp đang dạy, khoản giữ, đơn chờ hoặc vụ việc mở.'
                          : 'Phạm vi: khôi phục vai trò đã xóa mềm; vẫn giữ nguyên các lý do khóa độc lập (nếu tài khoản đang khóa hoặc đủ 4 vụ).'}
                    </p>
                    {confirmError && <div className="form-message form-message--error" role="alert">{confirmError}</div>}
                    <label className="form-field">
                      <span>Lý do thao tác (bắt buộc) *</span>
                      <input
                        required
                        maxLength={1000}
                        value={confirmReason}
                        onChange={(e) => setConfirmReason(e.target.value)}
                        placeholder="Nhập lý do rõ ràng để lưu nhật ký quản trị"
                      />
                    </label>
                    <div className="account-form__actions">
                      <button type="submit" className="button button--primary button--small" disabled={busy}>
                        {busy ? 'Đang xử lý…' : 'Xác nhận thực hiện'}
                      </button>
                    </div>
                  </form>
                )}

                {!detail.account.isDeleted && editForm && (
                  <form className="admin-stack" onSubmit={submitEdit}>
                    <h3>Cập nhật thông tin cho phép</h3>
                    <p className="muted">
                      Không sửa trực tiếp điểm sao, số dư Token, mật khẩu hay trạng thái xác minh. Khi thay đổi giấy tờ, gia sư cần nộp lại hồ sơ xác minh.
                    </p>
                    {editError && (
                      <div className="form-message form-message--error" role="alert">
                        <span>{editError}</span>{' '}
                        <button
                          type="button"
                          className="button button--outline button--small"
                          onClick={() => loadAccountDetail(detail.account.id)}
                        >
                          Tải lại mới nhất
                        </button>
                      </div>
                    )}
                    <div className="account-form__grid">
                      <label className="form-field">
                        <span>Họ tên tài khoản *</span>
                        <input
                          required
                          minLength={2}
                          maxLength={80}
                          value={editForm.name}
                          onChange={(e) => setEditForm((c) => ({ ...c, name: e.target.value }))}
                        />
                      </label>
                      <label className="form-field">
                        <span>Tên hiển thị</span>
                        <input
                          maxLength={100}
                          value={editForm.displayName}
                          onChange={(e) => setEditForm((c) => ({ ...c, displayName: e.target.value }))}
                        />
                      </label>
                      <label className="form-field">
                        <span>Khu vực</span>
                        <input
                          maxLength={100}
                          value={editForm.location}
                          onChange={(e) => setEditForm((c) => ({ ...c, location: e.target.value }))}
                        />
                      </label>
                      <label className="form-field">
                        <span>Phường / Xã</span>
                        <input
                          maxLength={100}
                          value={editForm.ward}
                          onChange={(e) => setEditForm((c) => ({ ...c, ward: e.target.value }))}
                        />
                      </label>
                      <label className="form-field">
                        <span>Số điện thoại</span>
                        <input
                          maxLength={100}
                          value={editForm.phone}
                          onChange={(e) => setEditForm((c) => ({ ...c, phone: e.target.value }))}
                        />
                      </label>
                      <label className="form-field">
                        <span>Giới thiệu ngắn</span>
                        <input
                          maxLength={160}
                          value={editForm.headline}
                          onChange={(e) => setEditForm((c) => ({ ...c, headline: e.target.value }))}
                        />
                      </label>
                      {isTutor && (
                        <>
                          <label className="form-field">
                            <span>Năm sinh</span>
                            <input
                              type="number"
                              min={1940}
                              max={new Date().getFullYear()}
                              value={editForm.birthYear}
                              onChange={(e) => setEditForm((c) => ({ ...c, birthYear: e.target.value }))}
                            />
                          </label>
                          <label className="form-field">
                            <span>Địa chỉ chi tiết (ẩn công khai)</span>
                            <input
                              maxLength={100}
                              value={editForm.address}
                              onChange={(e) => setEditForm((c) => ({ ...c, address: e.target.value }))}
                            />
                          </label>
                          <label className="form-field">
                            <span>Nghề nghiệp</span>
                            <input
                              maxLength={100}
                              value={editForm.occupation}
                              onChange={(e) => setEditForm((c) => ({ ...c, occupation: e.target.value }))}
                            />
                          </label>
                          <label className="form-field">
                            <span>Trường / Cơ quan</span>
                            <input
                              maxLength={100}
                              value={editForm.institution}
                              onChange={(e) => setEditForm((c) => ({ ...c, institution: e.target.value }))}
                            />
                          </label>
                          <label className="form-field">
                            <span>Bằng cấp</span>
                            <input
                              maxLength={100}
                              value={editForm.degree}
                              onChange={(e) => setEditForm((c) => ({ ...c, degree: e.target.value }))}
                            />
                          </label>
                          <label className="form-field">
                            <span>Chuyên ngành</span>
                            <input
                              maxLength={100}
                              value={editForm.major}
                              onChange={(e) => setEditForm((c) => ({ ...c, major: e.target.value }))}
                            />
                          </label>
                        </>
                      )}
                    </div>
                    {isTutor && (
                      <>
                        <label className="form-field">
                          <span>Kinh nghiệm giảng dạy</span>
                          <textarea
                            maxLength={1000}
                            value={editForm.experience}
                            onChange={(e) => setEditForm((c) => ({ ...c, experience: e.target.value }))}
                          />
                        </label>
                        <label className="form-field">
                          <span>Phương pháp giảng dạy</span>
                          <textarea
                            maxLength={1000}
                            value={editForm.method}
                            onChange={(e) => setEditForm((c) => ({ ...c, method: e.target.value }))}
                          />
                        </label>
                        <label className="form-field">
                          <span>Thành tích nổi bật</span>
                          <textarea
                            maxLength={1000}
                            value={editForm.achievements}
                            onChange={(e) => setEditForm((c) => ({ ...c, achievements: e.target.value }))}
                          />
                        </label>
                        {Array.isArray(detail.account.profile?.offers) && detail.account.profile.offers.length > 0 && (
                          <div className="admin-impact-box">
                            <strong>Bảng giá theo môn hiện có ({detail.account.profile.offers.length})</strong>
                            {detail.account.profile.offers.map((row, idx) => (
                              <small key={`${row.subject}-${row.level}-${idx}`}>
                                {row.subject} ({row.level}) — {formatVnd(row.fee)} / {row.minutes} phút
                              </small>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                    <label className="form-field">
                      <span>Lý do chỉnh sửa (bắt buộc) *</span>
                      <input
                        required
                        maxLength={1000}
                        value={editForm.reason}
                        onChange={(e) => setEditForm((c) => ({ ...c, reason: e.target.value }))}
                        placeholder="Ghi rõ lý do sửa hồ sơ"
                      />
                    </label>
                    <div className="account-form__actions">
                      <button type="submit" className="button button--primary button--small" disabled={busy}>
                        {busy ? 'Đang lưu…' : 'Lưu chỉnh sửa'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="admin-stack">
                  <h3>Lịch sử xử lý tài khoản ({detail.account.history?.length ?? 0})</h3>
                  {!detail.account.history?.length ? (
                    <p className="muted">Chưa có ghi nhận xử lý quản trị cho tài khoản này.</p>
                  ) : (
                    <div className="admin-timeline">
                      {detail.account.history.map((row) => (
                        <div key={row.id} className="admin-timeline__item">
                          <div>
                            <strong>{ACTION_LABELS[row.action] || row.action}</strong>{' '}
                            <small className="muted">
                              · {formatVnDateTime(row.createdAt)} · bởi {row.actorName || row.actorId}
                              {row.version !== null ? ` · v${row.version}` : ''}
                            </small>
                          </div>
                          {row.reason && <div>{row.reason}</div>}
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

export default AdminAccountsPage
