import { randomUUID } from 'node:crypto'
import { QRPay } from 'vietnam-qr-pay'
import QRCode from 'qrcode'
import { afterCommit, collection, ensure, requiredText, transaction } from './domain.js'
import { verifiedTutor } from './verification.js'
import { recordAdminAudit } from './adminAudit.js'
import { postTokens } from './tokens.js'

export const tokenPackage = Object.freeze({ amount: 300000, quantity: 2, currency: 'VND' })

export function transferPayload(order) {
  const { bankBin, bankNumber } = order.receiver
  return QRPay.initVietQR({ bankBin, bankNumber, amount: String(order.amount), purpose: order._id }).build()
}

export async function tutorOrder(order, receiver) {
  const { _id, amount, quantity, status, createdAt, updatedAt } = order
  const view = { _id, amount, quantity, status, createdAt, updatedAt }
  if (status === 'pending' && order.receiver && receiver &&
      order.receiver.bankBin === receiver.bankBin && order.receiver.bankNumber === receiver.bankNumber) {
    view.receiver = receiver
    view.qr = await QRCode.toDataURL(transferPayload(order), { width: 320, margin: 4 })
  }
  return view
}

export function createOrder(tutorId, requestId, receiver) {
  requiredText(tutorId, 'tutorId', 64)
  requiredText(requestId, 'requestId', 100)
  const key = tutorId + ':' + requestId
  return transaction(async session => {
    const requests = collection('paymentRequests')
    if (receiver) ensure(await verifiedTutor(tutorId, session), 403, 'Cần xác minh gia sư trước khi mua Token.')
    const prior = await requests.findOne({ _id: key }, { session })
    if (prior) return collection('payments').findOne({ _id: prior.code }, { session })
    const code = 'EC' + randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase()
    const order = { _id: code, tutorId, ...tokenPackage, status: 'pending', createdAt: new Date() }
    if (receiver) order.receiver = receiver
    await requests.insertOne({ _id: key, code }, { session })
    await collection('payments').insertOne(order, { session })
    afterCommit(session, 'payment:changed', { tutorId })
    return order
  })
}

export function reportTransfer(tutorId, code) {
  return transaction(async session => {
    const order = await collection('payments').findOne({ _id: code, tutorId }, { session })
    ensure(order, 404, 'Không tìm thấy đơn của bạn.')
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
  return transaction(async session => {
    const payments = collection('payments')
    const transfers = collection('paymentTransfers')
    const prior = await transfers.findOne({ _id: transferId }, { session })
    if (prior) ensure(prior.code === code && prior.amount === amount && prior.currency === currency,
      409, 'Mã ngân hàng đã được ghi nhận với giao dịch khác.')
    const order = typeof code === 'string' ? await payments.findOne({ _id: code }, { session }) : null
    if (adminId) {
      ensure(order, 404, 'Không tìm thấy đơn.')
      ensure(order.currency === tokenPackage.currency && order.amount === tokenPackage.amount &&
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
    afterCommit(session, 'payment:changed', { tutorId: order.tutorId })
    return updated
  })
}
