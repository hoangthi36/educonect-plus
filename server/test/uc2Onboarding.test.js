import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import request from 'supertest'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { createApp } from '../src/app.js'
import { collection } from '../src/services/domain.js'
import { ensureConnectionPairIndex, listDuplicateConnectionPairs } from '../src/services/connectionPairs.js'
import { hashPassword } from '../src/utils/password.js'
import User from '../src/models/User.js'

const origin = 'http://127.0.0.1:5173', password = randomUUID()
let repl, app, passwordHash, image, pdf
before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connectDatabase(repl.getUri('uc2_onboarding'))
  passwordHash = await hashPassword(password)
  image = await sharp({ create: { width: 30, height: 40, channels: 3, background: 'white' } }).png().toBuffer()
  const document = await PDFDocument.create(); document.addPage(); pdf = Buffer.from(await document.save())
  app = createApp({ config: { nodeEnv: 'test', production: false, paymentSandbox: true, appOrigin: origin,
    sessionSecret: randomUUID(), sessionTtlHours: 1, sessionCookieName: 'qa.sid', loginRateLimitMax: 100 } })
})
after(async () => { await disconnectDatabase(); await repl?.stop() })

async function actor(role, profile = {}) {
  const user = await User.create({ emailVerifiedAt: new Date(), role, name: 'UC2 ' + role, emailNormalized: randomUUID() + '@example.test', passwordHash,
    adminPermissions: role === 'admin' ? ['verification'] : [], profile })
  const agent = request.agent(app)
  let csrf = (await agent.get('/api/auth/csrf')).body.csrfToken
  const post = (path, body = {}) => agent.post('/api/' + path).set('Origin', origin).set('x-csrf-token', csrf)
    .type(Buffer.isBuffer(body) ? 'application/octet-stream' : 'json').send(body)
  await post('auth/login', { email: user.emailNormalized, password }).expect(200)
  csrf = (await agent.get('/api/auth/csrf')).body.csrfToken
  const remove = path => agent.delete('/api/' + path).set('Origin', origin).set('x-csrf-token', csrf).send({})
  return { id: user.id, user, post, remove, get: path => agent.get('/api/' + path) }
}
async function approve(tutor, admin) {
  const files = []
  for (const kind of ['portrait', 'identity', 'identityBack', 'cv'])
    files.push((await tutor.post('verification/files/' + kind, kind === 'cv' ? pdf : image).expect(201)).body.id)
  await tutor.post('verification', { files, version: 0 }).expect(201)
  await admin.post('verification/' + tutor.id + '/claim', { version: 1 }).expect(200)
  const decision = { version: 1, status: 'verified', portraitChecked: true, documents: files.map(id => ({ id, status: 'verified' })) }
  await admin.post('verification/' + tutor.id + '/decision', decision).expect(200)
  return { files, decision }
}

test('approved tutor can immediately buy without profile save; missing requirements come from the server', async () => {
  const tutor = await actor('tutor'), admin = await actor('admin')
  const denied = (await tutor.get('tokens/package').expect(200)).body
  assert.equal(denied.eligible, false)
  assert.deepEqual(denied.missing.map(item => item.code), ['verification'])
  const error = (await tutor.post('tokens/orders', { requestId: randomUUID() }).expect(403)).body.error
  assert.deepEqual(error.missing.map(item => item.code), ['verification'])
  await approve(tutor, admin)
  const access = (await tutor.get('tokens/package').expect(200)).body
  assert.equal(access.eligible, true)
  assert.deepEqual(access.missing, [])
  const profile = (await tutor.get('me/profile')).body.user.profile
  assert.equal(profile.location, '')
  assert.deepEqual(profile.offers, [])
  const code = (await tutor.post('tokens/orders', { requestId: randomUUID() }).expect(201)).body.code
  const paid = await Promise.all([tutor.post('tokens/orders/' + code + '/sandbox-confirm'), tutor.post('tokens/orders/' + code + '/sandbox-confirm')])
  assert.ok(paid.some(item => item.status === 200))
  await tutor.post('tokens/orders/' + code + '/sandbox-confirm').expect(200)
  assert.equal((await tutor.get('tokens')).body.wallet.available, 2)
  assert.equal(await collection('tokenLedger').countDocuments({ tutorId: tutor.id, type: 'purchase' }), 1)
})

test('approved required documents are immutable (409), second approval is rejected, optional submission stays open', async () => {
  const tutor = await actor('tutor'), admin = await actor('admin')
  const { files, decision } = await approve(tutor, admin)
  for (const kind of ['portrait', 'identity', 'identityBack', 'cv'])
    await tutor.post('verification/files/' + kind, kind === 'cv' ? pdf : image).expect(409)
  await tutor.remove('verification/files/portrait').expect(409)
  await tutor.post('verification', { files, version: 1 }).expect(409)
  await tutor.post('verification', { files: [], version: 1 }).expect(409)
  await admin.post('verification/' + tutor.id + '/claim', { version: 1 }).expect(409)
  await admin.post('verification/' + tutor.id + '/decision', decision).expect(409)
  assert.equal(await collection('verificationHistory').countDocuments({ owner: tutor.id, status: 'verified' }), 1)
  const extra = (await tutor.post('verification/files/degree', pdf).expect(201)).body.id
  await tutor.post('verification', { group: 'degree', files: [extra], version: 0 }).expect(201)
  assert.equal((await tutor.get('verification')).body.current.status, 'verified')
  assert.equal((await tutor.get('tokens/package')).body.eligible, true)
})

