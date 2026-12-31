import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { collection } from '../src/services/domain.js'
import { DEFAULT_POLICY_REASONS } from '../src/services/reportPolicies.js'
import { hashPassword } from '../src/utils/password.js'

const origin = 'http://127.0.0.1:5173'
const connectionId = 'reports-chat-fixture'
let repl, app, parent, tutor, stranger, image

before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connectDatabase(repl.getUri('reports_chat_regression'))
  app = createApp({ config: { nodeEnv: 'test', appOrigin: origin, sessionSecret: randomUUID(),
    sessionTtlHours: 1, sessionCookieName: 'reports-chat.sid', loginRateLimitMax: 100 } })
  const password = randomUUID(), passwordHash = await hashPassword(password)
  async function actor(role) {
    const user = await User.create({ name: 'Test ' + role, role, emailNormalized: randomUUID() + '@example.test', passwordHash,
      profile: { location: 'Test', offers: [{ subject: 'Math', level: '9', fee: 150000, minutes: 90 }] } })
    const agent = request.agent(app)
    let token = (await agent.get('/api/auth/csrf')).body.csrfToken
    const post = (url, body) => agent.post('/api' + url).set('Origin', origin).set('x-csrf-token', token).send(body)
    await post('/auth/login', { email: user.emailNormalized, password }).expect(200)
    token = (await agent.get('/api/auth/csrf')).body.csrfToken
    return { user, post, get: url => agent.get('/api' + url).set('x-active-role', role),
      upload: (url, bytes, requestId = randomUUID()) => agent.post('/api' + url).set('Origin', origin).set('x-csrf-token', token)
        .set('x-active-role', role).set('x-request-id', requestId).type('application/octet-stream').send(bytes) }
  }
  parent = await actor('parent'); tutor = await actor('tutor'); stranger = await actor('parent')
  await collection('verification').insertOne({ _id: tutor.user.id, status: 'verified' })
  await collection('connections').insertOne({ _id: connectionId, parentId: parent.user.id, tutorId: tutor.user.id,
    status: 'confirmed', version: 1, messageCount: 0 })
  await collection('teachingRecords').insertOne({ _id: 'report-class', connectionId,
    parentId: parent.user.id, tutorId: tutor.user.id, status: 'active' })
  await collection('posts').insertMany([
    { _id: 'report-tutor-post', authorId: tutor.user.id, kind: 'tutor_promo', status: 'published' },
    { _id: 'report-parent-post', authorId: parent.user.id, kind: 'parent_need', status: 'published' },
  ])
  image = await sharp({ create: { width: 24, height: 16, channels: 3, background: 'blue' } }).png().toBuffer()
})

after(async () => { await disconnectDatabase(); await repl?.stop() })

test('reports: all entry points accept evidence with no published policy and replay without duplicates', async () => {
  // A draft alone must not prevent clients from submitting a report.
  await collection('reportPolicies').insertOne({ _id: 'draft-only', subjectRole: 'tutor', status: 'draft',
    version: 1, reasons: DEFAULT_POLICY_REASONS.tutor })
  for (const [actor, subjectRole, contexts] of [
    [parent, 'tutor', [['connection', connectionId], ['teaching', 'report-class'], ['post', 'report-tutor-post'], ['tutor_profile', tutor.user.id]]],
    [tutor, 'parent', [['connection', connectionId], ['teaching', 'report-class'], ['post', 'report-parent-post']]],
  ]) {
    const policy = (await actor.get('/reports/policy').expect(200)).body
    assert.equal(policy.policySource, 'default_template')
    assert.equal(policy.subjectRole, subjectRole)
    for (const [contextType, contextId] of contexts) {
      const evidence = (await actor.upload('/reports/evidence?filename=proof.png', image).expect(201)).body.id
      const body = { requestId: randomUUID(), contextType, contextId, occurredAt: new Date(Date.now() - 60000).toISOString(),
        items: [{ reasonCode: policy.reasons[0].code, description: 'Report with uploaded evidence', evidenceIds: [evidence] }] }
      const created = (await actor.post('/reports', body).expect(201)).body.report
      assert.equal(created.contextType, contextType)
      assert.equal(created.subjectRole, subjectRole)
      assert.equal((await actor.post('/reports', body).expect(200)).body.report.id, created.id)
      assert.equal((await collection('reportEvidence').findOne({ _id: evidence })).caseId, created.id)
      assert.equal(await collection('notifications').countDocuments({ type: 'caseReplyRequested', reference: created.id }), 1)
    }
  }
  assert.equal((await parent.get('/reports/mine').expect(200)).body.items.length, 4)
  assert.equal((await tutor.get('/reports/mine').expect(200)).body.items.length, 3)
})

