import { randomInt, randomUUID } from 'node:crypto'
import { QRPay } from 'vietnam-qr-pay'
import QRCode from 'qrcode'
import { afterCommit, collection, ensure, notify, requiredText, transaction } from './domain.js'
import User from '../models/User.js'
import { tokenPurchaseEligibility } from './verification.js'
import { recordAdminAudit } from './adminAudit.js'
import { postTokens } from './tokens.js'
import { readTokenPackage, tokenPackage } from './tokenPricing.js'

export { tokenPackage } from './tokenPricing.js'
export const sandboxReceiver = Object.freeze({
  bankBin: '970422', bankNumber: '0000000000', accountName: 'EDUCONECT SANDBOX', bankName: 'MB · Giả lập',
})

export function transferPayload(order) {
  const { bankBin, bankNumber } = order.receiver
  return QRPay.initVietQR({ bankBin, bankNumber, amount: String(order.amount), purpose: order._id }).build()
}

export async function tutorOrder(order, receiver, sandbox = false) {
  const { _id, amount, quantity, status, createdAt, updatedAt } = order
  const view = { _id, amount, quantity, status, createdAt, updatedAt,
    provider: order.provider ?? 'manual', sandbox: order.sandbox === true,
    canConfirmSandbox: sandbox && order.sandbox === true }
  if (status === 'pending' && order.provider === 'payos' && order.payos?.checkoutUrl)
    view.checkoutUrl = order.payos.checkoutUrl
  if (status === 'pending' && order.provider === 'payos' && order.payos?.qrCode) {
    view.receiver = order.payos.receiver
    view.description = order.payos.description
    view.checkoutUrl = order.payos.checkoutUrl
    view.qr = await QRCode.toDataURL(order.payos.qrCode, { width: 320, margin: 4 })
    return view
  }
  if (status === 'pending' && order.receiver && receiver &&
      order.receiver.bankBin === receiver.bankBin && order.receiver.bankNumber === receiver.bankNumber) {
    view.receiver = receiver
    view.qr = await QRCode.toDataURL(transferPayload(order), { width: 320, margin: 4 })
  }
  return view
}

export function createOrder(tutorId, requestId, receiver, { sandbox = false, provider, checkout = false, pricingVersion } = {}) {
  requiredText(tutorId, 'tutorId', 64)
  requiredText(requestId, 'requestId', 100)
  const key = tutorId + ':' + requestId
  return transaction(async session => {
    const requests = collection('paymentRequests')
    if (receiver || provider || checkout) await tokenPurchaseEligibility(tutorId, session, { required: true })
    const prior = await requests.findOne({ _id: key }, { session })
    if (prior) return collection('payments').findOne({ _id: prior.code }, { session })
    const code = 'EC' + randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase()
    const pricing = await readTokenPackage(session)
    ensure(pricingVersion === undefined || pricingVersion === pricing.version, 409, 'Giá Token vừa thay đổi. Hãy kiểm tra giá mới và mua lại.')
    const free = pricing.amount === 0
    ensure(!checkout || free || receiver || provider === 'payos', 503, 'Chưa cấu hình PayOS để nhận chuyển khoản.')
    const order = { _id: code, tutorId, amount: pricing.amount, quantity: pricing.quantity,
      currency: pricing.currency, unitPrice: pricing.unitPrice, pricingVersion: pricing.version, sandbox: !free && sandbox,
      provider: free ? 'free' : provider ?? (sandbox ? 'sandbox' : 'manual'), status: 'pending', createdAt: new Date() }
    if (receiver && !free && provider !== 'payos') order.receiver = receiver
    if (order.provider === 'payos') {
      order.payosOrderCode = randomInt(1, 281474976710655)
      await collection('payosOrders').insertOne({ _id: order.payosOrderCode, code }, { session })
    }
    await requests.insertOne({ _id: key, code }, { session })
    await collection('payments').insertOne(order, { session })
    if (free) return reconcileInSession({ transferId: 'FREE/' + code, code, amount: 0,
      currency: order.currency, confirmed: true }, null, session)
    afterCommit(session, 'payment:changed', { tutorId })
    return order
  })
}

export function reportTransfer(tutorId, code) {
  return transaction(async session => {
    const order = await collection('payments').findOne({ _id: code, tutorId }, { session })
    ensure(order, 404, 'Không tìm thấy đơn của bạn.')
    ensure(!order.sandbox, 409, 'Đơn sandbox cần xác nhận bằng chức năng giả lập.')
    ensure(!['payos', 'free'].includes(order.provider), 409, 'Đơn này được hệ thống tự động xác nhận.')
    if (order.status === 'reconciling') return order
    ensure(order.status === 'pending' && order.receiver)
    const updated = await collection('payments').findOneAndUpdate({ _id: code, tutorId, status: 'pending' },
      { $set: { status: 'reconciling', updatedAt: new Date() } }, { session, returnDocument: 'after' })
    ensure(updated)
    afterCommit(session, 'payment:changed', { tutorId })
    return updated
  })
}

