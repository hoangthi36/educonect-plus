import { mayRemind } from '../src/services/teaching.js'
import { createOrder, reconcileTransfer } from '../src/services/payments.js'
import { postTokens, refundApprovedCase, readWallet } from '../src/services/tokens.js'
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/utils/password.js'
import User from '../src/models/User.js'
import { transaction, collection } from '../src/services/domain.js'
import { applyTutorIncident } from '../src/services/verification.js'

let repl, app, hash
const origin = 'http://127.0.0.1:5173'
const password = randomUUID()
before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connectDatabase(repl.getUri('workflow'))
  hash = await hashPassword(password)
  app = createApp({ config: { sessionSecret: randomUUID(), sessionTtlHours: 1, appOrigin: origin,
    sessionCookieName: 'qa.sid', loginRateLimitMax: 100, registerRateLimitMax: 100 } })
})
after(async () => { await disconnectDatabase(); await repl?.stop() })

async function actor(role, adminPermissions = []) {
  const email = randomUUID() + '@example.test'
  const user = await User.create({ name: 'QA ' + role, role, emailNormalized: email, passwordHash: hash,
    adminPermissions, profile: { location: 'QA', offers: [{ subject: 'A', level: '1', fee: 350000, minutes: 90 }] } })
  const agent = request.agent(app)
  let token = (await agent.get('/api/auth/csrf')).body.csrfToken
  const post = (path, body) => agent.post('/api/' + path).set('Origin', origin).set('x-csrf-token', token)
    .type(Buffer.isBuffer(body) ? 'application/octet-stream' : 'json').send(body)
  await post('auth/login', { email, password }).expect(200)
  token = (await agent.get('/api/auth/csrf')).body.csrfToken
  return { id: user.id, post, get: path => agent.get('/api/' + path) }
}

test('UC8: private files, scope, stale decision, reversal and disabled sessions', async () => {
  const owner = await actor('tutor')
  const other = await actor('tutor')
  const reviewer = await actor('admin', ['verification'])
  await (await actor('admin')).get('verification/queue').expect(403)
  const file = (await owner.post('verification/files/identity', Buffer.from('%PDF-1.4 fixture')).expect(201)).body.id
  const portrait = (await owner.post('verification/files/portrait', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])).expect(201)).body.id
  const cv = (await owner.post('verification/files/cv', Buffer.from('%PDF-1.4 cv fixture')).expect(201)).body.id
  const files = [file, portrait, cv]
  await owner.post('verification', { files: [file], version: 0 }).expect(400)
  const body = { files, version: 0 }
  await other.post('verification', body).expect(400)
  await owner.post('verification', body).expect(201)
  await owner.get('verification/files/' + file).expect(200)
  await other.get('verification/files/' + file).expect(404)
  await reviewer.get('verification/files/' + file).expect(200)
  const decision = { version: 1, status: 'verified', documents: files.map(id => ({ id, status: 'verified' })) }
  const path = 'verification/' + owner.id + '/decision'
  await reviewer.post(path, { ...decision, status: 'supplement' }).expect(400)
  await reviewer.post(path, decision).expect(200)
  await reviewer.post(path, decision).expect(409)
  await reviewer.get('verification/files/' + file).expect(404)
  assert.equal(await collection('verificationHistory').countDocuments({ owner: owner.id }), 1)
  for (let i = 1; i <= 4; i++) await transaction(s => applyTutorIncident(owner.id, String(i), 1, true, s))
  await owner.get('verification').expect(403)
  await transaction(s => applyTutorIncident(owner.id, '4', 2, false, s))
  await transaction(s => applyTutorIncident(owner.id, '4', 1, true, s))
  await owner.get('verification').expect(200)
  await User.updateOne({ _id: owner.id }, { accountStatus: 'disabled' })
  await owner.get('verification').expect(403)
})

test('UC5: rollback, contention, duplicate consumption, refund and ownership', async () => {
  const t = await actor('tutor')
  const p = await actor('parent')
  const post = (type, reference) => transaction(session => postTokens({
    type, reference, tutorId: t.id, parentId: type === 'purchase' ? undefined : p.id,
  }, session))
  await assert.rejects(transaction(async session => {
    await postTokens({ type: 'purchase', reference: 'abort', tutorId: t.id }, session)
    throw new Error('rollback')
  }))
  assert.equal((await readWallet(t.id)).available, 0)
  await post('purchase', 'buy')
  await post('purchase', 'buy')
  await post('hold', 'first')
  const race = await Promise.allSettled([post('hold', 'left'), post('hold', 'right')])
  assert.equal(race.filter(x => x.status === 'fulfilled').length, 1)
  const winner = race.find(x => x.status === 'fulfilled').value.reference
  await post('release', winner)
  await post('release', winner)
  await assert.rejects(post('consume', winner))
  await post('consume', 'first')
  await post('consume', 'first')
  const refund = id => transaction(session => refundApprovedCase(id, session))
  await assert.rejects(refund('case'))
  await collection('teachingRecords').insertOne({ _id: 'class', connectionId: 'first', tutorId: t.id, parentId: p.id })
  for (const id of ['case','repeat']) {
    await collection('moderationCases').insertOne({ _id: id, teachingId: 'class', refundApproved: true,
      parentConfirmed: true, tutorConfirmed: true, evidenceVerified: true })
  }
  await refund('case')
  await refund('case')
  await assert.rejects(refund('repeat'))
  const { wallet, items } = (await t.get('tokens').expect(200)).body
  assert.deepEqual([wallet.available, wallet.held, wallet.used, wallet.refunded], [2,0,1,1])
  assert.equal(items.length, 6)
  await p.get('tokens').expect(403)
  assert.equal((await (await actor('tutor')).get('tokens?reference=first')).body.items.length, 0)
  await t.get('tokens/audit?code=case').expect(403)
  const admin = await actor('admin', ['tokens'])
  assert.equal((await admin.get('tokens/audit?code=case')).body.items.length, 1)
})