test('chat files: images render inline, PDFs download, and only participants can retrieve bytes', async () => {
  const requestId = randomUUID()
  const imageId = (await parent.upload('/connections/' + connectionId + '/files', image, requestId).expect(200)).body.id
  assert.equal((await parent.upload('/connections/' + connectionId + '/files', image, requestId).expect(200)).body.id, imageId)
  const imageNotices = await collection('notifications').find({ _id: 'message:' + imageId }).toArray()
  assert.equal(imageNotices.length, 1)
  assert.deepEqual([imageNotices[0].type, imageNotices[0].recipientId, imageNotices[0].recipientRole], ['messageReceived', tutor.user.id, 'tutor'])
  for (const actor of [parent, tutor]) {
    const response = await actor.get('/connections/' + connectionId + '/files/' + imageId).expect(200)
    assert.equal(response.headers['content-disposition'], 'inline')
    assert.match(response.headers['content-type'], /^image\/png/)
    assert.equal(response.headers['cache-control'], 'private, no-store')
    assert.deepEqual(response.body, image)
  }
  await stranger.get('/connections/' + connectionId + '/files/' + imageId).expect(404)
  const pdf = await PDFDocument.create(); pdf.addPage()
  const pdfId = (await tutor.upload('/connections/' + connectionId + '/files', Buffer.from(await pdf.save())).expect(200)).body.id
  const pdfNotice = await collection('notifications').findOne({ _id: 'message:' + pdfId })
  assert.deepEqual([pdfNotice.type, pdfNotice.recipientId, pdfNotice.recipientRole], ['messageReceived', parent.user.id, 'parent'])
  const received = (await parent.get('/notifications').expect(200)).body.items.find(item => item._id === pdfNotice._id)
  assert.equal(received.reference, connectionId)
  assert.equal(Object.hasOwn(received, 'bytes'), false)
  assert.equal((await stranger.get('/notifications').expect(200)).body.items.some(item => [pdfNotice._id, imageNotices[0]._id].includes(item._id)), false)
  const document = await parent.get('/connections/' + connectionId + '/files/' + pdfId).expect(200)
  assert.equal(document.headers['content-disposition'], 'attachment')
  assert.match(document.headers['content-type'], /^application\/pdf/)
  await collection('connections').updateOne({ _id: connectionId }, { $set: { status: 'chat' } })
  await parent.get('/connections/' + connectionId + '/files/' + imageId).expect(403)
  await collection('connections').updateOne({ _id: connectionId }, { $set: { status: 'confirmed' } })
})

test('reports: reason picker and submission use the same policy at the incident date', async () => {
  const changedAt = new Date(Date.now() - 86400000)
  const occurredAt = new Date(Date.now() - 2 * 86400000).toISOString()
  const oldReason = { ...DEFAULT_POLICY_REASONS.tutor[0], code: 'T_OLD' }
  const newReason = { ...DEFAULT_POLICY_REASONS.tutor[0], code: 'T_NEW' }
  await collection('reportPolicies').insertMany([
    { _id: 'historical', subjectRole: 'tutor', status: 'retired', version: 1, effectiveFrom: new Date('2020-01-01'), retiredAt: changedAt, reasons: [oldReason] },
    { _id: 'current', subjectRole: 'tutor', status: 'published', version: 2, effectiveFrom: changedAt, retiredAt: null, reasons: [newReason] },
  ])
  const policy = (await parent.get('/reports/policy?occurredAt=' + encodeURIComponent(occurredAt)).expect(200)).body
  assert.equal(policy.policyId, 'historical')
  assert.equal(policy.reasons[0].code, 'T_OLD')
  const response = await parent.post('/reports', { requestId: randomUUID(), contextType: 'tutor_profile', contextId: tutor.user.id,
    occurredAt, items: [{ reasonCode: policy.reasons[0].code, description: 'Historical report', evidenceRef: 'Historical evidence' }] }).expect(201)
  assert.equal(response.body.report.primaryReasonCode, 'T_OLD')
  await parent.get('/reports/policy?occurredAt=invalid').expect(400)
})
