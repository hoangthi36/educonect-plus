import { activeRolesOf } from '../utils/safeUser.js'
import User from '../models/User.js'
import { HttpError } from '../utils/httpError.js'
import { asyncHandler } from './asyncHandler.js'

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

  req.activeRole = req.session.activeRole ?? user.role
  if (!activeRolesOf(user).includes(req.activeRole)) {
    throw new HttpError(403, 'ROLE_REVOKED', 'Vai trò không còn hợp lệ.')
  }
  if (req.get('x-active-role') && req.get('x-active-role') !== req.activeRole) {
    throw new HttpError(409, 'ROLE_CHANGED', 'Vai trò đã thay đổi. Hãy tải lại trang.')
  }
  if (req.activeRole === 'tutor' && user.tutorIncidents.length >= 4 && !['/api/auth/me', '/api/me/profile/switch'].includes(req.originalUrl.split('?')[0])) {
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