export function confirmManualPayment(code, body, adminId) {
  const transferId = requiredText(body?.transferId, 'transferId', 128).toUpperCase()
  ensure(/^[A-Z0-9][A-Z0-9._/-]*$/.test(transferId), 400, 'Mã giao dịch ngân hàng không hợp lệ.')
  ensure(body?.verified === true && typeof body.reference === 'string' && body.reference.trim().toUpperCase() === code,
    400, 'Cần đối chiếu nội dung chuyển khoản với mã đơn.')
  ensure(Number.isSafeInteger(body.amount) && body.amount > 0, 400, 'Cần số tiền thực nhận bằng VND.')
  return reconcileTransfer({ transferId, code, amount: body.amount, currency: 'VND', confirmed: true }, adminId)
}

export function reconcileTransfer({ transferId, code, amount, currency, confirmed }, adminId) {
  requiredText(transferId, 'transferId', 128)
  return transaction(session => reconcileInSession({ transferId, code, amount, currency, confirmed }, adminId, session))
}

export function confirmSandboxPayment(tutorId, code, { enabled = false } = {}) {
  ensure(enabled, 404, 'Sandbox thanh toán chưa được bật.')
  return transaction(async session => {
    const order = await collection('payments').findOne({ _id: code, tutorId }, { session })
    ensure(order, 404, 'Không tìm thấy đơn của bạn.')
    ensure(order.sandbox === true, 409, 'Chỉ được giả lập đơn tạo trong sandbox.')
    ensure(Number.isSafeInteger(order.amount) && order.amount > 0 && order.quantity === tokenPackage.quantity &&
      order.currency === tokenPackage.currency, 409, 'Đơn không khớp gói Token.')
    await tokenPurchaseEligibility(tutorId, session, { required: true })
    ensure(['pending', 'reconciling', 'paid'].includes(order.status))
    const transferId = 'SANDBOX/' + code
    ensure(order.status !== 'paid' || order.transferId === transferId)
    return reconcileInSession({ transferId, code, amount: order.amount, currency: order.currency, confirmed: true },
      null, session, tutorId)
  })
}

async function reconcileInSession({ transferId, code, amount, currency, confirmed }, adminId, session, sandboxActor) {
    const payments = collection('payments')
    const transfers = collection('paymentTransfers')
    const prior = await transfers.findOne({ _id: transferId }, { session })
    if (prior) ensure(prior.code === code && prior.amount === amount && prior.currency === currency,
      409, 'Mã ngân hàng đã được ghi nhận với giao dịch khác.')
    const order = typeof code === 'string' ? await payments.findOne({ _id: code }, { session }) : null
    ensure(!order?.sandbox || sandboxActor === order.tutorId, 409, 'Đơn sandbox chỉ được xác nhận qua giả lập.')
    if (adminId) {
      ensure(order, 404, 'Không tìm thấy đơn.')
      ensure(!['payos', 'free'].includes(order.provider), 409, 'Đơn này được hệ thống tự động xác nhận.')
      ensure(order.currency === tokenPackage.currency && Number.isSafeInteger(order.amount) && order.amount > 0 &&
        order.quantity === tokenPackage.quantity, 409, 'Đơn không khớp gói Token.')
      ensure(['pending', 'reconciling', 'review'].includes(order.status) ||
        (prior?.status === 'paid' && order.transferId === transferId), 409, 'Đơn đã được xử lý.')
      if (prior?.status === 'review' && order.status === 'review' && order.transferId === transferId) return order
    }
    if (prior?.status === 'paid') return order
    const matches = order && order.amount === amount && order.currency === currency && order.status !== 'paid'
    const status = !matches ? 'review' : confirmed === true ? 'paid' : 'reconciling'
    await transfers.updateOne({ _id: transferId }, {
      $set: { status, code: code ?? null, amount, currency },
    }, { upsert: true, session })
    if (!order || order.status === 'paid') return { status: 'review' }
    if (status === 'paid') {
      await postTokens({ tutorId: order.tutorId, type: 'purchase', reference: code }, session)
      await notify('payment:' + code + ':tutor', order.tutorId, 'paymentPaid', code, session, 'tutor')
      const admins = await User.find({ role: 'admin', accountStatus: 'active', adminPermissions: 'tokens' })
        .select('_id').session(session).lean()
      for (const admin of admins) await notify('payment:' + code + ':' + admin._id,
        String(admin._id), order.sandbox ? 'sandboxPaymentPaid' : 'paymentPaid', code, session, 'admin')
    }
    const updated = await payments.findOneAndUpdate({ _id: code }, {
      $set: { status, transferId, receivedAmount: amount, updatedAt: new Date(), ...(adminId && { reviewedBy: adminId }) },
    }, { returnDocument: 'after', session })
    ensure(updated)
    if (adminId) await recordAdminAudit({
      actorId: adminId, targetType: 'payment', targetId: code,
      action: status === 'paid' ? 'confirm_payment' : 'review_payment',
      reason: 'Đối soát thủ công theo sao kê', before: { status: order.status },
      after: { status, amount, currency, quantity: status === 'paid' ? order.quantity : 0 },
    }, session)
    if (sandboxActor && status === 'paid') await recordAdminAudit({
      actorId: sandboxActor, targetType: 'payment', targetId: code, action: 'sandbox_confirm_payment',
      reason: 'Gia sư xác nhận thanh toán giả lập; không có giao dịch ngân hàng',
      before: { status: order.status }, after: { status, amount, currency, quantity: order.quantity, sandbox: true },
    }, session)
    afterCommit(session, 'payment:changed', { tutorId: order.tutorId })
    return updated
}
