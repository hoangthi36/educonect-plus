import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import ReportModal from '../components/ReportModal.jsx'
import { apiRequest } from '../features/auth/api.js'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useTutorAccess } from '../features/auth/useTutorAccess.js'
import {
  POST_IMAGE_STATUS_LABELS,
  POST_STATUS_LABELS,
  canConnectFromPost,
  formatPostDate,
} from '../utils/postFormat.js'
import { formatRating, formatVnd, levelSuggestions } from '../utils/tutorFormat.js'

const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const MAX_IMAGES = 4
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png'])

const PUBLIC_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'parent_need', label: 'Nhu cầu phụ huynh' },
  { key: 'tutor_promo', label: 'Giới thiệu gia sư' },
]

const MINE_STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'published', label: 'Đang hiển thị' },
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'needs_edit', label: 'Cần sửa' },
  { value: 'draft', label: 'Nháp' },
  { value: 'hidden', label: 'Đang ẩn' },
  { value: 'closed', label: 'Đã đóng' },
]

function emptyEditor() {
  return {
    mode: 'create',
    preview: false,
    id: '',
    version: 1,
    status: 'published',
    title: '',
    subject: '',
    level: '',
    location: '',
    schedule: '',
    fee: '',
    content: '',
    images: [],
    pendingFiles: [],
  }
}

function editorFromPost(post) {
  return {
    mode: 'edit',
    preview: false,
    id: post._id,
    version: post.version,
    status: post.status,
    title: post.title || '',
    subject: post.subject || '',
    level: post.level || '',
    location: post.location || '',
    schedule: post.schedule || '',
    fee: Number.isFinite(post.fee) ? String(post.fee) : '',
    content: post.content || '',
    images: Array.isArray(post.images) ? post.images : [],
    pendingFiles: [],
  }
}

function formatError(error, fallback) {
  if (!error) return fallback
  const fieldMsgs = error.fields && typeof error.fields === 'object'
    ? Object.values(error.fields).filter(Boolean)
    : []
  if (fieldMsgs.length > 0) return `${error.message || fallback} (${fieldMsgs[0]})`
  return error.message || fallback
}

