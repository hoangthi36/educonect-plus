export const POST_STATUS_LABELS = Object.freeze({
  draft: 'Nháp',
  pending: 'Chờ duyệt',
  published: 'Đang hiển thị',
  needs_edit: 'Cần sửa',
  hidden: 'Đang ẩn',
  closed: 'Đã đóng',
})

export const POST_IMAGE_STATUS_LABELS = Object.freeze({
  pending_ocr: 'Ảnh đang chờ duyệt',
  clean: 'Đã duyệt',
  flagged: 'Nghi chứa liên hệ',
  failed: 'Lỗi chạy OCR',
  rejected: 'Ảnh bị từ chối',
})

export function canConnectFromPost(user, post) {
  if (!user || !post) return false
  if (post.status !== 'published') return false
  if (String(post.authorId) === String(user.id)) return false
  if (user.role === 'parent' && post.kind === 'tutor_promo') return true
  if (user.role === 'tutor' && post.kind === 'parent_need') return true
  return false
}

export function formatPostDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}
