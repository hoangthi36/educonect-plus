import { createOrder, reportTransfer, tokenPackage, tutorOrder } from '../services/payments.js'
import { Router } from 'express'
import { requireAuth, requireRole, requirePermission } from '../middleware/auth.js'
import { collection, ensure, requiredText, transaction } from '../services/domain.js'
import { verifiedTutor } from '../services/verification.js'
import { readWallet } from '../services/tokens.js'

export function tokenRouter(protect, receiver) {
  const router = Router()
  router.use(requireAuth)
  router.get('/', requireRole('tutor'), async (req, res) => {
    const tutorId = req.authUser.id
    const filter = { tutorId }
    if (req.query.reference) filter.reference = requiredText(req.query.reference, 'reference', 128)
    const result = await transaction(async session => {
      const wallet = await readWallet(tutorId, session)
      const items = await collection('tokenLedger').find(filter, { session }).sort({ createdAt: -1 }).toArray()
      return { wallet, items }
    })
    res.json(result)
  })
  router.get('/audit', requirePermission('tokens'), async (req, res) => {
    const code = requiredText(req.query.code, 'code', 128)
    const items = await collection('tokenLedger').find({ $or: [{ reference: code }, { caseId: code }] }).toArray()
    res.json({ items })
  })
  router.get('/package', requireRole('tutor'), async (req, res) => {
    const tutorId = req.authUser.id
    const latest = await collection('payments').findOne({ tutorId }, { sort: { createdAt: -1 }, projection: { _id: 1 } })
    res.json({ ...tokenPackage, enabled: Boolean(receiver), latest: latest?._id,
      eligible: Boolean(receiver && await verifiedTutor(tutorId, null)) })
  })
  router.post('/orders', requireRole('tutor'), protect, async (req, res) => {
    ensure(receiver, 503, 'Chưa cấu hình tài khoản nhận chuyển khoản.')
    const requestId = requiredText(req.body?.requestId, 'requestId', 100)
    ensure(Object.keys(req.body).length === 1, 400, 'Giá và số lượng do máy chủ xác định.')
    const order = await createOrder(req.authUser.id, requestId, receiver)
    res.status(201).json({ code: order._id })
  })
  router.post('/orders/:code/report', requireRole('tutor'), protect, async (req, res) => {
    const order = await reportTransfer(req.authUser.id, req.params.code)
    res.json({ status: order.status })
  })
  router.get('/orders/:code', requireRole('tutor'), async (req, res) => {
    const order = await collection('payments').findOne({ _id: req.params.code, tutorId: req.authUser.id },
      { projection: { status: 1, amount: 1, quantity: 1, createdAt: 1, updatedAt: 1, receiver: 1 } })
    if (!order) return res.status(404).json({ error: { code: 'ORDER_NOT_FOUND', message: 'Không tìm thấy đơn của bạn.' } })
    res.json({ order: await tutorOrder(order, receiver) })
  })
  return router
}