test('per-document failure requires a reason and a rejected set can be resubmitted', async () => {
  const tutor = await actor('tutor'), admin = await actor('admin'), files = []
  for (const kind of ['portrait', 'identity', 'identityBack', 'cv'])
    files.push((await tutor.post('verification/files/' + kind, kind === 'cv' ? pdf : image)).body.id)
  await tutor.post('verification', { files, version: 0 }).expect(201)
  await admin.post('verification/' + tutor.id + '/claim', { version: 1 }).expect(200)
  const input = { version: 1, status: 'supplement', reason: 'Ảnh chưa rõ', documents: files.map((id, index) => ({ id, status: index ? 'verified' : 'rejected' })) }
  await admin.post('verification/' + tutor.id + '/decision', input).expect(400)
  input.documents[0].reason = 'Ảnh chân dung bị mờ'
  await admin.post('verification/' + tutor.id + '/decision', input).expect(200)
  const replaced = (await tutor.post('verification/files/portrait', image).expect(201)).body.id
  await tutor.post('verification', { files: [replaced, ...files.slice(1)], version: 1 }).expect(201)
})

test('draft filenames survive reload; deleting a draft preserves submitted files and other slots', async () => {
  const tutor = await actor('tutor')
  const portrait = (await tutor.post('verification/files/portrait?filename=' + encodeURIComponent('Ảnh chân dung.png'), image).expect(201)).body.id
  const identity = (await tutor.post('verification/files/identity?filename=cccd.png', image).expect(201)).body.id
  const data = (await tutor.get('verification')).body
  assert.equal(data.draftDetails.portrait.name, 'Ảnh chân dung.png')
  assert.equal(data.draftDetails.portrait.mime, 'image/png')
  await tutor.remove('verification/files/portrait').expect(200)
  const after = (await tutor.get('verification')).body
  assert.equal(after.draft.portrait, undefined)
  assert.equal(after.draft.identity, identity)
  assert.ok(await collection('verificationFiles').findOne({ _id: portrait }))
  await tutor.get('verification/files/' + portrait).expect(404)
})

test('both directions and new request IDs reuse one active connection; hold/consume once, reopen only after class ends', async () => {
  const tutor = await actor('tutor', { location: 'Quận 3', offers: [{ subject: 'Toán', level: '10', fee: 300000, minutes: 90 }] })
  const parent = await actor('parent'), admin = await actor('admin')
  await approve(tutor, admin)
  const code = (await tutor.post('tokens/orders', { requestId: randomUUID() })).body.code
  await tutor.post('tokens/orders/' + code + '/sandbox-confirm').expect(200)
  const send = (from, to) => from.post('connections', { targetId: to.id, requestId: randomUUID() })
  const race = await Promise.all(Array.from({ length: 8 }, (_, index) => index % 2 ? send(tutor, parent) : send(parent, tutor)))
  assert.ok(race.every(item => item.status === 201))
  assert.equal(new Set(race.map(item => item.body._id)).size, 1)
  const record = race[0].body, id = record._id, receiver = record.senderId === parent.id ? tutor : parent
  const action = (from, action, version, fields = {}) => from.post('connections/' + id + '/actions', { action, version, ...fields })
  await assert.rejects(collection('connections').insertOne({ _id: randomUUID(), parentId: parent.id, tutorId: tutor.id, status: 'pending' }), { code: 11000 })
  await action(receiver, 'accept', 0).expect(200)
  await action(receiver, 'accept', 0).expect(409)
  assert.equal((await send(parent, tutor)).body._id, id)
  const proposal = (await action(tutor, 'propose', 1, { content: 'Toán lớp 10', schedule: 'Thứ hai 18:30', fee: 300000 })).body.proposal
  await action(parent, 'confirm', 2, { proposalId: proposal.id }).expect(200)
  await action(parent, 'confirm', 2, { proposalId: proposal.id }).expect(409)
  assert.equal((await send(tutor, parent)).body._id, id)
  const wallet = (await tutor.get('tokens')).body.wallet
  assert.deepEqual([wallet.available, wallet.held, wallet.used], [1, 0, 1])
  assert.equal(await collection('tokenLedger').countDocuments({ tutorId: tutor.id, type: 'hold' }), 1)
  assert.equal(await collection('tokenLedger').countDocuments({ tutorId: tutor.id, type: 'consume' }), 1)
  await tutor.post('teaching/' + id + '/end', { reason: 'Đã hoàn thành' }).expect(200)
  const next = (await send(parent, tutor).expect(201)).body
  assert.notEqual(next._id, id)
  assert.equal((await tutor.get('tokens')).body.wallet.available, 1)
})

test('legacy duplicate audit only lists rows; does not delete data, refund or attempt a conflicting index', async () => {
  const db = mongoose.connection.getClient().db('uc2_legacy_duplicate_audit')
  await db.collection('connections').insertMany(['old-a', 'old-b'].map(_id => ({ _id, parentId: 'p', tutorId: 't', status: 'chat' })))
  await db.collection('tokenLedger').insertOne({ _id: 'old-hold', type: 'hold', delta: { held: 1 } })
  const before = await db.collection('connections').find({}).toArray()
  const result = await ensureConnectionPairIndex(db)
  assert.equal(result.indexed, false)
  assert.equal(result.duplicates[0].count, 2)
  assert.deepEqual(new Set(result.duplicates[0].connectionIds), new Set(['old-a', 'old-b']))
  assert.equal((await listDuplicateConnectionPairs(db)).length, 1)
  assert.deepEqual(await db.collection('connections').find({}).toArray(), before)
  assert.equal(await db.collection('tokenLedger').countDocuments(), 1)
  assert.equal((await db.collection('connections').listIndexes().toArray()).length, 1)
})
