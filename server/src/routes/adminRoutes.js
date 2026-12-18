import { randomUUID } from 'node:crypto'
import { isObjectIdOrHexString } from 'mongoose'
import { requirePermission } from '../middleware/auth.js'
import { rolesOf } from '../utils/safeUser.js'
import { normalizeEmail } from '../utils/validation.js'
import { collection, ensure, requiredText, transaction, scheduleRankRefresh } from '../services/domain.js'
import { Router } from 'express'
import User from '../models/User.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

export function createAdminRouter(protect) {
  const router = Router()

  router.use(requireAuth, requireRole('admin'))

  router.get('/summary', asyncHandler(async (_req, res) => {
    const counts = await User.aggregate([
      { $group: { _id: '$role', count: { $sum: 1 }, dual: { $sum: { $cond: ['$otherProfile', 1, 0] } } } },
    ])
    const byRole = Object.fromEntries(counts.map((item) => [item._id, item.count]))
    res.json({
      users: {
        total: counts.reduce((total, item) => total + item.count, 0),
        parent: (byRole.parent ?? 0) + (counts.find(row => row._id === 'tutor')?.dual ?? 0),
        tutor: (byRole.tutor ?? 0) + (counts.find(row => row._id === 'parent')?.dual ?? 0),
        admin: byRole.admin ?? 0,
      },
    })
  }))

  const accounts = requirePermission('accounts')
  router.get('/accounts', accounts, async (req, res) => {
    const query = requiredText(req.query.q, 'q', 254)
    const filter = { role: { $ne: 'admin' }, $or: [{ emailNormalized: normalizeEmail(query) }, { name: query }] }
    if (isObjectIdOrHexString(query)) filter.$or.push({ _id: query })
    const users = await User.find(filter).limit(50)
    const history = await collection('accountDecisions').find({ accountId: { $in: users.map(u => u.id) } })
      .sort({ createdAt: -1 }).toArray()
    res.json({ items: users.map(user => ({
      id: user.id, name: user.name, roles: rolesOf(user), status: user.accountStatus,
      version: user.sessionVersion, incidents: user.tutorIncidents.length,
      history: history.filter(d => d.accountId === user.id),
    })) })
  })
  router.post('/accounts/:id/status', accounts, protect, async (req, res) => {
    const { status, version, reason } = req.body ?? {}
    const id = req.params.id
    ensure(isObjectIdOrHexString(id) && ['active','disabled'].includes(status) && Number.isSafeInteger(version), 400)
    const note = requiredText(reason, 'reason')
    const result = await transaction(async session => {
      const target = await User.findById(id).session(session)
      ensure(target && target.role !== 'admin', 403, 'Chỉ xử lý tài khoản Client.')
      ensure(target.sessionVersion === version && target.accountStatus !== status)
      target.accountStatus = status
      target.sessionVersion++
      await target.save({ session })
      await collection('accountDecisions').insertOne({ _id: randomUUID(), accountId: target.id,
        actorId: req.authUser.id, status, reason: note, createdAt: new Date(), version: target.sessionVersion }, { session })
      if (rolesOf(target).includes('tutor')) await scheduleRankRefresh(target.id, 'account', session)
      return { status, version: target.sessionVersion }
    })
    res.json(result)
  })
  return router
}
