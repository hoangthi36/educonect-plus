import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { QRPay } from 'vietnam-qr-pay'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { readConfig } from '../src/config/env.js'
import { createApp } from '../src/app.js'
import User from '../src/models/User.js'
import { hashPassword } from '../src/utils/password.js'
import { collection, committed } from '../src/services/domain.js'
import { readWallet } from '../src/services/tokens.js'
import { createOrder, sandboxReceiver, transferPayload } from '../src/services/payments.js'

const origin = 'http://127.0.0.1:5173'
const password = randomUUID()
let repl, app, config, hash
before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connectDatabase(repl.getUri('sandbox_tests'))
  hash = await hashPassword(password)
  config = { nodeEnv: 'test', production: false, paymentSandbox: true, appOrigin: origin,
    sessionSecret: randomUUID(), sessionTtlHours: 1, sessionCookieName: 'qa.sid', loginRateLimitMax: 100 }
  app = createApp({ config })
})
after(async () => { await disconnectDatabase(); await repl?.stop() })

async function actor(role, { application = app, verified = true, permissions = [] } = {}) {
  const email = randomUUID() + '@example.test'
  const user = await User.create({ emailVerifiedAt: new Date(), role, name: 'Sandbox QA', emailNormalized: email, passwordHash: hash,
    adminPermissions: permissions, profile: { location: 'QA', offers: [{ subject: 'Toán', level: '9', fee: 200000, minutes: 90 }] } })
  if (role === 'tutor' && verified) await collection('verification').insertOne({ _id: user.id, status: 'verified' })
  const agent = request.agent(application)
  let csrf = (await agent.get('/api/auth/csrf')).body.csrfToken
  const post = (path, body = {}) => agent.post('/api/' + path).set('Origin', origin).set('x-csrf-token', csrf).send(body)
  await post('auth/login', { email, password }).expect(200)
  csrf = (await agent.get('/api/auth/csrf')).body.csrfToken
  return { id: user.id, agent, post, get: path => agent.get('/api/' + path) }
}

test('sandbox requires explicit non-production configuration', async () => {
  const env = { MONGODB_URI: 'mongodb://fixture.invalid/test', SESSION_SECRET: randomUUID(), APP_ORIGIN: origin }
  assert.equal(readConfig(env).paymentSandbox, false)
  assert.equal(readConfig({ ...env, PAYMENT_SANDBOX: 'true' }).paymentSandbox, true)
  assert.throws(() => readConfig({ ...env, NODE_ENV: 'production', PAYMENT_SANDBOX: 'true' }), /PAYMENT_SANDBOX/)
  for (const override of [{ paymentSandbox: false }, { nodeEnv: 'production' }]) {
    const disabled = createApp({ config: { ...config, ...override } })
    const tutor = await actor('tutor', { application: disabled })
    assert.equal((await tutor.get('tokens/package')).body.sandbox, false)
    await tutor.post('tokens/orders/ECUNKNOWN/sandbox-confirm').expect(404)
  }
})

