import AdminDateInput from '../../components/AdminDateInput.jsx'
import ActionMenu from '../../components/ActionMenu.jsx'
import Drawer from '../../components/Drawer.jsx'
import ExpandableText from '../../components/ExpandableText.jsx'
import { formatAdminDate } from '../../utils/adminFormat.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../../features/auth/api.js'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { formatVnd } from '../../utils/tutorFormat.js'

const KIND_TABS = [
  { key: 'parent_need', label: 'Nhu cầu phụ huynh' },
  { key: 'tutor_promo', label: 'Quảng cáo, ưu đãi gia sư' },
]

const STATUS_LABELS = Object.freeze({
  draft: 'Nháp',
  pending: 'Chờ duyệt',
  published: 'Đang hiển thị',
  needs_edit: 'Cần sửa',
  hidden: 'Đang ẩn',
  closed: 'Đã đóng',
})

const FILTER_STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả chưa xóa' },
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'published', label: 'Đang hiển thị' },
  { value: 'needs_edit', label: 'Cần sửa' },
  { value: 'hidden', label: 'Đang ẩn' },
  { value: 'draft', label: 'Nháp' },
  { value: 'closed', label: 'Đã đóng' },
  { value: 'pending_images', label: 'Có ảnh chờ duyệt OCR' },
  { value: 'deleted', label: 'Đã xóa' },
]

const IMAGE_STATUS_LABELS = Object.freeze({
  pending_ocr: 'Chờ kiểm tra OCR',
  clean: 'Đã duyệt sạch',
  flagged: 'Nghi chứa liên hệ',
  failed: 'Lỗi chạy OCR',
  rejected: 'Đã từ chối ảnh',
})

const REASON_ACTION_LABELS = Object.freeze({
  hide: 'Ẩn bài đăng',
  needs_edit: 'Yêu cầu chỉnh sửa',
  soft_delete: 'Xóa mềm bài đăng',
  restore: 'Khôi phục bài đăng',
})

function emptyDraft(kind) {
  return {
    mode: 'create',
    preview: false,
    id: '',
    version: 1,
    kind,
    authorId: '',
    authorName: '',
    title: '',
    subject: '',
    level: '',
    location: '',
    schedule: '',
    fee: '',
    status: 'published',
    content: '',
    reason: '',
    images: [],
  }
}

function draftFromPost(post) {
  return {
    mode: 'edit',
    preview: false,
    id: post._id,
    version: post.version,
    kind: post.kind,
    authorId: post.authorId,
    authorName: post.authorName || post.authorId,
    title: post.title || '',
    subject: post.subject || '',
    level: post.level || '',
    location: post.location || '',
    schedule: post.schedule || '',
    fee: Number.isFinite(post.fee) ? String(post.fee) : '',
    status: post.status || 'pending',
    content: post.content || '',
    reason: post.moderationReason || '',
    images: Array.isArray(post.images) ? post.images : [],
  }
}

