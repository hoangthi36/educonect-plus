import { tokenPackage } from '../services/payments.js'
import { Router } from 'express'
import { requireAuth, requireRole, requirePermission } from '../middleware/auth.js'
import { collection, ensure, requiredText, transaction } from '../services/domain.js'
import { readWallet } from '../services/tokens.js'

export function tokenRouter() {
  const router = Router()
  router.use(requireAuth)
  router.get('/', requireRole('tutor'), async (req, res) => {
    const tutorId = req.authUser.id
    const filter = { tutorId }
    if (req.query.reference) filter.reference = requiredText(req.query.reference, 'reference', 128)
    const result = await transaction(async session => {
      const wallet = await readWallet(tutorId, session)
      const page = Number(req.query.page ?? 1)
      ensure(Number.isSafeInteger(page) && page>0,400)
      const items = await collection('tokenLedger').find(filter, { session }).sort({ createdAt: -1,_id:1 }).skip((page-1)*20).limit(21).toArray()
      return { wallet, items:items.slice(0,20), more:items.length>20 }
    })
    res.json(result)
  })
  router.get('/audit', requirePermission('tokens'), async (req, res) => {
    const code = requiredText(req.query.code, 'code', 128)
    const items = await collection('tokenLedger').find({ $or: [{ reference: code }, { caseId: code }] }).toArray()
    res.json({ items })
  })
  router.get('/package', requireRole('tutor'), (_req, res) => {
    res.json({ ...tokenPackage, enabled: false })
  })
  router.get('/orders/:code', requireRole('tutor'), async (req, res) => {
    const order = await collection('payments').findOne({ _id: req.params.code, tutorId: req.authUser.id },
      { projection: { status: 1, amount: 1, quantity: 1, createdAt: 1 } })
    if (!order) return res.status(404).json({ error: { code: 'ORDER_NOT_FOUND', message: 'Không tìm thấy đơn của bạn.' } })
    res.json({ order })
  })
  return router
}