test('UC4: pending, wrong reference/amount, concurrent callbacks, no public credit', async () => {
  const t = await actor('tutor')
  const order = await createOrder(t.id, 'req')
  assert.equal((await createOrder(t.id, 'req'))._id, order._id)
  const event = { transferId: 'pay', code: order._id, amount: 300000, currency: 'VND', confirmed: true }
  assert.equal((await reconcileTransfer({ ...event, code: null, transferId: 'missing' })).status, 'review')
  assert.equal((await reconcileTransfer({ ...event, amount: 1, transferId: 'wrong' })).status, 'review')
  assert.equal((await reconcileTransfer({ ...event, confirmed: false })).status, 'reconciling')
  assert.equal((await readWallet(t.id)).available, 0)
  await Promise.all([reconcileTransfer(event), reconcileTransfer(event)])
  await reconcileTransfer({ ...event, transferId: 'different' })
  assert.equal((await readWallet(t.id)).available, 2)
  assert.equal(await collection('tokenLedger').countDocuments({ reference: order._id }), 1)
  assert.equal((await t.get('tokens/orders/' + order._id)).body.order.status, 'paid')
  await (await actor('tutor')).get('tokens/orders/' + order._id).expect(404)
  await t.post('tokens/orders', event).expect(503)
  assert.equal((await t.get('tokens/package')).body.enabled, false)
})

async function verifiedPair() {
  const t = await actor('tutor')
  const p = await actor('parent')
  await collection('verification').insertOne({ _id: t.id, status: 'verified', name: 'QA',
    profile: { location: 'QA', offers: [], phone: 'private' } })
  return { t, p }
}

async function openChat(t, p, initiatedBy = p) {
  const recipient = initiatedBy === p ? t : p
  const request = { targetId: recipient.id, requestId: randomUUID() }
  const record = (await initiatedBy.post('connections', request).expect(201)).body
  const path = 'connections/' + record._id
  await recipient.post(path + '/actions', { action: 'accept', version: 0 }).expect(200)
  return path
}

