import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { PayOS } from '@payos/node'
import request from 'supertest'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { createApp } from '../src/app.js'
import { readConfig } from '../src/config/env.js'
import User from '../src/models/User.js'
import { hashPassword } from '../src/utils/password.js'
import { collection } from '../src/services/domain.js'
import { readWallet } from '../src/services/tokens.js'
import { aggregateMonthlyRevenue } from '../src/services/adminDashboard.js'

const origin = 'http://127.0.0.1:5173'
const password = randomUUID()
const credentials = { clientId: 'fixture-client', apiKey: 'fixture-api', checksumKey: randomUUID() }
const sdk = new PayOS({ ...credentials, logLevel: 'off' })
const remote = new Map()
const creates = []
let failCreate = false
let unavailable = false
const payos = {
  webhooks: { verify: body => sdk.webhooks.verify(body) },
  paymentRequests: {
    async create(body) {
      creates.push(body)
      if (unavailable) throw new Error('Provider unavailable')
      const id = 'link' + body.orderCode
      const link = { orderCode: body.orderCode, amount: body.amount, currency: 'VND', paymentLinkId: id,
        status: 'PENDING', bin: '970422', accountNumber: '0123456789', accountName: 'EDUCONECT QA',
        description: body.description, qrCode: 'test-vietqr-' + body.orderCode,
        checkoutUrl: 'https://pay.payos.vn/web/' + id }
      remote.set(body.orderCode, { id, orderCode: body.orderCode, amount: body.amount, amountPaid: 0,
        amountRemaining: body.amount, status: 'PENDING', transactions: [] })
      if (failCreate) throw new Error('Simulated timeout after provider created link')
      return link
    },
    async get(code) {
      if (unavailable) throw new Error('Provider unavailable')
      const info = remote.get(code)
      if (!info) throw new Error('not found')
      return info
    },
  },
}
let repl, app, freeApp, hash, admin
before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connectDatabase(repl.getUri('payos_tests'))
  hash = await hashPassword(password)
  const config = { nodeEnv: 'test', production: false, appOrigin: origin, sessionSecret: randomUUID(),
    sessionTtlHours: 1, sessionCookieName: 'payos.sid', loginRateLimitMax: 100 }
  app = createApp({ config, payosClient: payos })
  freeApp = createApp({ config, payosClient: null })
  admin = await actor('admin', { permissions: ['tokens'] })
})
after(async () => { await disconnectDatabase(); await repl?.stop() })

async function actor(role, { application = app, verified = true, permissions = [] } = {}) {
  const email = randomUUID() + '@example.test'
  const user = await User.create({ emailVerifiedAt: new Date(), role, name: 'PayOS QA', emailNormalized: email, passwordHash: hash,
    adminPermissions: permissions })
  if (role === 'tutor' && verified) await collection('verification').insertOne({ _id: user.id, status: 'verified' })
  const agent = request.agent(application)
  let csrf = (await agent.get('/api/auth/csrf')).body.csrfToken
  const send = (method, path, body = {}) => agent[method]('/api/' + path)
    .set('Origin', origin).set('x-csrf-token', csrf).send(body)
  await send('post', 'auth/login', { email, password }).expect(200)
  csrf = (await agent.get('/api/auth/csrf')).body.csrfToken
  return { id: user.id, agent, post: (path, body) => send('post', path, body),
    patch: (path, body) => send('patch', path, body), get: path => agent.get('/api/' + path) }
}

async function price(unitPrice) {
  const current = (await admin.get('admin/tokens/pricing').expect(200)).body.package
  return (await admin.patch('admin/tokens/pricing', { unitPrice, version: current.version }).expect(200)).body.package
}

async function newOrder(tutor) {
  const code = (await tutor.post('tokens/orders', { requestId: randomUUID() }).expect(201)).body.code
  return collection('payments').findOne({ _id: code })
}