function PostsPage() {
  const { user, mutate, upload } = useAuth()
  const restriction = useTutorAccess()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState(null)
  const [editor, setEditor] = useState(null)
  const [editorError, setEditorError] = useState('')
  const [closingPost, setClosingPost] = useState(null)
  const [reportPost, setReportPost] = useState(null)
  const loadMoreAbortRef = useRef(null)

  const canManageOwn = user?.role === 'parent' || user?.role === 'tutor'
  const rawTab = searchParams.get('tab') || 'all'
  const tab = rawTab === 'mine' && canManageOwn
    ? 'mine'
    : (['parent_need', 'tutor_promo'].includes(rawTab) ? rawTab : 'all')

  const q = searchParams.get('q') ?? ''
  const subject = searchParams.get('subject') ?? ''
  const level = searchParams.get('level') ?? ''
  const location = searchParams.get('location') ?? ''
  const minFee = searchParams.get('minFee') ?? ''
  const maxFee = searchParams.get('maxFee') ?? ''
  const rawMineStatus = searchParams.get('status') || 'all'
  const mineStatus = MINE_STATUS_OPTIONS.some((o) => o.value === rawMineStatus) ? rawMineStatus : 'all'

  const queryKey = useMemo(() => {
    const params = new URLSearchParams()
    if (tab === 'mine') {
      if (mineStatus !== 'all') params.set('status', mineStatus)
      return params.toString()
    }
    if (tab !== 'all') params.set('kind', tab)
    if (q.trim()) params.set('q', q.trim())
    if (subject.trim()) params.set('subject', subject.trim())
    if (level.trim()) params.set('level', level.trim())
    if (location.trim()) params.set('location', location.trim())
    if (minFee.trim()) params.set('minFee', minFee.trim())
    if (maxFee.trim()) params.set('maxFee', maxFee.trim())
    params.set('limit', '12')
    return params.toString()
  }, [tab, mineStatus, q, subject, level, location, minFee, maxFee])

  const [state, setState] = useState({
    loading: true,
    loadingMore: false,
    error: '',
    items: [],
    total: 0,
    nextCursor: null,
    complianceC: null,
  })

  useEffect(() => {
    loadMoreAbortRef.current?.abort()
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setState((cur) => ({ ...cur, loading: true, error: '' }))
      try {
        const endpoint = tab === 'mine'
          ? `/api/posts/mine${queryKey ? `?${queryKey}` : ''}`
          : `/api/posts?${queryKey}`
        const payload = await apiRequest(endpoint, {
          signal: controller.signal,
          headers: tab === 'mine' && user ? { 'x-active-role': user.role } : {},
        })
        if (controller.signal.aborted) return

        setState({
          loading: false,
          loadingMore: false,
          error: '',
          items: payload.items ?? [],
          total: payload.total ?? 0,
          nextCursor: payload.nextCursor ?? null,
          complianceC: payload.complianceC ?? null,
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setState((cur) => ({
          ...cur,
          loading: false,
          loadingMore: false,
          error: error.message || 'Không thể tải bảng tin bài đăng.',
        }))
      }
    }, 150)

    return () => {
      clearTimeout(timer)
      controller.abort()
      loadMoreAbortRef.current?.abort()
    }
  }, [tab, queryKey, reloadCount, user])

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
    if (tab === 'mine' || !state.nextCursor || state.loadingMore) return
    loadMoreAbortRef.current?.abort()
    const controller = new AbortController()
    loadMoreAbortRef.current = controller
    setState((cur) => ({ ...cur, loadingMore: true }))
    try {
      const payload = await apiRequest(
        `/api/posts?${queryKey}&cursor=${encodeURIComponent(state.nextCursor)}`,
        { signal: controller.signal },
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
      setState((cur) => ({ ...cur, loadingMore: false }))
      setActionMessage({ kind: 'error', text: error.message || 'Không thể tải thêm bài đăng.' })
    }
  }

  const openCreateEditor = () => {
    setEditorError('')
    setActionMessage(null)
    setClosingPost(null)
    setEditor(emptyEditor())
  }

  const openEditEditor = async (post) => {
    if (busy) return
    setEditorError('')
    setActionMessage(null)
    setClosingPost(null)
    try {
      const payload = await apiRequest(`/api/posts/${encodeURIComponent(post._id)}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setEditor(editorFromPost(payload.post))
    } catch (error) {
      setActionMessage({ kind: 'error', text: formatError(error, 'Không thể mở chi tiết bài đăng để sửa.') })
    }
  }

  const validateSelectedFiles = (fileList, currentCount = 0) => {
    const picked = Array.from(fileList || [])
    if (currentCount + picked.length > MAX_IMAGES) {
      setEditorError(`Mỗi bài đăng chỉ đính kèm tối đa ${MAX_IMAGES} ảnh JPG hoặc PNG.`)
      return null
    }
    for (const file of picked) {
      if (!ALLOWED_MIME_TYPES.has(file.type)) {
        setEditorError('Chỉ hỗ trợ ảnh định dạng JPG hoặc PNG.')
        return null
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setEditorError(`Ảnh "${file.name}" vượt quá giới hạn 3 MB.`)
        return null
      }
    }
    return picked
  }

  const handleSelectPendingFiles = (event) => {
    const input = event.target
    if (!editor) return
    setEditorError('')
    const valid = validateSelectedFiles(input.files, editor.pendingFiles.length)
    input.value = ''
    if (!valid) return
    setEditor((cur) => ({ ...cur, pendingFiles: [...cur.pendingFiles, ...valid] }))
  }

  const handleUploadInEditor = async (event) => {
    const input = event.target
    if (!editor || editor.mode !== 'edit' || busy) {
      input.value = ''
      return
    }
    const valid = validateSelectedFiles(input.files, editor.images.length)
    input.value = ''
    if (!valid || valid.length === 0) return

    setBusy(true)
    setEditorError('')
    try {
      for (const file of valid) {
        await upload(`/api/posts/${encodeURIComponent(editor.id)}/images`, file)
      }
      const reloaded = await apiRequest(`/api/posts/${encodeURIComponent(editor.id)}`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      setEditor(editorFromPost(reloaded.post))
      setActionMessage({
        kind: 'success',
        text: 'Đã tải ảnh lên. Ảnh ở trạng thái kiểm tra OCR/chờ duyệt và chưa hiển thị công khai nếu chưa sạch.',
      })
      refresh()
    } catch (error) {
      setEditorError(error.message || 'Không thể tải ảnh lên.')
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteImageInEditor = async (imageId) => {
    if (!editor || editor.mode !== 'edit' || busy) return
    setBusy(true)
    setEditorError('')
    try {
      const res = await mutate(
        `/api/posts/${encodeURIComponent(editor.id)}/images/${encodeURIComponent(imageId)}`,
        undefined,
        'DELETE',
      )
      setEditor(editorFromPost(res.post))
      setActionMessage({ kind: 'success', text: 'Đã xóa ảnh khỏi bài đăng.' })
      refresh()
    } catch (error) {
      setEditorError(formatError(error, 'Không thể xóa ảnh.'))
    } finally {
      setBusy(false)
    }
  }

  const submitEditor = async (saveAsDraft = false) => {
    if (!editor || busy) return
    setBusy(true)
    setEditorError('')
    setActionMessage(null)

    const feeTrimmed = editor.fee.trim()
    const feeValue = feeTrimmed === '' ? null : Number(feeTrimmed)
    if (feeTrimmed !== '' && (!Number.isSafeInteger(feeValue) || feeValue <= 0)) {
      setEditorError('Mức học phí phải là số nguyên dương (VNĐ) hoặc để trống.')
      setBusy(false)
      return
    }

    try {
      if (editor.mode === 'create') {
        const created = await mutate('/api/posts', {
          title: editor.title,
          subject: editor.subject,
          level: editor.level,
          location: editor.location,
          schedule: editor.schedule,
          fee: feeValue,
          content: editor.content,
          saveAsDraft,
        })
        const createdPost = created.post
        const pendingFiles = editor.pendingFiles || []
        if (pendingFiles.length > 0) {
          try {
            for (const file of pendingFiles) {
              await upload(`/api/posts/${encodeURIComponent(createdPost._id)}/images`, file)
            }
          } catch (uploadError) {
            const reloaded = await apiRequest(`/api/posts/${encodeURIComponent(createdPost._id)}`, {
              headers: user ? { 'x-active-role': user.role } : {},
            })
            setEditor(editorFromPost(reloaded.post))
            setEditorError(`Đã tạo bài đăng nhưng lỗi tải ảnh: ${uploadError.message}`)
            refresh()
            return
          }
        }
        setEditor(null)
        setActionMessage({
          kind: 'success',
          text: created.requiresReview
            ? 'Đã gửi bài đăng vào hàng chờ Admin duyệt (chỉ số tuân thủ C < 80).'
            : saveAsDraft
              ? 'Đã lưu nháp bài đăng.'
              : pendingFiles.length > 0
                ? 'Đã đăng bài; ảnh đính kèm đang ở hàng chờ kiểm tra OCR trước khi hiện công khai.'
                : 'Đã đăng bài lên bảng tin công khai.',
        })
        updateParams({ tab: created.requiresReview || saveAsDraft ? 'mine' : tab })
        refresh()
      } else {
        const updated = await mutate(`/api/posts/${encodeURIComponent(editor.id)}`, {
          version: editor.version,
          title: editor.title,
          subject: editor.subject,
          level: editor.level,
          location: editor.location,
          schedule: editor.schedule,
          fee: feeValue,
          content: editor.content,
          ...(saveAsDraft && editor.status === 'draft' ? { saveAsDraft: true } : { submitForPublish: true }),
        }, 'PATCH')
        setEditor(null)
        setActionMessage({
          kind: 'success',
          text: updated.requiresReview
            ? 'Đã lưu cập nhật và chuyển bài về hàng chờ Admin duyệt.'
            : 'Đã lưu thay đổi bài đăng (giữ nguyên mốc công khai ban đầu).',
        })
        refresh()
      }
    } catch (error) {
      setEditorError(formatError(error, 'Không thể lưu bài đăng.'))
    } finally {
      setBusy(false)
    }
  }

  const confirmClosePost = async () => {
    if (!closingPost || busy) return
    setBusy(true)
    setActionMessage(null)
    try {
      await mutate(`/api/posts/${encodeURIComponent(closingPost._id)}/close`, {
        version: closingPost.version,
      })
      setClosingPost(null)
      setActionMessage({ kind: 'success', text: `Đã đóng bài "${closingPost.title}".` })
      refresh()
    } catch (error) {
      setActionMessage({ kind: 'error', text: formatError(error, 'Không thể đóng bài đăng.') })
      if (error.status === 409) refresh()
    } finally {
      setBusy(false)
    }
  }

  const connectFromCard = async (post) => {
    if (busy) return
    setBusy(true)
    setActionMessage(null)
    try {
      await mutate(`/api/posts/${encodeURIComponent(post._id)}/connect`, {
        requestId: crypto.randomUUID(),
      })
      navigate('/connections')
    } catch (error) {
      setActionMessage({ kind: 'error', text: formatError(error, 'Không thể gửi yêu cầu trao đổi.') })
      if (error.status === 409) refresh()
    } finally {
      setBusy(false)
    }
  }

  const visibleTabs = canManageOwn
    ? [...PUBLIC_TABS, { key: 'mine', label: 'Bài của tôi' }]
    : PUBLIC_TABS

  return (
    <section className="posts-page">
      <div className="container posts-page__heading">
        <div>
          <span className="eyebrow">Bảng tin công khai</span>
          <h1>Nhu cầu học và giới thiệu gia sư</h1>
          <p>
            Toàn bộ bài đăng công khai được kiểm duyệt thông tin liên hệ và hình ảnh trước khi hiển thị.
          </p>
        </div>
        {!user ? (
          <Link className="button button--primary" to="/login?next=/posts">
            Đăng nhập để đăng bài
          </Link>
        ) : user.role === 'admin' ? (
          <Link className="button button--primary" to="/admin/posts">
            Mở quản trị bài đăng
          </Link>
        ) : restriction ? (
          <Link className="button button--outline" to="/tutor/dashboard">{restriction}</Link>
        ) : (
          <button
            type="button"
            className="button button--primary"
            disabled={busy}
            onClick={openCreateEditor}
          >
            {user.role === 'tutor' ? '+ Đăng bài giới thiệu' : '+ Đăng nhu cầu học'}
          </button>
        )}
      </div>

      <div className="container admin-stack">
        <div className="post-tabs-bar">
          <div className="post-tabs" role="tablist" aria-label="Phân loại bảng tin">
            {visibleTabs.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={tab === item.key}
                className={`post-tab${tab === item.key ? ' is-active' : ''}`}
                onClick={() => updateParams({ tab: item.key === 'all' ? '' : item.key })}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="muted">Tổng khớp: {state.total} bài</span>
        </div>

        {tab === 'mine' && user?.role === 'parent' && typeof state.complianceC === 'number' && state.complianceC < 80 ? (
          <div className="form-message form-message--error" role="status">
            Chỉ số tuân thủ C hiện tại là <strong>{state.complianceC}/100</strong> (dưới 80). Bài nhu cầu mới tạo sẽ chuyển sang hàng chờ Admin duyệt trước khi hiển thị công khai.
          </div>
        ) : null}

        {actionMessage ? (
          <div className={`form-message ${actionMessage.kind === 'error' ? 'form-message--error' : 'form-message--success'}`} role="status">
            {actionMessage.text}
          </div>
        ) : null}

        {closingPost ? (
          <article className="dashboard-card">
            <div className="dashboard-card__heading">
              <h2>Xác nhận đóng bài đăng</h2>
              <button type="button" className="button button--ghost button--small" onClick={() => setClosingPost(null)}>
                Hủy
              </button>
            </div>
            <p>
              Đóng bài <strong>{closingPost.title}</strong> sẽ dừng nhận yêu cầu kết nối mới từ bảng tin nhưng <strong>không</strong> đóng các cuộc trao đổi hay lớp học đã mở trước đó.
            </p>
            <div className="account-form__actions">
              <button type="button" className="button button--danger button--small" disabled={busy} onClick={confirmClosePost}>
                {busy ? 'Đang đóng...' : 'Xác nhận đóng bài'}
              </button>
              <button type="button" className="button button--outline button--small" disabled={busy} onClick={() => setClosingPost(null)}>
                Giữ nguyên
              </button>
            </div>
          </article>
        ) : null}

        {editor ? (
          <article className="dashboard-card admin-stack">
            <div className="dashboard-card__heading">
              <div>
                <h2>{editor.mode === 'create' ? 'Soạn bài đăng mới' : `Chỉnh sửa bài · v${editor.version}`}</h2>
                <p className="muted">
                  Hệ thống tự động chặn số điện thoại, email, liên kết và mạng xã hội trong nội dung công khai.
                </p>
              </div>
              <div className="admin-actions-row">
                <button
                  type="button"
                  className="button button--outline button--small"
                  onClick={() => setEditor((cur) => ({ ...cur, preview: !cur.preview }))}
                >
                  {editor.preview ? 'Quay lại soạn' : 'Xem trước'}
                </button>
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => setEditor(null)}
                >
                  Đóng
                </button>
              </div>
            </div>

            {editorError ? <div className="form-message form-message--error" role="alert">{editorError}</div> : null}

            {editor.preview ? (
              <div className="post-card">
                <div className="post-card__topline">
                  <span className={`post-type ${user?.role === 'parent' ? 'post-type--parent' : ''}`}>
                    {user?.role === 'tutor' ? 'Giới thiệu gia sư' : 'Nhu cầu phụ huynh'}
                  </span>
                  <span>Bản xem trước</span>
                </div>
                <h2>{editor.title || '(Chưa nhập tiêu đề)'}</h2>
                <p className="post-card__author">{user?.name}</p>
                <p>{editor.content || '(Chưa nhập nội dung)'}</p>
                <dl className="post-details">
                  <div><dt>Môn học</dt><dd>{editor.subject || '—'}</dd></div>
                  <div><dt>Trình độ</dt><dd>{editor.level || '—'}</dd></div>
                  <div><dt>Khu vực</dt><dd>{editor.location || '—'}</dd></div>
                  <div><dt>Thời gian</dt><dd>{editor.schedule || 'Linh hoạt'}</dd></div>
                  <div><dt>Học phí</dt><dd>{editor.fee.trim() ? formatVnd(Number(editor.fee)) : 'Thỏa thuận'}</dd></div>
                </dl>
              </div>
            ) : (
              <form
                className="admin-stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  submitEditor(false)
                }}
              >
                <datalist id="post-level-suggestions">
                  {levelSuggestions.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>

                <div className="account-form__grid">
                  <label className="form-field">
                    <span>Tiêu đề *</span>
                    <input
                      required
                      minLength={5}
                      maxLength={160}
                      value={editor.title}
                      onChange={(e) => setEditor((cur) => ({ ...cur, title: e.target.value }))}
                      placeholder="Ví dụ: Tìm gia sư Toán lớp 9 ôn thi vào 10"
                    />
                  </label>
                  <label className="form-field">
                    <span>Môn học *</span>
                    <input
                      required
                      maxLength={100}
                      value={editor.subject}
                      onChange={(e) => setEditor((cur) => ({ ...cur, subject: e.target.value }))}
                      placeholder="Toán, Tiếng Anh..."
                    />
                  </label>
                  <label className="form-field">
                    <span>Trình độ / lớp *</span>
                    <input
                      required
                      list="post-level-suggestions"
                      maxLength={100}
                      value={editor.level}
                      onChange={(e) => setEditor((cur) => ({ ...cur, level: e.target.value }))}
                      placeholder="Lớp 9, IELTS..."
                    />
                  </label>
                  <label className="form-field">
                    <span>Khu vực tương đối *</span>
                    <input
                      required
                      maxLength={100}
                      value={editor.location}
                      onChange={(e) => setEditor((cur) => ({ ...cur, location: e.target.value }))}
                      placeholder="Quận / Huyện, Thành phố"
                    />
                  </label>
                  <label className="form-field">
                    <span>Khung giờ mong muốn</span>
                    <input
                      maxLength={200}
                      value={editor.schedule}
                      onChange={(e) => setEditor((cur) => ({ ...cur, schedule: e.target.value }))}
                      placeholder="Ví dụ: Tối thứ 2, 4, 6"
                    />
                  </label>
                  <label className="form-field">
                    <span>Ngân sách / Học phí mỗi buổi (VNĐ)</span>
                    <input
                      type="number"
                      min={1}
                      step={1000}
                      value={editor.fee}
                      onChange={(e) => setEditor((cur) => ({ ...cur, fee: e.target.value }))}
                      placeholder="Để trống nếu thỏa thuận"
                    />
                  </label>
                </div>

                <label className="form-field">
                  <span>Nội dung chi tiết * (không chứa SĐT, email, link hoặc mạng xã hội)</span>
                  <textarea
                    required
                    minLength={10}
                    maxLength={2000}
                    rows={4}
                    value={editor.content}
                    onChange={(e) => setEditor((cur) => ({ ...cur, content: e.target.value }))}
                    placeholder="Mô tả mục tiêu học tập, yêu cầu kinh nghiệm và lưu ý buổi học..."
                  />
                </label>

                {editor.mode === 'create' ? (
                  <div className="form-field">
                    <span>Ảnh đính kèm (tối đa 4 ảnh JPG/PNG, mỗi ảnh ≤ 3 MB · chờ kiểm tra OCR trước khi hiển thị công khai)</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      multiple
                      disabled={busy || editor.pendingFiles.length >= MAX_IMAGES}
                      onChange={handleSelectPendingFiles}
                    />
                    {editor.pendingFiles.length > 0 ? (
                      <div className="post-gallery">
                        {editor.pendingFiles.map((file, idx) => (
                          <div key={`${file.name}-${idx}`} className="post-gallery__item">
                            <span>{file.name} ({Math.round(file.size / 1024)} KB)</span>
                            <button
                              type="button"
                              className="button button--ghost button--small"
                              onClick={() => setEditor((cur) => ({
                                ...cur,
                                pendingFiles: cur.pendingFiles.filter((_f, i) => i !== idx),
                              }))}
                            >
                              Bỏ ảnh
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="admin-stack">
                    <strong>Ảnh đính kèm &amp; trạng thái OCR ({editor.images.length}/{MAX_IMAGES})</strong>
                    {editor.images.length > 0 ? (
                      <div className="post-gallery">
                        {editor.images.map((img) => (
                          <div key={img.imageId} className="post-gallery__item">
                            <img
                              className="post-gallery__img"
                              src={`/api/posts/${encodeURIComponent(editor.id)}/images/${encodeURIComponent(img.imageId)}`}
                              alt={img.caption || `Ảnh đính kèm ${img.imageId}`}
                            />
                            <span className={`post-status-pill post-status-pill--${img.ocrStatus}`}>
                              {POST_IMAGE_STATUS_LABELS[img.ocrStatus] || img.ocrStatus}
                            </span>
                            {img.reviewReason ? <small className="muted">{img.reviewReason}</small> : null}
                            <button
                              type="button"
                              className="button button--danger button--small"
                              disabled={busy}
                              onClick={() => handleDeleteImageInEditor(img.imageId)}
                            >
                              Xóa ảnh
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="muted">Chưa có ảnh đính kèm.</p>
                    )}
                    {editor.images.length < MAX_IMAGES ? (
                      <label className="form-field">
                        <span>Thêm ảnh JPG/PNG mới (≤ 3 MB)</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png"
                          disabled={busy}
                          onChange={handleUploadInEditor}
                        />
                      </label>
                    ) : null}
                  </div>
                )}

                <div className="account-form__actions">
                  <button type="submit" className="button button--primary" disabled={busy}>
                    {busy ? 'Đang lưu...' : editor.mode === 'create' ? 'Đăng bài' : 'Lưu thay đổi'}
                  </button>
                  {editor.mode === 'create' || editor.status === 'draft' ? (
                    <button
                      type="button"
                      className="button button--outline"
                      disabled={busy}
                      onClick={() => submitEditor(true)}
                    >
                      Lưu nháp
                    </button>
                  ) : null}
                </div>
              </form>
            )}
          </article>
        ) : null}

        <article className="dashboard-card">
          {tab === 'mine' ? (
            <div className="post-filters-grid">
              <label className="form-field">
                <span>Trạng thái bài của tôi</span>
                <select
                  value={mineStatus}
                  onChange={(e) => updateParams({ status: e.target.value })}
                >
                  {MINE_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <div className="post-filters-grid">
              <label className="form-field">
                <span>Từ khóa</span>
                <input
                  type="search"
                  value={q}
                  onChange={(e) => updateParams({ q: e.target.value })}
                  placeholder="Tiêu đề, nội dung, tên..."
                />
              </label>
              <label className="form-field">
                <span>Môn học</span>
                <input
                  type="search"
                  value={subject}
                  onChange={(e) => updateParams({ subject: e.target.value })}
                  placeholder="Toán, Lý, Anh..."
                />
              </label>
              <label className="form-field">
                <span>Trình độ</span>
                <input
                  type="search"
                  value={level}
                  onChange={(e) => updateParams({ level: e.target.value })}
                  placeholder="Lớp 9, Lớp 12..."
                />
              </label>
              <label className="form-field">
                <span>Khu vực</span>
                <input
                  type="search"
                  value={location}
                  onChange={(e) => updateParams({ location: e.target.value })}
                  placeholder="Quận / Thành phố..."
                />
              </label>
              <label className="form-field">
                <span>Học phí từ (VNĐ)</span>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={minFee}
                  onChange={(e) => updateParams({ minFee: e.target.value })}
                  placeholder="0"
                />
              </label>
              <label className="form-field">
                <span>Đến (VNĐ)</span>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={maxFee}
                  onChange={(e) => updateParams({ maxFee: e.target.value })}
                  placeholder="Không giới hạn"
                />
              </label>
            </div>
          )}
        </article>

        {state.error ? (
          <div className="form-message form-message--error" role="alert">
            <span>{state.error}</span>{' '}
            <button type="button" className="button button--outline button--small" onClick={refresh}>
              Thử lại
            </button>
          </div>
        ) : state.loading ? (
          <p className="muted" role="status">Đang tải bài đăng...</p>
        ) : state.items.length === 0 ? (
          <div className="empty-state">
            {tab === 'mine'
              ? 'Bạn chưa có bài đăng nào ở trạng thái này.'
              : 'Chưa có bài đăng công khai nào khớp bộ lọc hiện tại.'}
          </div>
        ) : (
          <>
            <div className="post-grid">
              {state.items.map((post) => {
                const isOwner = Boolean(user && String(user.id) === String(post.authorId))
                const showConnect = !restriction && canConnectFromPost(user, post)
                const canReport = Boolean(
                  user
                  && user.role !== 'admin'
                  && !isOwner
                  && post.status === 'published'
                  && ((user.role === 'parent' && post.kind === 'tutor_promo')
                    || (user.role === 'tutor' && post.kind === 'parent_need')),
                )
                const displayImages = tab === 'mine'
                  ? (post.images || [])
                  : (post.images || []).filter((img) => img.ocrStatus === 'clean')

                return (
                  <article className="post-card" key={post._id}>
                    <div className="post-card__topline">
                      <span className={`post-type ${post.kind === 'parent_need' ? 'post-type--parent' : ''}`}>
                        {post.type}
                      </span>
                      {tab === 'mine' ? (
                        <span className={`post-status-pill post-status-pill--${post.status}`}>
                          {POST_STATUS_LABELS[post.status] || post.status}
                        </span>
                      ) : (
                        <span>{formatPostDate(post.firstPublishedAt || post.createdAt)}</span>
                      )}
                    </div>

                    <h2>{post.title}</h2>
                    <p className="post-card__author">
                      {post.kind === 'tutor_promo' ? (
                        <>
                          <Link className="text-link" to={`/tutors/${encodeURIComponent(post.authorId)}`}>
                            {post.authorName}
                          </Link>{' '}
                          · {formatRating(post.ratingAvg, post.ratingCount)}
                        </>
                      ) : (
                        post.authorName
                      )}
                    </p>
                    <p>{post.content}</p>

                    {tab === 'mine' && post.moderationReason ? (
                      <p className="muted">Ghi chú kiểm duyệt: {post.moderationReason}</p>
                    ) : null}

                    {displayImages.length > 0 ? (
                      <div className="post-gallery">
                        {displayImages.map((img) => (
                          <div key={img.imageId} className="post-gallery__item">
                            <img
                              className="post-gallery__img"
                              src={`/api/posts/${encodeURIComponent(post._id)}/images/${encodeURIComponent(img.imageId)}`}
                              alt={img.caption || `Ảnh bài đăng ${post.title}`}
                            />
                            {tab === 'mine' ? (
                              <span className={`post-status-pill post-status-pill--${img.ocrStatus}`}>
                                {POST_IMAGE_STATUS_LABELS[img.ocrStatus] || img.ocrStatus}
                              </span>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : null}

                    <dl className="post-details">
                      <div><dt>Môn học</dt><dd>{post.subject}</dd></div>
                      <div><dt>Trình độ</dt><dd>{post.level || '—'}</dd></div>
                      <div><dt>Khu vực</dt><dd>{post.location}</dd></div>
                      <div><dt>Thời gian</dt><dd>{post.schedule || 'Linh hoạt'}</dd></div>
                      <div><dt>Học phí</dt><dd>{post.fee ? formatVnd(post.fee) : 'Thỏa thuận'}</dd></div>
                    </dl>

                    <div className="post-card__actions">
                      {isOwner && !['hidden', 'closed'].includes(post.status) ? (
                        <>
                          <button
                            type="button"
                            className="button button--outline button--small"
                            disabled={busy}
                            onClick={() => openEditEditor(post)}
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            className="button button--danger button--small"
                            disabled={busy}
                            onClick={() => setClosingPost(post)}
                          >
                            Đóng bài
                          </button>
                        </>
                      ) : null}
                      {!user && post.status === 'published' ? (
                        <Link className="button button--outline button--small" to="/login?next=/posts">
                          Đăng nhập để quan tâm
                        </Link>
                      ) : null}
                      {showConnect ? (
                        <button
                          type="button"
                          className="button button--primary button--small"
                          disabled={busy}
                          onClick={() => connectFromCard(post)}
                        >
                          Gửi yêu cầu trao đổi
                        </button>
                      ) : null}
                      {canReport ? (
                        <button
                          type="button"
                          className="button button--ghost button--small"
                          disabled={busy}
                          onClick={() => setReportPost(post)}
                        >
                          Báo cáo
                        </button>
                      ) : null}
                    </div>
                  </article>
                )
              })}
            </div>

            {tab !== 'mine' && state.nextCursor ? (
              <div className="account-form__actions">
                <button
                  type="button"
                  className="button button--outline"
                  disabled={state.loadingMore}
                  onClick={loadMore}
                >
                  {state.loadingMore ? 'Đang tải thêm...' : 'Tải thêm bài đăng'}
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>

      {reportPost ? (
        <ReportModal
          contextType="post"
          contextId={reportPost._id}
          targetName={reportPost.authorName}
          onClose={() => setReportPost(null)}
          onSubmitted={() => {
            setReportPost(null)
            setActionMessage({ kind: 'success', text: 'Đã gửi phản ánh tới Admin xem xét.' })
          }}
        />
      ) : null}
    </section>
  )
}

export default PostsPage
