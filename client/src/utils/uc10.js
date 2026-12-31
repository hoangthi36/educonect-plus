export const caseStates = { open: 'Mới tiếp nhận', in_review: 'Đang xét', processing: 'Đang xét',
  pending_supplement: 'Chờ bổ sung', supplement: 'Chờ bổ sung', resolved: 'Đã kết luận', done: 'Đã kết luận',
  appealed: 'Đang khiếu nại', reversed: 'Đã đảo quyết định' }
export const verdictLabels = { confirmed: 'Có căn cứ', dismissed: 'Bị bác', insufficient: 'Thiếu căn cứ',
  duplicate: 'Trùng vụ', pending: 'Chờ kết luận', reversed: 'Đã đảo quyết định' }
export const shortCode = (id, prefix = 'VV') => id ? prefix + '-' + String(id).replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase() : 'Chưa có mã'
export function vnDate(value, time = false) {
  if (!value || !Number.isFinite(+new Date(value))) return 'Chưa có'
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit',
    year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) }).format(new Date(value))
}
export function parseVnDate(value, time = true) {
  const match = String(value).trim().match(time ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{1,2})$/ : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (!match) return null
  const [, rawDay, rawMonth, y, rawHour = '00', rawMinute = '00'] = match
  const [d, m, h, min] = [rawDay, rawMonth, rawHour, rawMinute].map(part => part.padStart(2, '0'))
  const date = new Date(`${y}-${m}-${d}T${h}:${min}:00+07:00`)
  if (!Number.isFinite(+date) || vnDate(date) !== `${d}/${m}/${y}` || Number(h) > 23 || Number(min) > 59) return null
  return date.toISOString()
}
export function errorText(e) {
  if (e instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(e?.message || '')) return 'Mất kết nối với máy chủ. Vui lòng thử lại.'
  return Object.values(e?.fields || {}).filter(Boolean).join(' ') || e?.message || 'Không thể xử lý. Vui lòng thử lại.'
}
