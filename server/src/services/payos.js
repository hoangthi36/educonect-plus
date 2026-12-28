import { PayOS } from '@payos/node'
import { Banks } from 'vietnam-qr-pay'
import { collection, ensure, transaction, afterCommit, requiredText } from './domain.js'
import { reconcileTransfer } from './payments.js'

export function createPayosClient(credentials) {
  return credentials ? new PayOS({ ...credentials, timeout: 10000, maxRetries: 1, logLevel: 'off' }) : null
}

function checkoutUrl(value) {
  const url = new URL(value)
  ensure(url.protocol === 'https:' && url.hostname === 'pay.payos.vn', 502, 'Liên kết PayOS không hợp lệ.')
  return url.href
}

// External API calls run after the local order commits. Retries reuse its orderCode.
export async function preparePayosCheckout(order, payos, appOrigin) {
  if (order.provider !== 'payos' || order.status !== 'pending' || order.payos) return order
  ensure(payos, 503, 'Chưa cấu hình PayOS.')
  const returnUrl = appOrigin + '/tutor/credits?payment=' + encodeURIComponent(order._id)
  let link
  try {
    link = await payos.paymentRequests.create({ orderCode: order.payosOrderCode, amount: order.amount,
      description: order._id, items: [{ name: 'Token EduConect', quantity: order.quantity, price: order.unitPrice }],
      returnUrl, cancelUrl: returnUrl })
  } catch {
    // A timeout may occur after PayOS has already created the link.
    let existing
    try { existing = await payos.paymentRequests.get(order.payosOrderCode) }
    catch { ensure(false, 503, 'Chưa tạo được liên kết PayOS. Hãy thử lại; mã đơn và giá được giữ nguyên.') }
    ensure(existing.orderCode === order.payosOrderCode && existing.amount === order.amount,
      502, 'Thông tin PayOS không khớp đơn.')
    const id = requiredText(existing.id, 'paymentLinkId', 100)
    link = { orderCode: existing.orderCode, amount: existing.amount, currency: 'VND', paymentLinkId: id,
      checkoutUrl: 'https://pay.payos.vn/web/' + encodeURIComponent(id), description: order._id }
  }
  ensure(link.orderCode === order.payosOrderCode && link.amount === order.amount && link.currency === order.currency,
    502, 'Thông tin PayOS không khớp đơn.')
  const details = { paymentLinkId: requiredText(link.paymentLinkId, 'paymentLinkId', 100),
    checkoutUrl: checkoutUrl(link.checkoutUrl), description: link.description,
    ...(link.qrCode && { qrCode: link.qrCode, receiver: { bankBin: link.bin,
      bankName: Banks.find(bank => bank.bin === link.bin)?.shortName ?? 'Ngân hàng ' + link.bin,
      bankNumber: link.accountNumber, accountName: link.accountName } }) }
  await collection('payments').updateOne({ _id: order._id, provider: 'payos', payos: { $exists: false } },
    { $set: { payos: details } })
  return collection('payments').findOne({ _id: order._id })
}

export async function receivePayosWebhook(body, payos) {
  ensure(payos, 503, 'Chưa cấu hình PayOS.')
  let data
  try { data = await payos.webhooks.verify(body) }
  catch { ensure(false, 400, 'Chữ ký hoặc dữ liệu webhook PayOS không hợp lệ.') }
  if (data.code !== '00') return { status: 'ignored' }
  const mapping = await collection('payosOrders').findOne({ _id: data.orderCode })
  // PayOS sends a sample transaction when registering the webhook.
  if (!mapping) return { status: 'ignored' }
  const order = await collection('payments').findOne({ _id: mapping.code, provider: 'payos' })
  ensure(order && (!order.payos || order.payos.paymentLinkId === data.paymentLinkId), 409, 'Sai liên kết thanh toán.')
  requiredText(data.reference, 'reference', 120)
  ensure(Number.isSafeInteger(data.amount) && data.amount > 0, 400, 'Số tiền webhook không hợp lệ.')
  return reconcileTransfer({ transferId: 'PAYOS/' + data.reference, code: order._id,
    amount: data.amount, currency: data.currency, confirmed: true })
}

// Signed PayOS status is a fallback if the webhook is delayed or the buyer cancels.
export async function syncPayosOrder(order, payos) {
  if (!payos || order.provider !== 'payos' || !['pending', 'reconciling', 'review'].includes(order.status)) return order
  const claimed = await collection('payments').updateOne({ _id: order._id,
    $or: [{ payosCheckedAt: { $exists: false } }, { payosCheckedAt: { $lt: new Date(Date.now() - 15000) } }] },
  { $set: { payosCheckedAt: new Date() } })
  if (!claimed.modifiedCount) return order
  let info
  try { info = await payos.paymentRequests.get(order.payosOrderCode) }
  catch { return order }
  if (info.orderCode !== order.payosOrderCode || info.amount !== order.amount ||
      (order.payos && info.id !== order.payos.paymentLinkId)) return order
  if (info.status === 'PAID') {
    if (!Number.isSafeInteger(info.amountPaid) || info.amountPaid <= 0) return order
    await reconcileTransfer({ transferId: 'PAYOS/STATUS/' + order.payosOrderCode + '/' + info.amountPaid, code: order._id,
      amount: info.amountPaid, currency: order.currency, confirmed: true })
    return collection('payments').findOne({ _id: order._id })
  }
  if (['CANCELLED', 'EXPIRED', 'FAILED'].includes(info.status) && info.amountPaid === 0) {
    return transaction(async session => {
      const updated = await collection('payments').findOneAndUpdate({ _id: order._id, status: 'pending' },
        { $set: { status: info.status.toLowerCase(), updatedAt: new Date() } }, { session, returnDocument: 'after' })
      if (updated) afterCommit(session, 'payment:changed', { tutorId: order.tutorId })
      return updated ?? collection('payments').findOne({ _id: order._id }, { session })
    })
  }
  return collection('payments').findOne({ _id: order._id })
}