test('VietQR sandbox credits once under retry and contention, notifies permitted admins and opens chat through UC2', async () => {
  const tutor = await actor('tutor')
  const parent = await actor('parent')
  const admin = await actor('admin', { permissions: ['tokens'] })
  const limitedAdmin = await actor('admin', { permissions: ['support'] })
  const pending = (await parent.post('connections', { targetId: tutor.id, requestId: randomUUID() }).expect(201)).body
  const chat = 'connections/' + pending._id
  await tutor.post(chat + '/actions', { action: 'accept', version: 0 }).expect(409)
  const data = (await tutor.get('tokens/package').expect(200)).body
  assert.equal(data.enabled && data.eligible && data.sandbox, true)
  const requestId = randomUUID()
  const code = (await tutor.post('tokens/orders', { requestId }).expect(201)).body.code
  assert.equal((await tutor.post('tokens/orders', { requestId }).expect(201)).body.code, code)
  const order = (await tutor.get('tokens/orders/' + code).expect(200)).body.order
  assert.ok(order.qr.startsWith('data:image/png;base64,'))
  assert.equal(order.canConfirmSandbox, true)
  const qr = new QRPay(transferPayload({ ...order, receiver: sandboxReceiver }))
  assert.equal(qr.isValid, true)
  assert.equal(qr.amount, '300000')
  assert.equal(qr.additionalData.purpose, code)
  const path = 'tokens/orders/' + code + '/sandbox-confirm'
  const changes = []
  const listener = change => changes.push(change)
  committed.on('change', listener)
  try {
    const race = await Promise.all([tutor.post(path), tutor.post(path)])
    assert.ok(race.every(result => [200, 409].includes(result.status)))
    assert.ok(race.some(result => result.status === 200))
    await tutor.post(path).expect(200)
  } finally { committed.off('change', listener) }
  assert.equal((await readWallet(tutor.id)).available, 2)
  assert.equal(await collection('tokenLedger').countDocuments({ reference: code, type: 'purchase' }), 1)
  assert.equal(await collection('paymentTransfers').countDocuments({ code }), 1)
  assert.equal(await collection('adminAudit').countDocuments({ targetId: code, action: 'sandbox_confirm_payment' }), 1)
  assert.equal(changes.filter(change => change.event === 'token:changed' && change.data.tutorId === tutor.id).length, 1)
  assert.equal(changes.filter(change => change.event === 'payment:changed' && change.data.tutorId === tutor.id).length, 1)
  assert.ok(changes.some(change => change.event === 'notification:changed' && change.data.recipientId === admin.id))
  assert.equal((await admin.get('notifications')).body.items.filter(item => item.reference === code).length, 1)
  assert.equal((await admin.get('admin/tokens/payments?q=' + code).expect(200)).body.items[0].sandbox, true)
  assert.equal((await limitedAdmin.get('notifications')).body.items.length, 0)
  await User.updateOne({ _id: admin.id }, { $set: { adminPermissions: [] } })
  assert.equal((await admin.get('notifications')).body.items.length, 0)
  await tutor.post(chat + '/actions', { action: 'accept', version: 0 }).expect(200)
  const wallet = await readWallet(tutor.id)
  assert.deepEqual([wallet.available, wallet.held, wallet.used], [1, 1, 0])
  await tutor.post(chat + '/messages', { text: 'Chào bạn, mình trao đổi lịch học nhé.', requestId: randomUUID() }).expect(200)
  assert.equal((await parent.get(chat + '/messages')).body.items.length, 1)
})

test('sandbox enforces owner, role, verification, CSRF and server-owned amounts; manual orders keep reconciliation', async () => {
  const tutor = await actor('tutor')
  const outsider = await actor('tutor')
  const parent = await actor('parent')
  const unverified = await actor('tutor', { verified: false })
  await unverified.post('tokens/orders', { requestId: randomUUID() }).expect(403)
  const code = (await tutor.post('tokens/orders', { requestId: randomUUID() })).body.code
  const path = 'tokens/orders/' + code + '/sandbox-confirm'
  await outsider.post(path).expect(404)
  await parent.post(path).expect(403)
  await request(app).post('/api/' + path).send({}).expect(401)
  await tutor.agent.post('/api/' + path).set('Origin', origin).send({}).expect(403)
  await tutor.post(path, { amount: 1, quantity: 200 }).expect(400)
  await tutor.post('tokens/orders/' + code + '/report').expect(409)
  await User.updateOne({ _id: tutor.id }, { $set: { tutorIncidents: ['1', '2', '3', '4'] } })
  await tutor.get('notifications').expect(200)
  await tutor.post('notifications/read', { ids: ['unknown'] }).expect(200)
  await tutor.post(path).expect(403)
  await User.updateOne({ _id: tutor.id }, { $set: { tutorIncidents: [] } })
  assert.equal((await readWallet(tutor.id)).available, 0)
  await collection('verification').updateOne({ _id: tutor.id }, { $set: { status: 'rejected' } })
  await tutor.post(path).expect(403)
  await collection('verification').updateOne({ _id: tutor.id }, { $set: { status: 'verified' } })
  const manual = await createOrder(tutor.id, randomUUID(), sandboxReceiver)
  await tutor.post('tokens/orders/' + manual._id + '/sandbox-confirm').expect(409)
  await tutor.post('tokens/orders/' + manual._id + '/report').expect(200)
  assert.equal((await readWallet(tutor.id)).available, 0)
  const admin = await actor('admin', { permissions: ['tokens'] })
  // Use the existing service used by the Admin route, preserving manual reconciliation.
  const { confirmManualPayment } = await import('../src/services/payments.js')
  await assert.rejects(confirmManualPayment(code, { transferId: randomUUID(), verified: true, reference: code, amount: 300000 }, admin.id))
  await confirmManualPayment(manual._id, { transferId: randomUUID(), verified: true, reference: manual._id, amount: 300000 }, admin.id)
  assert.equal((await readWallet(tutor.id)).available, 2)
})

