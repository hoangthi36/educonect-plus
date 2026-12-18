import { randomUUID } from 'node:crypto'
import { collection, ensure, requiredText, transaction } from './domain.js'
import { postTokens } from './tokens.js'

export const tokenPackage = Object.freeze({ amount: 300000, quantity: 2, currency: 'VND' })

// Only a verified provider adapter may call these functions. No public settlement endpoint.
export function createOrder(tutorId, requestId) {
  requiredText(tutorId, 'tutorId', 64)
  requiredText(requestId, 'requestId', 100)
  const key = tutorId + ':' + requestId
  return transaction(async session => {
    const requests = collection('paymentRequests')
    const prior = await requests.findOne({ _id: key }, { session })
    if (prior) return collection('payments').findOne({ _id: prior.code }, { session })
    const code = 'EC' + randomUUID().replaceAll('-', '').toUpperCase()
    const order = { _id: code, tutorId, ...tokenPackage, status: 'pending', createdAt: new Date() }
    await requests.insertOne({ _id: key, code }, { session })
    await collection('payments').insertOne(order, { session })
    return order
  })
}

export function reconcileTransfer({ transferId, code, amount, currency, confirmed }) {
  requiredText(transferId, 'transferId', 128)
  return transaction(async session => {
    const payments = collection('payments')
    const transfers = collection('paymentTransfers')
    const prior = await transfers.findOne({ _id: transferId }, { session })
    if (prior) ensure(prior.code === code && prior.amount === amount && prior.currency === currency)
    const order = typeof code === 'string' ? await payments.findOne({ _id: code }, { session }) : null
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
    return payments.findOneAndUpdate({ _id: code }, {
      $set: { status, transferId, updatedAt: new Date() },
    }, { returnDocument: 'after', session })
  })
}
