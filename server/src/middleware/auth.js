import { activeRolesOf } from '../utils/safeUser.js'
import User from '../models/User.js'
import { HttpError } from '../utils/httpError.js'
import { asyncHandler } from './asyncHandler.js'

// A role lock still allows the owner to review and contest existing decisions.
// These endpoints also check the active role, ownership and (for writes) CSRF.
function allowedDuringTutorLock(req) {
  const path = req.originalUrl.split('?')[0]
  if (req.method === 'GET') {
    if (path === '/api/reviews/mine' || /^\/api\/reports\/evidence\/[^/]+$/.test(path)) return true
    return ['/api/auth/me', '/api/support', '/api/me/support', '/api/reports/mine', '/api/reports/actions', '/api/reports', '/api/tokens', '/api/teaching/notifications', '/api/notifications'].includes(path)
  }
  if (req.method !== 'POST') return false
  if (path === '/api/reports/evidence') return true
  if (/^\/api\/reviews\/tutor\/[^/]+\/comments\/[a-f0-9]{64}\/report$/.test(path)) return req.body?.kind === 'appeal'
  if (path === '/api/notifications/read') return true
  if (path === '/api/me/profile/switch' || path === '/api/support' || path === '/api/me/support') return true
  if (/^\/api\/(me\/support\/[^/]+\/messages|reports\/[^/]+\/replies)$/.test(path)) return true
  if (/^\/api\/reports\/[^/]+\/supplement$/.test(path)) return true
  return /^\/api\/reports\/[^/]+\/respond$/.test(path) && ['appeal', 'respond', 'supplement'].includes(req.body?.action)
}

export async function authenticate(req) {
  if (!req.session?.userId) {
    throw new HttpError(401, 'AUTH_REQUIRED', 'Bạn cần đăng nhập để tiếp tục.')
  }

  const user = await User.findById(req.session.userId)
  if (!user || (req.session.version ?? 0) !== user.sessionVersion) {
    throw new HttpError(401, 'SESSION_INVALID', 'Phiên đăng nhập không còn hợp lệ.')
  }
  if (user.accountStatus !== 'active') {
    throw new HttpError(403, 'ACCOUNT_DISABLED', 'Tài khoản đang bị vô hiệu hóa.')
  }
  if (user.registrationPending) {
    throw new HttpError(401, 'REGISTRATION_INCOMPLETE', 'Hãy hoàn tất xác thực email ở bước đăng ký để tiếp tục.')
  }

  req.activeRole = req.session.activeRole ?? user.role
  if (!activeRolesOf(user).includes(req.activeRole)) {
    throw new HttpError(403, 'ROLE_REVOKED', 'Vai trò không còn hợp lệ.')
  }
  if (req.get('x-active-role') && req.get('x-active-role') !== req.activeRole) {
    throw new HttpError(409, 'ROLE_CHANGED', 'Vai trò đã thay đổi. Hãy tải lại trang.')
  }
  if (req.activeRole === 'tutor' && user.tutorIncidents.length >= 4 && !allowedDuringTutorLock(req)) {
    throw new HttpError(403, 'TUTOR_LOCKED', 'Vai trò gia sư bị khóa theo kết luận vi phạm.')
  }
  req.authUser = user
}

export const requireAuth = asyncHandler(async (req, _res, next) => {
  await authenticate(req)
  next()
})

export function requireRole(...roles) {
  return function roleMiddleware(req, _res, next) {
    if (!req.authUser || !roles.includes(req.activeRole)) {
      return next(new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.'))
    }
    return next()
  }
}

export function requirePermission(permission) {
  return (req, _res, next) => {
    if (req.activeRole !== 'admin' || !req.authUser.adminPermissions.includes(permission)) {
      return next(new HttpError(403, 'FORBIDDEN', 'Bạn chưa được cấp quyền này.'))
    }
    next()
  }
}