async function webhook(order, overrides = {}) {
  const data = { orderCode: order.payosOrderCode, amount: order.amount, description: order._id,
    accountNumber: '0123456789', reference: 'BANK-' + order._id, transactionDateTime: '2026-12-28 10:00:00',
    currency: 'VND', paymentLinkId: order.payos.paymentLinkId, code: '00', desc: 'Thành công', ...overrides }
  const signature = await sdk.crypto.createSignatureFromObj(data, credentials.checksumKey)
  return { code: '00', desc: 'success', success: true, data, signature }
}
const deliver = body => request(app).post('/api/payments/payos/webhook').send(body)

test('PayOS config requires all three credentials and defaults to disabled', () => {
  const env = { MONGODB_URI: 'mongodb://fixture.invalid/test', SESSION_SECRET: randomUUID(), APP_ORIGIN: origin }
  assert.equal(readConfig(env).payos, null)
  assert.throws(() => readConfig({ ...env, PAYOS_CLIENT_ID: 'partial' }), /PAYOS/)
  assert.deepEqual(readConfig({ ...env, PAYOS_CLIENT_ID: credentials.clientId, PAYOS_API_KEY: credentials.apiKey,
    PAYOS_CHECKSUM_KEY: credentials.checksumKey }).payos, credentials)
})

test('pricing enforces permission, CSRF, integer amounts including zero, versions and audit', async () => {
  const tutor = await actor('tutor')
  const limited = await actor('admin', { permissions: ['support'] })
  await request(app).get('/api/admin/tokens/pricing').expect(401)
  await tutor.get('admin/tokens/pricing').expect(403)
  await limited.patch('admin/tokens/pricing', { unitPrice: 0, version: 0 }).expect(403)
  await admin.agent.patch('/api/admin/tokens/pricing').set('Origin', origin)
    .send({ unitPrice: 0, version: 0 }).expect(403)
  const before = (await admin.get('admin/tokens/pricing')).body
  assert.equal(before.payosConfigured, true)
  assert.equal(before.package.unitPrice, 150000)
  for (const unitPrice of [-1, 0.5, '0', null, 1000000001]) {
    await admin.patch('admin/tokens/pricing', { unitPrice, version: before.package.version }).expect(400)
  }
  await admin.patch('admin/tokens/pricing', { unitPrice: 0 }).expect(400)
  await price(0)
  await admin.patch('admin/tokens/pricing', { unitPrice: 1, version: before.package.version }).expect(409)
  assert.equal(await collection('adminAudit').countDocuments({ targetId: 'tokenPricing', action: 'update_token_pricing' }), 1)
  assert.equal((await tutor.get('tokens/package')).body.amount, 0)
  await price(150000)
})

test('zero-price checkout works without PayOS, credits once under contention and retains order price', async () => {
  await price(0)
  const tutor = await actor('tutor', { application: freeApp })
  const outsider = await actor('tutor', { application: freeApp })
  const unverified = await actor('tutor', { application: freeApp, verified: false })
  const access = (await tutor.get('tokens/package')).body
  assert.equal(access.enabled && access.eligible && access.provider === 'free', true)
  const count = creates.length
  const requestId = randomUUID()
  await unverified.post('tokens/orders', { requestId }).expect(403)
  await tutor.post('tokens/orders', { requestId, amount: 0, quantity: 100 }).expect(400)
  const race = await Promise.all([tutor.post('tokens/orders', { requestId }), tutor.post('tokens/orders', { requestId })])
  assert.ok(race.some(result => result.status === 201))
  assert.ok(race.every(result => [201, 409].includes(result.status)))
  const code = (await tutor.post('tokens/orders', { requestId }).expect(201)).body.code
  const view = (await tutor.get('tokens/orders/' + code)).body.order
  assert.equal(view.status, 'paid')
  assert.equal(view.amount, 0)
  assert.equal(view.provider, 'free')
  assert.equal(view.qr, undefined)
  assert.equal(creates.length, count)
  assert.equal((await readWallet(tutor.id)).available, 2)
  assert.equal(await collection('tokenLedger').countDocuments({ reference: code }), 1)
  assert.equal(await collection('notifications').countDocuments({ reference: code, recipientId: tutor.id }), 1)
  assert.equal(await collection('notifications').countDocuments({ reference: code, recipientId: admin.id }), 1)
  await outsider.get('tokens/orders/' + code).expect(404)
  await tutor.post('tokens/orders/' + code + '/report').expect(409)
  const listing = (await admin.get('admin/tokens/payments?q=' + code)).body
  assert.equal(listing.summary.paidOrders, 1)
  assert.equal(listing.summary.paidAmountVnd, 0)
  await price(150000)
  assert.equal((await tutor.get('tokens/orders/' + code)).body.order.amount, 0)
  assert.equal((await tutor.get('tokens/package')).body.enabled, false)
  await tutor.post('tokens/orders', { requestId: randomUUID() }).expect(404)
})