function AdminPostsPage() {
  const [previewPost, setPreviewPost] = useState(null)
  const { user, mutate } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [reloadCount, setReloadCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState(null)
  const [editor, setEditor] = useState(null)
  const [editorError, setEditorError] = useState('')
  const [reasonAction, setReasonAction] = useState(null)
  const [reasonText, setReasonText] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [imageReasons, setImageReasons] = useState({})
  const loadMoreAbortRef = useRef(null)

  const rawKind = searchParams.get('kind')
  const kind = rawKind === 'tutor_promo' ? 'tutor_promo' : 'parent_need'
  const filters = useMemo(() => ({
    kind,
    q: searchParams.get('q') ?? '',
    subject: searchParams.get('subject') ?? '',
    location: searchParams.get('location') ?? '',
    status: searchParams.get('status') || 'all',
    from: searchParams.get('from') ?? '',
    to: searchParams.get('to') ?? '',
  }), [kind, searchParams])

  const queryKey = useMemo(() => {
    const params = new URLSearchParams()
    params.set('kind', filters.kind)
    for (const key of ['q', 'subject', 'location', 'from', 'to']) {
      if (filters[key]) params.set(key, filters[key])
    }
    if (filters.status && filters.status !== 'all') params.set('status', filters.status)
    return params.toString()
  }, [filters])

  const [state, setState] = useState({
    items: [],
    total: 0,
    nextCursor: null,
    loading: true,
    error: '',
    loadingMore: false,
  })

  useEffect(() => {
    const controller = new AbortController()
    setState({ items: [], total: 0, nextCursor: null, loading: true, error: '', loadingMore: false })

    const timer = setTimeout(async () => {
      try {
        const payload = await apiRequest(`/api/admin/posts?${queryKey}`, {
          signal: controller.signal,
          headers: user ? { 'x-active-role': user.role } : {},
        })
        if (controller.signal.aborted) return
        setState({
          items: payload.items ?? [],
          total: payload.total ?? 0,
          nextCursor: payload.nextCursor ?? null,
          loading: false,
          error: '',
          loadingMore: false,
        })
      } catch (error) {
        if (controller.signal.aborted) return
        const fieldText = error.fields ? Object.values(error.fields).join(' ') : ''
        setState({
          items: [],
          total: 0,
          nextCursor: null,
          loading: false,
          error: fieldText || error.message || 'Không tải được danh sách bài đăng.',
          loadingMore: false,
        })
      }
    }, 150)

    return () => {
      clearTimeout(timer)
      controller.abort()
      loadMoreAbortRef.current?.abort()
    }
  }, [queryKey, reloadCount, user])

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
    loadMoreAbortRef.current?.abort()
    const controller = new AbortController()
    loadMoreAbortRef.current = controller
    setState((cur) => ({ ...cur, loadingMore: true }))
    try {
      const payload = await apiRequest(
        `/api/admin/posts?${queryKey}&cursor=${encodeURIComponent(state.nextCursor)}`,
        { signal: controller.signal, headers: user ? { 'x-active-role': user.role } : {} },
      )
      if (controller.signal.aborted) return
      setState((cur) => {
        const seen = new Set(cur.items.map((item) => item._id))
        const appended = (payload.items ?? []).filter((item) => !seen.has(item._id))
        return {
          ...cur,
          items: [...cur.items, ...appended],
          total: payload.total ?? cur.total,
          nextCursor: payload.nextCursor ?? null,
          loadingMore: false,
        }
      })
    } catch (error) {
      if (controller.signal.aborted) return
      setState((cur) => ({ ...cur, loadingMore: false }))
      setActionMessage({ kind: 'error', text: error.message || 'Không thể tải thêm bài đăng.' })
    }
  }

  const saveEditor = async (event) => {
    event.preventDefault()
    if (!editor || busy) return
    setBusy(true)
    setEditorError('')
    setActionMessage(null)

    const feeValue = editor.fee.trim() === '' ? null : Number(editor.fee)
    try {
      if (editor.mode === 'create') {
        await mutate('/api/admin/posts', {
          kind: editor.kind,
          authorId: editor.authorId.trim(),
          title: editor.title,
          content: editor.content,
          subject: editor.subject,
          level: editor.level,
          location: editor.location,
          schedule: editor.schedule,
          fee: feeValue,
          status: editor.status,
          ...(editor.reason.trim() ? { reason: editor.reason.trim() } : {}),
        })
        setActionMessage({ kind: 'success', text: 'Đã tạo bài đăng mới.' })
      } else {
        await mutate(`/api/admin/posts/${encodeURIComponent(editor.id)}`, {
          version: editor.version,
          title: editor.title,
          content: editor.content,
          subject: editor.subject,
          level: editor.level,
          location: editor.location,
          schedule: editor.schedule,
          fee: feeValue,
          status: editor.status,
          ...(editor.reason.trim() ? { reason: editor.reason.trim() } : {}),
        }, 'PATCH')
        setActionMessage({ kind: 'success', text: 'Đã cập nhật bài đăng.' })
      }
      setEditor(null)
      refresh()
    } catch (error) {
      const details = error.fields ? Object.values(error.fields).join(' ') : ''
      setEditorError(details || error.message)
    } finally {
      setBusy(false)
    }
  }

  const approvePost = async (post) => {
    if (busy) return
    setBusy(true)
    setActionMessage(null)
    try {
      await mutate(`/api/admin/posts/${encodeURIComponent(post._id)}`, {
        version: post.version,
        status: 'published',
      }, 'PATCH')
      setActionMessage({ kind: 'success', text: `Đã duyệt bài "${post.title}".` })
      refresh()
    } catch (error) {
      setActionMessage({ kind: 'error', text: error.message })
    } finally {
      setBusy(false)
    }
  }

  const reviewImage = async (imageId, decision) => {
    if (!editor?.id || busy) return
    const reason = (imageReasons[imageId] || '').trim()
    if (!reason) {
      setEditorError('Vui lòng nhập lý do duyệt hoặc từ chối ảnh.')
      return
    }
    setBusy(true)
    setEditorError('')
    setActionMessage(null)
    try {
      const res = await mutate(
        `/api/admin/posts/${encodeURIComponent(editor.id)}/images/${encodeURIComponent(imageId)}/review`,
        { decision, reason },
      )
      setEditor(draftFromPost(res.post))
      setImageReasons((cur) => ({ ...cur, [imageId]: '' }))
      setActionMessage({
        kind: 'success',
        text: decision === 'clean' ? 'Đã duyệt ảnh sạch để hiển thị công khai.' : 'Đã từ chối ảnh khỏi bảng tin.',
      })
      refresh()
    } catch (error) {
      const details = error.fields ? Object.values(error.fields).join(' ') : ''
      setEditorError(details || error.message)
    } finally {
      setBusy(false)
    }
  }

  const retryImageOcr = async (imageId) => {
    if (!editor?.id || busy) return
    setBusy(true)
    setEditorError('')
    setActionMessage(null)
    try {
      const res = await mutate(
        `/api/admin/posts/${encodeURIComponent(editor.id)}/images/${encodeURIComponent(imageId)}/retry-ocr`,
        {},
      )
      setEditor(draftFromPost(res.post))
      setActionMessage({ kind: 'success', text: 'Đã chạy lại kiểm tra OCR cho ảnh.' })
      refresh()
    } catch (error) {
      setEditorError(error.message || 'Không thể chạy lại OCR.')
    } finally {
      setBusy(false)
    }
  }

  const submitReasonAction = async (event) => {
    event.preventDefault()
    if (!reasonAction || busy) return
    setBusy(true)
    setReasonError('')
    setActionMessage(null)

    const { post, type } = reasonAction
    const reason = reasonText.trim()
    try {
      if (type === 'hide' || type === 'needs_edit') {
        await mutate(`/api/admin/posts/${encodeURIComponent(post._id)}`, {
          version: post.version,
          status: type === 'hide' ? 'hidden' : 'needs_edit',
          reason,
        }, 'PATCH')
      } else if (type === 'soft_delete') {
        await mutate(`/api/admin/posts/${encodeURIComponent(post._id)}`, {
          version: post.version,
          reason,
        }, 'DELETE')
      } else if (type === 'restore') {
        await mutate(`/api/admin/posts/${encodeURIComponent(post._id)}/restore`, {
          version: post.version,
          reason,
        })
      }
      setActionMessage({ kind: 'success', text: `${REASON_ACTION_LABELS[type]} thành công.` })
      setReasonAction(null)
      setReasonText('')
      refresh()
    } catch (error) {
      const details = error.fields ? Object.values(error.fields).join(' ') : ''
      setReasonError(details || error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="admin-stack">
      {previewPost && <Drawer title="Chi tiết bài đăng" onClose={() => setPreviewPost(null)}><h3>{previewPost.title}</h3><p>{previewPost.authorName || '—'}</p><p>{[previewPost.subject, previewPost.level, previewPost.location].filter(Boolean).join(' · ')}</p><p>Học phí: {previewPost.fee ? Number(previewPost.fee).toLocaleString('vi-VN') + ' đ/buổi' : 'Thỏa thuận'}</p><ExpandableText lines={1000}>{previewPost.content}</ExpandableText></Drawer>}
      <div className="admin-tabs-bar">
        <div className="admin-tabs" role="tablist" aria-label="Loại bài đăng">
          {KIND_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={kind === tab.key}
              className={`admin-tab${kind === tab.key ? ' is-active' : ''}`}
              onClick={() => updateParams({ kind: tab.key })}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="button button--primary"
          onClick={() => {
            setEditorError('')
            setEditor(emptyDraft(kind))
          }}
        >
          + Tạo bài đăng
        </button>
      </div>

      <p className="admin-integration-note" role="note">
        Đã hỗ trợ tải ảnh bài đăng và kiểm tra OCR theo chế độ adapter an toàn; ảnh chưa ở trạng thái sạch sẽ bị giữ ở hàng chờ Admin và không hiển thị công khai.
      </p>

      {actionMessage && (
        <div className={`form-message form-message--${actionMessage.kind}`} role="status">
          {actionMessage.text}
        </div>
      )}

      {editor && (
        <form className="dashboard-card admin-stack" onSubmit={saveEditor}>
          <div className="dashboard-card__heading">
            <h2>{editor.mode === 'create' ? 'Tạo bài đăng mới' : `Chỉnh sửa bài · v${editor.version}`}</h2>
            <div className="admin-actions-row">
              <button
                type="button"
                className="button button--outline button--small"
                onClick={() => setEditor((cur) => ({ ...cur, preview: !cur.preview }))}
              >
                {editor.preview ? 'Soạn thảo' : 'Xem trước'}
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

          {editorError && <div className="form-message form-message--error" role="alert">{editorError}</div>}

          {editor.preview ? (
            <article className="admin-preview-box">
              <span className="admin-badge">
                {editor.kind === 'tutor_promo' ? 'Quảng cáo, ưu đãi gia sư' : 'Nhu cầu phụ huynh'} · {STATUS_LABELS[editor.status] || editor.status}
              </span>
              <h3>{editor.title || '(Chưa nhập tiêu đề)'}</h3>
              <p>{editor.content || '(Chưa nhập nội dung)'}</p>
              <dl className="need-summary">
                <div><dt>Môn &amp; trình độ</dt><dd>{editor.subject || '—'} · {editor.level || '—'}</dd></div>
                <div><dt>Khu vực</dt><dd>{editor.location || '—'}</dd></div>
                <div><dt>Khung giờ</dt><dd>{editor.schedule || 'Thỏa thuận'}</dd></div>
                <div><dt>Học phí dự kiến</dt><dd>{editor.fee ? `${formatVnd(Number(editor.fee))}/buổi` : 'Thỏa thuận'}</dd></div>
              </dl>
            </article>
          ) : (
            <>
              <div className="account-form__grid">
                <label className="form-field">
                  <span>Loại bài</span>
                  <select
                    value={editor.kind}
                    disabled={editor.mode === 'edit'}
                    onChange={(e) => setEditor((cur) => ({ ...cur, kind: e.target.value }))}
                  >
                    {KIND_TABS.map((tab) => <option key={tab.key} value={tab.key}>{tab.label}</option>)}
                  </select>
                </label>
                <label className="form-field">
                  <span>{editor.mode === 'create' ? 'Mã tài khoản tác giả (ObjectId) *' : 'Tác giả'}</span>
                  <input
                    value={editor.mode === 'create' ? editor.authorId : `${editor.authorName} (${editor.authorId})`}
                    disabled={editor.mode === 'edit'}
                    required={editor.mode === 'create'}
                    placeholder={editor.kind === 'tutor_promo' ? 'ID gia sư đã xác minh' : 'ID phụ huynh đang hoạt động'}
                    onChange={(e) => setEditor((cur) => ({ ...cur, authorId: e.target.value }))}
                  />
                </label>
                <label className="form-field">
                  <span>Môn học *</span>
                  <input
                    required
                    maxLength={100}
                    value={editor.subject}
                    onChange={(e) => setEditor((cur) => ({ ...cur, subject: e.target.value }))}
                  />
                </label>
                <label className="form-field">
                  <span>Lớp / trình độ *</span>
                  <input
                    required
                    maxLength={100}
                    value={editor.level}
                    onChange={(e) => setEditor((cur) => ({ ...cur, level: e.target.value }))}
                  />
                </label>
                <label className="form-field">
                  <span>Khu vực tương đối *</span>
                  <input
                    required
                    maxLength={100}
                    value={editor.location}
                    onChange={(e) => setEditor((cur) => ({ ...cur, location: e.target.value }))}
                  />
                </label>
                <label className="form-field">
                  <span>Học phí dự kiến (VNĐ/buổi)</span>
                  <input
                    type="number"
                    min="1"
                    value={editor.fee}
                    onChange={(e) => setEditor((cur) => ({ ...cur, fee: e.target.value }))}
                    placeholder="Để trống nếu thỏa thuận"
                  />
                </label>
                <label className="form-field">
                  <span>Khung giờ</span>
                  <input
                    maxLength={200}
                    value={editor.schedule}
                    onChange={(e) => setEditor((cur) => ({ ...cur, schedule: e.target.value }))}
                    placeholder="Ví dụ: Tối Thứ 3, Thứ 6"
                  />
                </label>
                <label className="form-field">
                  <span>Trạng thái</span>
                  <select
                    value={editor.status}
                    onChange={(e) => setEditor((cur) => ({ ...cur, status: e.target.value }))}
                  >
                    {Object.entries(STATUS_LABELS).map(([val, label]) => (
                      <option key={val} value={val}>{label}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="form-field">
                <span>Tiêu đề *</span>
                <input
                  required
                  minLength={5}
                  maxLength={160}
                  value={editor.title}
                  onChange={(e) => setEditor((cur) => ({ ...cur, title: e.target.value }))}
                />
              </label>
              <label className="form-field">
                <span>Nội dung (không chứa SĐT, email, link, mạng xã hội) *</span>
                <textarea
                  required
                  minLength={10}
                  maxLength={2000}
                  value={editor.content}
                  onChange={(e) => setEditor((cur) => ({ ...cur, content: e.target.value }))}
                />
              </label>
              {['hidden', 'needs_edit'].includes(editor.status) && (
                <label className="form-field">
                  <span>Lý do kiểm duyệt *</span>
                  <input
                    required
                    maxLength={500}
                    value={editor.reason}
                    onChange={(e) => setEditor((cur) => ({ ...cur, reason: e.target.value }))}
                  />
                </label>
              )}
              <div className="account-form__actions">
                <button className="button button--primary" type="submit" disabled={busy}>
                  {busy ? 'Đang lưu…' : 'Lưu bài đăng'}
                </button>
              </div>
              {editor.mode === 'edit' && (
                <div className="admin-stack">
                  <strong>Ảnh đính kèm &amp; kiểm tra OCR ({editor.images?.length ?? 0})</strong>
                  {(!editor.images || editor.images.length === 0) ? (
                    <p className="muted">Bài đăng này chưa đính kèm ảnh nào.</p>
                  ) : (
                    <div className="admin-post-images-grid">
                      {editor.images.map((img) => (
                        <div key={img.imageId} className="admin-post-image-card">
                          <img
                            className="admin-post-thumb"
                            src={`/api/posts/${encodeURIComponent(editor.id)}/images/${encodeURIComponent(img.imageId)}`}
                            alt={img.caption || `Ảnh bài đăng ${img.imageId}`}
                          />
                          <div className="admin-actions-row">
                            <span className={`admin-badge admin-badge--${img.ocrStatus}`}>
                              {IMAGE_STATUS_LABELS[img.ocrStatus] || img.ocrStatus}
                            </span>
                            <small className="muted">{img.mime}</small>
                          </div>
                          {img.ocrTextSnippet ? (
                            <small className="muted">OCR phát hiện: &ldquo;{img.ocrTextSnippet}&rdquo;</small>
                          ) : null}
                          {img.ocrError ? (
                            <small className="form-message form-message--error">Lỗi OCR: {img.ocrError}</small>
                          ) : null}
                          {img.reviewReason ? (
                            <small className="muted">Ghi chú duyệt: {img.reviewReason}</small>
                          ) : null}
                          <label className="form-field">
                            <span>Lý do duyệt / từ chối ảnh</span>
                            <input
                              type="text"
                              maxLength={500}
                              value={imageReasons[img.imageId] ?? ''}
                              onChange={(e) => setImageReasons((cur) => ({ ...cur, [img.imageId]: e.target.value }))}
                              placeholder="Nhập lý do để lưu adminAudit..."
                            />
                          </label>
                          <div className="admin-actions-row">
                            <button
                              type="button"
                              className="button button--primary button--small"
                              disabled={busy}
                              onClick={() => reviewImage(img.imageId, 'clean')}
                            >
                              Duyệt ảnh sạch
                            </button>
                            <button
                              type="button"
                              className="button button--danger button--small"
                              disabled={busy}
                              onClick={() => reviewImage(img.imageId, 'rejected')}
                            >
                              Từ chối ảnh
                            </button>
                            <button
                              type="button"
                              className="button button--outline button--small"
                              disabled={busy}
                              onClick={() => retryImageOcr(img.imageId)}
                            >
                              Chạy lại OCR
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </form>
      )}

      {reasonAction && (
        <form className="dashboard-card admin-stack" onSubmit={submitReasonAction}>
          <div className="dashboard-card__heading">
            <h2>{REASON_ACTION_LABELS[reasonAction.type]}</h2>
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => {
                setReasonAction(null)
                setReasonError('')
              }}
            >
              Hủy
            </button>
          </div>
          <p>
            Bài đăng: <strong>{reasonAction.post.title}</strong> · Mã <code>{reasonAction.post._id}</code> · Phiên bản {reasonAction.post.version}
          </p>
          {reasonError && <div className="form-message form-message--error" role="alert">{reasonError}</div>}
          <label className="form-field">
            <span>Lý do thao tác *</span>
            <input
              required
              maxLength={500}
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
              placeholder="Ghi rõ lý do để lưu nhật ký quản trị"
            />
          </label>
          <div className="account-form__actions">
            <button className="button button--primary" type="submit" disabled={busy}>
              {busy ? 'Đang xử lý…' : 'Xác nhận'}
            </button>
          </div>
        </form>
      )}

      <article className="dashboard-card admin-stack">
        <div className="admin-filters">
          <label className="form-field">
            <span>Từ khóa / tác giả / mã</span>
            <input
              type="search"
              value={filters.q}
              onChange={(e) => updateParams({ q: e.target.value })}
              placeholder="Tìm tiêu đề, nội dung, tên"
            />
          </label>
          <label className="form-field">
            <span>Môn học</span>
            <input
              type="search"
              value={filters.subject}
              onChange={(e) => updateParams({ subject: e.target.value })}
              placeholder="Ví dụ: Toán"
            />
          </label>
          <label className="form-field">
            <span>Khu vực</span>
            <input
              type="search"
              value={filters.location}
              onChange={(e) => updateParams({ location: e.target.value })}
              placeholder="Ví dụ: Hà Nội"
            />
          </label>
          <label className="form-field">
            <span>Trạng thái</span>
            <select
              value={filters.status}
              onChange={(e) => updateParams({ status: e.target.value })}
            >
              {FILTER_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Từ ngày</span>
            <AdminDateInput

              value={filters.from}
              onChange={(e) => updateParams({ from: e.target.value })}
            />
          </label>
          <label className="form-field">
            <span>Đến ngày</span>
            <AdminDateInput

              value={filters.to}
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
          <p role="status">Đang tải danh sách bài đăng…</p>
        ) : state.items.length === 0 ? (
          <p className="empty-state">Chưa có bài đăng nào khớp bộ lọc.</p>
        ) : (
          <>
            <div className="offers-table-wrap">
              <table className="offers-table mobile-cards">
                <thead>
                  <tr>
                    <th>Tiêu đề</th>
                    <th>Môn / Lớp</th>
                    <th>Khu vực</th>
                    <th>Tác giả</th>
                    <th>Trạng thái</th>
                    <th>Công khai đầu</th>
                    <th>Phiên bản</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {state.items.map((post) => (
                    <tr key={post._id} data-openable="true" tabIndex={0} aria-label="Xem chi tiết" onClick={event => { if (!event.target.closest('button, a, input, select, textarea, summary')) (() => setPreviewPost(post))(event) }} onKeyDown={event => { if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) { event.preventDefault(); (() => setPreviewPost(post))(event) } }}>
                      <td data-label="Tiêu đề">
                        <strong>{post.title}</strong>
                      </td>
                      <td data-label="Môn / Lớp">{post.subject} · {post.level}</td>
                      <td data-label="Khu vực">{post.location}</td>
                      <td data-label="Tác giả">{post.authorName}</td>
                      <td data-label="Trạng thái">
                        <span className="admin-badge">
                          {post.deletedAt ? 'Đã xóa mềm' : (STATUS_LABELS[post.status] || post.status)}
                        </span>
                        {(post.pendingImageCount > 0 || (post.images || []).some((img) => ['pending_ocr', 'flagged', 'failed'].includes(img.ocrStatus))) ? (
                          <div>
                            <small className="muted">Có ảnh chờ OCR</small>
                          </div>
                        ) : null}
                      </td>
                      <td data-label="Công khai đầu">{formatAdminDate(post.firstPublishedAt)}</td>
                      <td data-label="Phiên bản">v{post.version}</td>
                      <td data-label="Thao tác"><ActionMenu label="Thao tác">
                        <div className="admin-actions-row">
                          <button type="button" onClick={() => setPreviewPost(post)}>Xem chi tiết</button>
                          {post.deletedAt ? (
                            <button
                              type="button"
                              className="button button--outline button--small"
                              disabled={busy}
                              onClick={() => {
                                setReasonError('')
                                setReasonText('')
                                setReasonAction({ post, type: 'restore' })
                              }}
                            >
                              Khôi phục
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="button button--outline button--small"
                                disabled={busy}
                                onClick={() => {
                                  setEditorError('')
                                  setEditor(draftFromPost(post))
                                }}
                              >
                                Chỉnh sửa
                              </button>
                              {post.status !== 'published' && (
                                <button
                                  type="button"
                                  className="button button--primary button--small"
                                  disabled={busy}
                                  onClick={() => approvePost(post)}
                                >
                                  Duyệt
                                </button>
                              )}
                              {post.status !== 'hidden' && (
                                <button
                                  type="button"
                                  className="button button--ghost button--small"
                                  disabled={busy}
                                  onClick={() => {
                                    setReasonError('')
                                    setReasonText('')
                                    setReasonAction({ post, type: 'hide' })
                                  }}
                                >Ẩn bài đăng</button>
                              )}
                              <button
                                type="button"
                                className="button button--ghost button--small"
                                disabled={busy}
                                onClick={() => {
                                  setReasonError('')
                                  setReasonText('')
                                  setReasonAction({ post, type: 'needs_edit' })
                                }}
                              >Yêu cầu chỉnh sửa</button>
                              <button
                                type="button"
                                className="button button--danger button--small"
                                disabled={busy}
                                onClick={() => {
                                  setReasonError('')
                                  setReasonText('')
                                  setReasonAction({ post, type: 'soft_delete' })
                                }}
                              >Xóa bài đăng</button>
                            </>
                          )}
                        </div>
                      </ActionMenu></td>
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

export default AdminPostsPage