test('failure after ledger posting rolls back payment, wallet, notifications and emitted events', async () => {
  const tutor = await actor('tutor')
  const code = (await tutor.post('tokens/orders', { requestId: randomUUID() })).body.code
  await collection('notifications').insertOne({ _id: 'payment:' + code + ':tutor' })
  const changes = []
  const listener = change => changes.push(change)
  committed.on('change', listener)
  try { await tutor.post('tokens/orders/' + code + '/sandbox-confirm').expect(409) }
  finally { committed.off('change', listener) }
  assert.equal((await readWallet(tutor.id)).available, 0)
  assert.equal((await tutor.get('tokens/orders/' + code)).body.order.status, 'pending')
  assert.equal(await collection('tokenLedger').countDocuments({ reference: code }), 0)
  assert.equal(await collection('paymentTransfers').countDocuments({ code }), 0)
  assert.equal(await collection('adminAudit').countDocuments({ targetId: code }), 0)
  assert.equal(changes.length, 0)
  await collection('notifications').deleteOne({ _id: 'payment:' + code + ':tutor' })
  await tutor.post('tokens/orders/' + code + '/sandbox-confirm').expect(200)
})

test('notification pages are newest-first and stable for ties, unread state respects owner and active role', async () => {
  const owner = await actor('parent')
  const other = await actor('parent')
  const createdAt = new Date('2026-12-26T00:00:00Z')
  await collection('notifications').insertMany(['a', 'b', 'c'].map(id => ({ _id: 'page:' + owner.id + ':' + id,
    recipientId: owner.id, recipientRole: 'parent', type: 'request', reference: id, createdAt })))
  await collection('notifications').insertOne({ _id: 'different-role:' + owner.id, recipientId: owner.id,
    recipientRole: 'tutor', type: 'request', reference: 'hidden', createdAt: new Date() })
  const page = (await owner.get('notifications?limit=2').expect(200)).body
  assert.deepEqual(page.items.map(item => item.reference), ['c', 'b'])
  assert.equal(page.unreadCount, 3)
  const next = (await owner.get('notifications?limit=2&cursor=' + page.nextCursor)).body
  assert.deepEqual(next.items.map(item => item.reference), ['a'])
  assert.equal(next.nextCursor, null)
  assert.equal((await other.post('notifications/read', { ids: [page.items[0]._id] })).body.updated, 0)
  assert.equal((await owner.post('notifications/read', { ids: [page.items[0]._id] })).body.updated, 1)
  assert.equal((await owner.post('notifications/read', { ids: [page.items[0]._id] })).body.updated, 0)
  assert.equal((await owner.get('notifications')).body.unreadCount, 2)
  await owner.get('notifications?cursor=invalid').expect(400)
  await owner.get('notifications?limit=1000').expect(400)
  await owner.post('notifications/read', { ids: [] }).expect(400)
  await User.updateOne({ _id: owner.id }, { accountStatus: 'disabled' })
  await owner.get('notifications').expect(403)
})