test('free paid orders count in the dashboard without adding revenue', () => {
  const revenue = aggregateMonthlyRevenue([{ _id: 'free', amount: 0, currency: 'VND', status: 'paid',
    updatedAt: new Date('2026-12-28T00:00:00Z') }], ['2026-12'])
  assert.equal(revenue.totalOrders, 1)
  assert.equal(revenue.totalAmount, 0)
})

test('PayOS checkout uses server pricing, rejects forged return status and blocks self/manual confirmation', async () => {
  const tutor = await actor('tutor')
  const outsider = await actor('tutor')
  const pricing = await price(1000)
  await tutor.post('tokens/orders', { requestId: randomUUID(), pricingVersion: pricing.version - 1 }).expect(409)
  const requestId = randomUUID()
  const code = (await tutor.post('tokens/orders', { requestId, pricingVersion: pricing.version }).expect(201)).body.code
  assert.equal((await tutor.post('tokens/orders', { requestId })).body.code, code)
  const order = (await tutor.get('tokens/orders/' + code + '?status=PAID&cancel=false')).body.order
  assert.equal(order.status, 'pending')
  assert.equal(order.amount, 2000)
  assert.equal(order.provider, 'payos')
  assert.ok(order.qr.startsWith('data:image/png;base64,'))
  assert.ok(order.checkoutUrl.startsWith('https://pay.payos.vn/'))
  assert.equal(order.payosOrderCode, undefined)
  assert.equal(creates.at(-1).items[0].price, 1000)
  assert.equal(creates.at(-1).returnUrl, origin + '/tutor/credits?payment=' + code)
  await outsider.get('tokens/orders/' + code).expect(404)
  await tutor.post('tokens/orders/' + code + '/report').expect(409)
  await tutor.post('tokens/orders/' + code + '/sandbox-confirm').expect(404)
  await admin.post('admin/tokens/payments/' + code + '/confirm', {
    amount: 2000, verified: true, transferId: 'BANK-TEST', reference: code,
  }).expect(409)
  assert.equal((await readWallet(tutor.id)).available, 0)
  await price(150000)
})

test('verified webhook credits once despite duplicate delivery and later price change', async () => {
  const tutor = await actor('tutor')
  const order = await newOrder(tutor)
  await price(25)
  const payload = await webhook(order)
  const race = await Promise.all([deliver(payload), deliver(payload)])
  assert.ok(race.some(result => result.status === 200))
  assert.ok(race.every(result => [200, 409].includes(result.status)))
  await deliver(payload).expect(200)
  await deliver(await webhook(order, { reference: 'SECOND-' + order._id })).expect(200)
  assert.equal((await readWallet(tutor.id)).available, 2)
  assert.equal(await collection('tokenLedger').countDocuments({ reference: order._id }), 1)
  assert.equal(await collection('notifications').countDocuments({ reference: order._id, recipientId: admin.id }), 1)
  const result = (await tutor.get('tokens/orders/' + order._id)).body.order
  assert.equal(result.status, 'paid')
  assert.equal(result.amount, 300000)
  assert.equal(result.checkoutUrl, undefined)
  await price(150000)
})

