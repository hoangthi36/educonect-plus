import { Router } from 'express'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { collection } from '../services/domain.js'
import { getConnection, participant } from '../services/connections.js'
import { endTeaching, submitFinal } from '../services/teaching.js'

export function teachingRouter(protect) {
  const router = Router()
  router.use(requireAuth, requireRole('tutor', 'parent'))
  router.get('/', async (req, res) => {
    const projection = { privateReason: 0 }
    const items = await collection('teachingRecords').find(participant(req), { projection }).sort({ confirmedAt: -1 }).toArray()
    res.json({ items })
  })
  router.get('/notifications', async (req, res) => {
    const items = await collection('notifications').find({
      recipientId: req.authUser.id, recipientRole: req.activeRole,
    }).sort({ createdAt: -1 }).toArray()
    res.json({ items })
  })
  router.post('/:id/end', protect, async (req,res)=>{
    const result=await endTeaching(req)
    if(req.app.locals.realtime)req.app.locals.realtime.change(await getConnection(req),'teaching:changed')
    res.json(result)
  })
  router.post('/:id/final', requireRole('parent'), protect, async (req, res) => {
    await submitFinal(req)
    res.status(204).end()
  })
  return router
}
