import { Router } from 'express'
import User from '../models/User.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { activeRolesOf, toSafeUser } from '../utils/safeUser.js'
import { validateProfilePatch } from '../utils/validation.js'
import { HttpError, validationError } from '../utils/httpError.js'

export function createProfileRouter({ mutationProtection }) {
  const router = Router()
  const client = requireRole('parent', 'tutor')
  router.use(requireAuth)
  router.get('/', (req, res) => res.json({ user: toSafeUser(req.authUser, req.activeRole) }))

  router.patch('/', mutationProtection, asyncHandler(async (req, res) => {
    const patch = validateProfilePatch(req.body, req.activeRole)
    const other = req.activeRole !== req.authUser.role
    const updates = Object.fromEntries(Object.entries(patch).map(([key, value]) =>
      [other ? key.replace(/^profile\./, 'otherProfile.') : key, value]))
    const user = await User.findOneAndUpdate(
      { _id: req.authUser.id, accountStatus: 'active' },
      { $set: updates }, { returnDocument: 'after', runValidators: true },
    )
    if (!user) throw new HttpError(403, 'ACCOUNT_DISABLED', 'Tài khoản đã khóa.')
    res.json({ user: toSafeUser(user, req.activeRole) })
  }))

  router.post('/roles', client, mutationProtection, asyncHandler(async (req, res) => {
    const role = req.authUser.role === 'parent' ? 'tutor' : 'parent'
    if (req.body?.role !== role) throw validationError({ role: 'Vai trò không hợp lệ.' })
    const patch = validateProfilePatch(req.body.profile, role)
    if (!patch['profile.location'] || (role === 'tutor' && !patch['profile.offers']?.length)) {
      throw validationError({ form: 'Cần khu vực và ít nhất một dòng bảng giá nếu là gia sư.' })
    }
    const otherProfile = Object.fromEntries(Object.entries(patch)
      .filter(([key]) => key.startsWith('profile.')).map(([key, value]) => [key.slice(8), value]))
    const user = await User.findOneAndUpdate(
      { _id: req.authUser.id, accountStatus: 'active', otherProfile: { $exists: false } },
      { $set: { otherProfile } }, { returnDocument: 'after', runValidators: true })
    if (!user) throw new HttpError(409, 'ROLE_EXISTS', 'Hồ sơ đã tồn tại. Hãy tải lại.')
    res.status(201).json({ user: toSafeUser(user, req.activeRole) })
  }))

  router.post('/switch', client, mutationProtection, asyncHandler(async (req, res) => {
    const role = req.body?.role
    if (!activeRolesOf(req.authUser).includes(role)) throw new HttpError(403, 'FORBIDDEN', 'Bạn chưa có hồ sơ này.')
    req.session.activeRole = role
    await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()))
    req.app.locals.invalidateSockets?.(req.sessionID, role)
    res.json({ user: toSafeUser(req.authUser, role) })
  }))
  return router
}
