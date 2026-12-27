import { Router } from 'express'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { transaction } from '../services/domain.js'
import { listNotifications, markNotificationsRead } from '../services/notifications.js'

export function notificationsRouter(protect) {
  const router = Router()
  router.use(requireAuth, requireRole('parent', 'tutor', 'admin'))
  router.get('/', async (req, res) => res.json(await listNotifications(req.authUser, req.activeRole, req.query)))
  router.post('/read', protect, async (req, res) => {
    res.json(await transaction(session => markNotificationsRead(req.authUser, req.activeRole, req.body?.ids, session)))
  })
  return router
}
