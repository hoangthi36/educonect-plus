export const ADMIN_GROUPS = Object.freeze([
  {
    id: 'operations',
    label: 'Vận hành',
    items: [
      { key: 'overview', label: 'Tổng quan', to: '/admin', end: true, permission: null },
      { key: 'verifications', label: 'Duyệt hồ sơ', to: '/admin/verifications', permission: 'verification' },
      { key: 'posts', label: 'Bài đăng', to: '/admin/posts', permission: 'posts' },
      { key: 'connections', label: 'Kết nối', to: '/admin/connections', permission: 'connections' },
    ],
  },
  {
    id: 'users',
    label: 'Người dùng',
    items: [
      { key: 'parents', label: 'Phụ huynh', to: '/admin/parents', permission: 'accounts' },
      { key: 'tutors', label: 'Gia sư', to: '/admin/tutors', permission: 'accounts' },
    ],
  },
  {
    id: 'finance',
    label: 'Tài chính',
    items: [
      { key: 'tokens', label: 'Thanh toán và Token', to: '/admin/tokens', permission: 'tokens' },
      { key: 'refunds', label: 'Bồi hoàn', to: '/admin/refunds', permission: 'refunds' },
    ],
  },
  {
    id: 'safety',
    label: 'An toàn & hệ thống',
    items: [
      { key: 'cases', label: 'Tố cáo và khiếu nại', to: '/admin/cases', permission: 'cases' },
      { key: 'report-policies', label: 'Cấu hình tố cáo', to: '/admin/report-policies', permission: 'policies' },
      { key: 'support', label: 'Hỗ trợ', to: '/admin/support', permission: 'support' },
      { key: 'audit', label: 'Nhật ký', to: '/admin/audit', permission: 'audit' },
    ],
  },
])

export const ADMIN_SECTIONS = Object.freeze(ADMIN_GROUPS.flatMap((group) => group.items))

export function hasAdminPermission(permissions, required) {
  if (!required) return true
  return Array.isArray(permissions) && permissions.includes(required)
}

export function getVisibleAdminGroups(permissions) {
  return ADMIN_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => hasAdminPermission(permissions, item.permission)),
    }))
    .filter((group) => group.items.length > 0)
}

export function getAdminSectionMeta(key) {
  return ADMIN_SECTIONS.find((item) => item.key === key) ?? null
}

export function findAdminSection(pathname = '/admin') {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (normalized === '/admin') return ADMIN_SECTIONS[0]
  const match = ADMIN_SECTIONS.find(
    (item) => item.to !== '/admin' && (normalized === item.to || normalized.startsWith(`${item.to}/`)),
  )
  return match ?? { key: 'not-found', label: 'Không tìm thấy', to: normalized, permission: null }
}

export function formatBadgeCount(value) {
  if (!Number.isSafeInteger(value) || value <= 0) return ''
  return value > 99 ? '99+' : String(value)
}