test('UC2: both directions, regex, ownership, versions, files, single consume and class', async () => {
  const { t, p } = await verifiedPair()
  const outsider = await actor('parent')
  await p.post('connections', { targetId: p.id, requestId: 'self' }).expect(400)
  const send = (from, to) => from.post('connections', { targetId: to.id, requestId: 'privateRequestKey' })
  const race = await Promise.all([send(p,t), send(t,p)])
  assert.deepEqual(race.map(r => r.status).sort(), [201,409])
  const record = race.find(r => r.status === 201).body
  const path = 'connections/' + record._id
  const [sender, receiver] = record.senderId === p.id ? [p,t] : [t,p]
  assert.equal(JSON.stringify(record).includes('privateRequestKey'), false)
  assert.equal((await send(sender, receiver)).body._id, record._id)
  const action = (a, action, version, data) => a.post(path + '/actions', { action, version, ...data })
  await action(sender, 'accept', 0).expect(403)
  await action(receiver, 'accept', 0).expect(409)
  assert.equal((await readWallet(t.id)).held, 0)
  await transaction(s => postTokens({ type: 'purchase', tutorId: t.id, reference: randomUUID() }, s))
  await action(receiver, 'accept', 0).expect(200)
  await action(receiver, 'accept', 0).expect(409)
  await outsider.get(path + '/messages').expect(404)
  for (const text of ['０１２ ３４５ ６７８９', 'a@example.test', 'https://example.test', 'Z a l o', 'facebook']) {
    await p.post(path + '/messages', { text, requestId: randomUUID() }).expect(400)
  }
  const plain = { text: 'Học Toán. Hẹn gặp thứ ba', requestId: randomUUID() }
  await t.post(path + '/messages', plain).expect(200)
  await t.post(path + '/messages', plain).expect(200)
  const delivered = (await p.get(path + '/messages')).body.items
  assert.equal(delivered.length, 1)
  assert.equal(JSON.stringify(delivered).includes(plain.requestId), false)
  await t.post(path + '/files', Buffer.from('%PDF-1.4 fixture')).expect(403)
  const terms = { content: 'Toán', schedule: 'Thứ ba', fee: 300000 }
  await action(t, 'propose', 1, { ...terms, schedule: 'zalo' }).expect(400)
  const old = (await action(t, 'propose', 1, terms).expect(200)).body.proposal.id
  await action(p, 'revise', 2, { proposalId: old }).expect(200)
  const proposalId = (await action(p, 'propose', 3, terms).expect(200)).body.proposal.id
  await action(t, 'confirm', 4, { proposalId: old }).expect(409)
  await action(p, 'confirm', 4, { proposalId }).expect(403)
  await action(t, 'confirm', 4, { proposalId }).expect(200)
  await action(t, 'confirm', 4, { proposalId }).expect(409)
  await t.post(path + '/messages', { text: 'a@example.test', requestId: randomUUID() }).expect(200)
  const file = await p.post(path + '/files', Buffer.from('%PDF-1.4 fixture')).set('x-request-id', randomUUID()).expect(200)
  await t.get(path + '/files/' + file.body.id).expect(200)
  await outsider.get(path + '/files/' + file.body.id).expect(404)
  assert.equal((await readWallet(t.id)).used, 1)
  assert.equal(await collection('teachingRecords').countDocuments({ connectionId: record._id }), 1)
  const next = await openChat(t, outsider, t)
  const offer = (await t.post(next + '/actions', { action: 'propose', version: 1, ...terms })).body.proposal
  const finish = await Promise.all([t.post(next + '/actions', { action: 'close', version: 2 }),
    outsider.post(next + '/actions', { action: 'confirm', version: 2, proposalId: offer.id })])
  assert.deepEqual(finish.map(r => r.status).sort(), [200,409])
  assert.equal((await readWallet(t.id)).held, 0)
})

test('UC6: owner only, no lesson, late final, single end and no automatic refund', async () => {
  const { t, p } = await verifiedPair()
  const other = await actor('parent')
  const review = { formVersion: 'criteria-v2', noLesson: true, explanation: 'Chưa học',
    answers: { clarity: null, preparation: null, commitment: null, support: null, progress: null } }
  const create = async () => {
    const id = randomUUID()
    await collection('teachingRecords').insertOne({ _id: id, connectionId: id, parentId: p.id,
      tutorId: t.id, status: 'active', confirmedAt: new Date(), nextReminderAt: new Date() })
    return 'teaching/' + id
  }
  const a = await create()
  const id = a.slice('teaching/'.length)
  assert.equal(await mayRemind(id), true)
  await other.post(a + '/end', { review }).expect(404)
  await t.post(a + '/end', {}).expect(400)
  await p.post(a + '/end', { review: { ...review, answers: {} } }).expect(400)
  await p.post(a + '/end', { review }).expect(200)
  await p.post(a + '/end', { review }).expect(200)
  assert.equal(await mayRemind(id), false)
  assert.equal(await collection('finalReviewInputs').countDocuments({ _id: id }), 1)
  const b = await create()
  await t.post(b + '/end', { reason: 'Riêng tư' }).expect(200)
  await other.post(b + '/final', review).expect(404)
  await p.post(b + '/final', review).expect(204)
  await p.post(b + '/final', review).expect(409)
  assert.equal((await p.get('teaching')).body.items.some(item => 'privateReason' in item), false)
  const c = await create()
  const results = await Promise.all([t.post(c + '/end', { reason: 'Thay đổi lịch' }), p.post(c + '/end', { review })])
  assert.equal(results[0].status, 200)
  assert.deepEqual(results[0].body, results[1].body)
  assert.equal(await collection('notifications').countDocuments({ type: 'teachingEnded', reference: c.slice(9) }), 1)
  assert.equal((await readWallet(t.id)).refunded, 0)
})

test('UC8: account decisions require permission, audit and revoke sessions even after reopening', async () => {
  const admin = await actor('admin', ['accounts'])
  const client = await actor('parent')
  const path = 'admin/accounts/' + client.id + '/status'
  const input = { version: 0, status: 'disabled', reason: 'QA' }
  await (await actor('admin')).post(path, input).expect(403)
  await admin.post('admin/accounts/' + admin.id + '/status', input).expect(403)
  await admin.post(path, { ...input, reason: '' }).expect(400)
  await admin.post(path, input).expect(200)
  await admin.post(path, input).expect(409)
  await client.get('auth/me').expect(401)
  await admin.post(path, { ...input, version: 1, status: 'active' }).expect(200)
  await client.get('auth/me').expect(401)
  const response = await admin.get('admin/accounts?q=' + client.id).expect(200)
  assert.equal(response.body.items[0].history.length, 2)
})
