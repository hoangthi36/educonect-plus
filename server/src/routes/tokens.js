import { confirmSandboxPayment, createOrder, reportTransfer, tutorOrder } from '../services/payments.js'
import { readTokenPackage } from '../services/tokenPricing.js'
import { preparePayosCheckout, syncPayosOrder } from '../services/payos.js'
import { Router } from 'express'
import { requireAuth, requireRole, requirePermission } from '../middleware/auth.js'
import { collection, ensure, requiredText, transaction } from '../services/domain.js'
import { tokenPurchaseEligibility } from '../services/verification.js'
import { readWallet } from '../services/tokens.js'

export function tokenRouter(protect, receiver, sandbox = false, { payos = null, appOrigin } = {}) {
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
  router.get('/package', requireRole('tutor'), async (req, res) => {
    const tutorId = req.authUser.id
    const latest = await collection('payments').findOne({ tutorId }, { sort: { createdAt: -1 }, projection: { _id: 1 } })
    const pricing = await readTokenPackage()
    const enabled = pricing.amount === 0 || Boolean(payos || receiver)
    const access = await tokenPurchaseEligibility(tutorId, null, { enabled })
    res.json({ ...pricing, enabled, sandbox: pricing.amount > 0 && sandbox,
      provider: pricing.amount === 0 ? 'free' : payos ? 'payos' : sandbox ? 'sandbox' : 'manual', latest: latest?._id, ...access })
  })
  router.post('/orders', requireRole('tutor'), protect, async (req, res) => {
    const pricing = await readTokenPackage()
    ensure(pricing.amount === 0 || payos || receiver, 404, 'Chưa cấu hình thanh toán.')
    const requestId = requiredText(req.body?.requestId, 'requestId', 100)
    ensure(Object.keys(req.body).every(key => ['requestId', 'pricingVersion'].includes(key)), 400, 'Giá và số lượng do máy chủ xác định.')
    ensure(req.body.pricingVersion === undefined || Number.isSafeInteger(req.body.pricingVersion), 400, 'Phiên bản giá không hợp lệ.')
    const order = await createOrder(req.authUser.id, requestId, receiver,
      { sandbox, provider: payos ? 'payos' : undefined, checkout: true, pricingVersion: req.body.pricingVersion })
    await preparePayosCheckout(order, payos, appOrigin)
    res.status(201).json({ code: order._id })
  })
  if (sandbox) router.post('/orders/:code/sandbox-confirm', requireRole('tutor'), protect, async (req, res) => {
    ensure(req.body && Object.keys(req.body).length === 0, 400, 'Dữ liệu giao dịch do máy chủ xác định.')
    const order = await confirmSandboxPayment(req.authUser.id, req.params.code, { enabled: sandbox })
    res.json({ status: order.status })
  })
  router.post('/orders/:code/report', requireRole('tutor'), protect, async (req, res) => {
    const order = await reportTransfer(req.authUser.id, req.params.code)
    res.json({ status: order.status })
  })
  router.get('/orders/:code', requireRole('tutor'), async (req, res) => {
    let order = await collection('payments').findOne({ _id: req.params.code, tutorId: req.authUser.id })
    if (!order) return res.status(404).json({ error: { code: 'ORDER_NOT_FOUND', message: 'Không tìm thấy đơn của bạn.' } })
    order = await syncPayosOrder(order, payos)
    res.json({ order: await tutorOrder(order, receiver, sandbox) })
  })
  return router
}
