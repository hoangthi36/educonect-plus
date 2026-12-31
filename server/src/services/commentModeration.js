import { hasContact, hasDetailedAddress } from './connections.js'

export function classifyPublicComment(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  const normalized = text.normalize('NFKC').normalize('NFD').replace(/[\p{M}\p{Cf}]/gu, '').toLowerCase().replace(/đ/g, 'd')
  const compact = normalized.replace(/[^a-z0-9]/g, '')
  const spelledNumber = /(?:\b(?:khong|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin)\b|\d)(?:[\W_]*(?:\b(?:khong|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin)\b|\d)){8}/.test(normalized)
  if (!text) return { status: 'private', reason: '', contact: false }
  if (hasContact(text) || hasDetailedAddress(text) || spelledNumber || /telegram|instagram|whatsapp|tiktok|gmail|messenger/.test(compact)) return { status: 'rejected', reason: 'Nhận xét chứa thông tin liên hệ hoặc địa chỉ cụ thể. Hãy chỉnh sửa và gửi lại.', contact: true }
  if (/\b(?:cccd|cmnd|can cuoc|so tai khoan|benh an)\b/.test(normalized)) return { status: 'pending', reason: 'Cần kiểm tra thông tin cá nhân nhạy cảm.', contact: false }
  if (/\b(?:do ngu|con ngu|do khon|dit me|dm|dcm|tao giet|giet may|danh chet)\b/.test(normalized)) return { status: 'pending', reason: 'Cần kiểm tra ngôn ngữ xúc phạm hoặc đe dọa.', contact: false }
  if (/(.)\1{9,}/u.test(text) || /(.{8,}?)\1{3,}/u.test(text)) return { status: 'pending', reason: 'Nội dung có dấu hiệu lặp hoặc spam.', contact: false }
  if (/\b(?:lua dao|chiem doat|trom cap|bao hanh|quay roi|xam hai|vu khong|xuc pham hoc sinh|danh hoc sinh|hanh hung)\b/.test(normalized)) return { status: 'pending', reason: 'Cáo buộc cần xác minh.', contact: false }
  return { status: 'approved', reason: '', contact: false }
}