test('webhook rejects bad signatures/link IDs; failed, unknown, wrong amounts/currency never credit', async () => {
  const tutor = await actor('tutor')
  const order = await newOrder(tutor)
  await deliver({}).expect(400)
  const tampered = await webhook(order)
  tampered.data.amount = 1
  await deliver(tampered).expect(400)
  await deliver(await webhook(order, { paymentLinkId: 'wrong-link' })).expect(409)
  await deliver(await webhook(order, { orderCode: 0 })).expect(200)
  await deliver(await webhook(order, { code: '01' })).expect(200)
  await deliver(await webhook(order, { amount: order.amount - 1, reference: 'UNDER-' + order._id })).expect(200)
  await deliver(await webhook(order, { currency: 'USD', reference: 'USD-' + order._id })).expect(200)
  assert.equal((await readWallet(tutor.id)).available, 0)
  assert.equal((await tutor.get('tokens/orders/' + order._id)).body.order.status, 'review')
  await deliver(await webhook(order)).expect(200)
  assert.equal((await readWallet(tutor.id)).available, 2)
})

test('webhook rollback leaves no credit or transfer; retry succeeds after failure is removed', async () => {
  const tutor = await actor('tutor')
  const order = await newOrder(tutor)
  const key = 'payment:' + order._id + ':tutor'
  await collection('notifications').insertOne({ _id: key })
  const payload = await webhook(order)
  await deliver(payload).expect(409)
  assert.equal((await readWallet(tutor.id)).available, 0)
  assert.equal(await collection('paymentTransfers').countDocuments({ code: order._id }), 0)
  assert.equal(await collection('tokenLedger').countDocuments({ reference: order._id }), 0)
  await collection('notifications').deleteOne({ _id: key })
  await deliver(payload).expect(200)
  assert.equal((await readWallet(tutor.id)).available, 2)
})

test('checkout recovers a remote link after timeout and signed status handles payment/cancellation', async () => {
  const tutor = await actor('tutor')
  let order
  failCreate = true
  try { order = await newOrder(tutor) } finally { failCreate = false }
  const info = remote.get(order.payosOrderCode)
  info.status = 'PAID'
  info.amountPaid = info.amount
  info.amountRemaining = 0
  assert.equal((await tutor.get('tokens/orders/' + order._id)).body.order.status, 'paid')
  await deliver(await webhook(order)).expect(200)
  assert.equal((await readWallet(tutor.id)).available, 2)
  assert.equal(await collection('tokenLedger').countDocuments({ reference: order._id }), 1)
  const cancelled = await newOrder(tutor)
  remote.get(cancelled.payosOrderCode).status = 'CANCELLED'
  assert.equal((await tutor.get('tokens/orders/' + cancelled._id)).body.order.status, 'cancelled')
  assert.equal((await readWallet(tutor.id)).available, 2)
})

test('provider outage keeps a retryable order with the same price and code', async () => {
  const tutor = await actor('tutor')
  const requestId = randomUUID()
  unavailable = true
  try { await tutor.post('tokens/orders', { requestId }).expect(503) }
  finally { unavailable = false }
  const saved = await collection('payments').findOne({ tutorId: tutor.id })
  assert.equal(saved.amount, 300000)
  assert.equal(saved.updatedAt, undefined)
  await price(1000)
  const retry = (await tutor.post('tokens/orders', { requestId }).expect(201)).body
  assert.equal(retry.code, saved._id)
  assert.equal(await collection('payments').countDocuments({ tutorId: tutor.id }), 1)
  assert.equal(creates.at(-1).amount, 300000)
  await price(150000)
})

test('the same bank reference cannot credit two orders, including sync and webhook racing', async () => {
  const tutor = await actor('tutor')
  const first = await newOrder(tutor)
  const firstPayload = await webhook(first)
  await deliver(firstPayload).expect(200)
  const second = await newOrder(tutor)
  await deliver(await webhook(second, { reference: firstPayload.data.reference })).expect(409)
  assert.equal((await readWallet(tutor.id)).available, 2)
  const info = remote.get(second.payosOrderCode)
  info.status = 'PAID'
  info.amountPaid = second.amount
  const race = await Promise.all([tutor.get('tokens/orders/' + second._id), deliver(await webhook(second))])
  assert.ok(race.every(result => [200, 409].includes(result.status)))
  await tutor.get('tokens/orders/' + second._id).expect(200)
  assert.equal((await readWallet(tutor.id)).available, 4)
  assert.equal(await collection('tokenLedger').countDocuments({ reference: second._id }), 1)
})
