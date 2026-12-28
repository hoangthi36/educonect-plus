import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { io as socketClient } from 'socket.io-client'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { attachRealtime } from '../src/realtime.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { collection, committed, notifyCaseAdmins, transaction } from '../src/services/domain.js'
import { DEFAULT_POLICY_REASONS } from '../src/services/reportPolicies.js'
import { hashPassword } from '../src/utils/password.js'

const origin = 'http://127.0.0.1:5173'
const password = 'Uc10TestPassword!123'
let repl, app, server, realtime, admin, otherAdmin, disabled, parent, tutor, guardian, operator, reviewer
const sockets = []

async function login(user) {
  const agent = request.agent(app)
  let csrf = (await agent.get('/api/auth/csrf')).body.csrfToken
  const response = await agent.post('/api/auth/login').set('Origin', origin).set('x-csrf-token', csrf)
    .send({ email: user.emailNormalized, password }).expect(200)
  csrf = (await agent.get('/api/auth/csrf')).body.csrfToken
  return { agent, cookie: response.headers['set-cookie'].map(c => c.split(';')[0]).join('; '),
    post: (path, body) => agent.post('/api' + path).set('Origin', origin).set('x-csrf-token', csrf).send(body) }
}

before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const mongoUri = repl.getUri('uc10_regression')
  await connectDatabase(mongoUri)
  const config = { nodeEnv: 'test', production: false, mongoUri, appOrigin: origin,
    sessionSecret: 'uc10-test-secret-longer-than-thirty-two-characters', sessionTtlHours: 8,
    loginRateLimitMax: 100, registerRateLimitMax: 100, sessionCookieName: 'educonect.sid' }
  app = createApp({ config, serveClient: false })
  const passwordHash = await hashPassword(password)
  const make = (name, role, extra = {}) => User.create({ emailVerifiedAt: new Date(), name, role, emailNormalized: name + '@example.test', passwordHash, ...extra })
  admin = await make('admin', 'admin', { adminPermissions: ['cases', 'policies'] })
  otherAdmin = await make('reviewer', 'admin', { adminPermissions: ['cases'] })
  disabled = await make('disabled', 'admin', { accountStatus: 'disabled' })
  parent = await make('parent', 'parent')
  tutor = await make('Nguyễn An', 'tutor')
  guardian = await login(parent); operator = await login(admin); reviewer = await login(otherAdmin)
  server = createServer(app)
  realtime = await attachRealtime(server, app, config)
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  await collection('connections').insertOne({ _id: 'uc10-chat', parentId: parent.id, tutorId: tutor.id, status: 'chat', version: 1 })
})

after(async () => {
  for (const socket of sockets) socket.disconnect()
  await new Promise(resolve => realtime?.close(resolve))
  if (server?.listening) await new Promise(resolve => server.close(resolve))
  await disconnectDatabase(); await repl?.stop()
})

test('UC10: one persisted notification per active admin, Socket.IO after commit, replay and offline recovery', async () => {
  const socket = socketClient('http://127.0.0.1:' + server.address().port, { transports: ['websocket'],
    extraHeaders: { Origin: origin, Cookie: operator.cookie }, auth: { expectedRole: 'admin', expectedId: admin.id } })
  sockets.push(socket)
  await Promise.race([once(socket, 'connect'), once(socket, 'connect_error').then(([e]) => { throw e })])
  const event = once(socket, 'notification:changed')
  const payload = { requestId: 'uc10-report-notify-001', contextType: 'connection', contextId: 'uc10-chat',
    occurredAt: new Date().toISOString(), items: [{ reasonCode: 'T02', description: 'Bỏ lịch đã chốt trong cuộc trao đổi', evidenceRef: 'Tham chiếu lịch đã chốt trong cuộc trao đổi' }] }
  const created = await guardian.post('/reports', payload).expect(201)
  await event
  const id = created.body.report.id
  assert.ok(id)
  await guardian.post('/reports', payload).expect(200)
  const rows = await collection('notifications').find({ type: 'caseOpened', reference: id }).toArray()
  assert.deepEqual(rows.map(r => r.recipientId).sort(), [admin.id, otherAdmin.id].sort())
  assert.ok(rows.every(r => r.recipientRole === 'admin'))
  assert.equal(await collection('notifications').countDocuments({ recipientId: disabled.id }), 0)
  const offline = await reviewer.agent.get('/api/notifications').expect(200)
  assert.equal(offline.body.items.filter(r => r.reference === id).length, 1)
  assert.equal((await operator.agent.get('/api/admin/cases/' + id).expect(200)).body.case._id, id)
  let pushes = 0
  const listener = () => pushes++
  committed.on('change', listener)
  try {
    await assert.rejects(transaction(async session => { await notifyCaseAdmins('aborted-case', session); throw new Error('rollback') }))
    assert.equal(await collection('notifications').countDocuments({ reference: 'aborted-case' }), 0)
    assert.equal(pushes, 0)
  } finally { committed.off('change', listener) }
})

test('UC10: unpublished policy blocks issuance and unassigned reviewers cannot conclude', async () => {
  const doc = (await operator.post('/admin/cases', { subjectRole: 'tutor', subjectAccountId: tutor.id,
    items: [{ reasonCode: 'T02', description: 'Bỏ hẹn trái thỏa thuận' }] }).expect(201)).body.case
  const body = { version: 1, reason: 'Đã đối chiếu', publicConclusion: 'Kết luận kiểm thử',
    itemVerdicts: doc.items.map(i => ({ itemId: i.itemId, verdict: 'confirmed' })) }
  await operator.post(`/admin/cases/${doc._id}/decide`, body).expect(403)
  await operator.post(`/admin/cases/${doc._id}/assign`, { version: 1 }).expect(200)
  await reviewer.post(`/admin/cases/${doc._id}/preview`, body).expect(403)
  await operator.post(`/admin/cases/${doc._id}/decide`, { ...body, version: 2 }).expect(409)
  assert.equal(await collection('caseDecisions').countDocuments({ caseId: doc._id }), 0)
  assert.deepEqual((await User.findById(tutor.id)).tutorIncidents, [])
})

test('UC10 legacy API: persisted admin notices on replay, detail link and unpublished guard', async () => {
  const evidenceId = 'uc10-legacy-evidence'
  await collection('evidence').insertOne({ _id: evidenceId, connectionId: 'uc10-chat', owner: parent.id,
    role: 'parent', mime: 'image/png', bytes: Buffer.from('test-evidence') })
  const body = { items: [{ reasonCode: 'T02', description: 'Bỏ lịch đã chốt',
    occurredAt: new Date().toISOString(), evidenceId }] }
  await guardian.post('/reports/uc10-chat', body).expect(200)
  await guardian.post('/reports/uc10-chat', body).expect(200)
  assert.equal(await collection('notifications').countDocuments({ reference: evidenceId, recipientRole: 'admin' }), 2)
  assert.equal((await operator.agent.get('/api/admin/cases/' + evidenceId).expect(200)).body.legacy, true)
  await operator.post(`/admin/cases/${evidenceId}/manage`, { action: 'claim', version: 1, reason: 'Nhận xử lý' }).expect(200)
  await operator.post(`/admin/cases/${evidenceId}/manage`, { action: 'uphold', version: 2, reason: 'Đối chiếu bằng chứng' }).expect(409)
  await collection('moderationCases').updateOne({ _id: evidenceId }, { $set: { 'items.0.policyId': 'unpublished-or-missing-policy' } })
  await operator.post(`/admin/cases/${evidenceId}/manage`, { action: 'uphold', version: 2, reason: 'Không được tin mã chính sách giả' }).expect(409)
  assert.equal((await collection('moderationCases').findOne({ _id: evidenceId })).status, 'processing')
})

test('UC10: preview uses current confirmed choices, same impact as decision, expiry and mixed verdicts', async () => {
  await collection('reportPolicies').insertOne({ _id: 'uc10-published', subjectRole: 'tutor', version: 1,
    status: 'published', effectiveFrom: new Date('2020-01-01'), publishedAt: new Date('2020-01-01'), reasons: DEFAULT_POLICY_REASONS.tutor })
  const doc = (await operator.post('/admin/cases', { subjectRole: 'tutor', subjectAccountId: tutor.id,
    items: [{ reasonCode: 'T02', description: 'Bỏ hẹn trái thỏa thuận' }, { reasonCode: 'T07', description: 'Cáo buộc gian lận cần xem xét' }] }).expect(201)).body.case
  await operator.post(`/admin/cases/${doc._id}/assign`, { version: 1 }).expect(200)
  const itemVerdicts = doc.items.map((i, n) => ({ itemId: i.itemId, verdict: n ? 'dismissed' : 'confirmed' }))
  const before = await collection('moderationCases').findOne({ _id: doc._id })
  const preview = (await operator.post(`/admin/cases/${doc._id}/preview`, { version: 2, itemVerdicts }).expect(200)).body.impactPreview
  assert.equal(preview.effectivePenalty, 10); assert.equal(preview.afterD, 10)
  assert.equal(preview.afterK, 0)
  const stoppedPreview = (await operator.post(`/admin/cases/${doc._id}/preview`, {
    version: 2, itemVerdicts: itemVerdicts.map((v, i) => ({ ...v, stopped: i === 0 })),
  }).expect(200)).body.impactPreview
  assert.equal(stoppedPreview.afterK, 1)
  await operator.post(`/admin/cases/${doc._id}/preview`, { version: 2,
    itemVerdicts: itemVerdicts.map(v => ({ ...v, stopped: true })),
  }).expect(400)
  assert.equal(preview.canIssue, true)
  assert.deepEqual(await collection('moderationCases').findOne({ _id: doc._id }), before)
  const decision = (await operator.post(`/admin/cases/${doc._id}/decide`, { version: 2, itemVerdicts,
    reason: 'Đã đối chiếu', publicConclusion: 'Xác nhận T02, bác T07' }).expect(200)).body
  assert.deepEqual(decision.impact, preview)
  assert.equal(decision.case.penaltyPoints, 10)
  await operator.post(`/admin/cases/${doc._id}/decide`, { version: 2, itemVerdicts,
    reason: 'Gửi lại', publicConclusion: 'Không ghi lần hai' }).expect(409)
  assert.equal(await collection('caseDecisions').countDocuments({ caseId: doc._id }), 1)
  const detail = (await operator.agent.get('/api/admin/cases/' + doc._id).expect(200)).body
  assert.equal(detail.impactPreview.beforeD, 10)
  assert.equal(detail.impactPreview.afterD, 10)
})

test('UC10: admin name search is accent insensitive, role scoped and hides private fields', async () => {
  const rows = (await operator.agent.get('/api/admin/report-accounts?q=nguyen&role=tutor').expect(200)).body.items
  assert.equal(rows.length, 1); assert.equal(rows[0].id, tutor.id)
  assert.deepEqual(Object.keys(rows[0]).sort(), ['displayName', 'id', 'name', 'role'])
  await guardian.agent.get('/api/admin/report-accounts?q=nguyen&role=tutor').expect(403)
  await operator.agent.get('/api/admin/report-accounts?q=a&role=tutor').expect(400)
  assert.equal((await operator.agent.get('/api/admin/report-accounts?q=nguyen&role=parent').expect(200)).body.items.length, 0)
  assert.equal((await operator.agent.get('/api/admin/report-accounts?q=.*&role=tutor').expect(200)).body.items.length, 0)
})

test('UC10: future policy cannot issue and OTHER at zero never counts toward tutor lock', async () => {
  await collection('reportPolicies').insertOne({ _id: 'uc10-future-policy', subjectRole: 'parent', status: 'published', version: 1,
    effectiveFrom: new Date(Date.now() + 86400000), publishedAt: new Date(), reasons: DEFAULT_POLICY_REASONS.parent })
  const futureCase = (await operator.post('/admin/cases', { subjectRole: 'parent', subjectAccountId: parent.id,
    items: [{ reasonCode: 'P01', description: 'Kiểm thử chính sách chưa tới ngày hiệu lực' }] }).expect(201)).body.case
  await operator.post(`/admin/cases/${futureCase._id}/assign`, { version: 1 }).expect(200)
  const futureVerdicts = futureCase.items.map(i => ({ itemId: i.itemId, verdict: 'confirmed' }))
  const preview = (await operator.post(`/admin/cases/${futureCase._id}/preview`, { itemVerdicts: futureVerdicts }).expect(200)).body.impactPreview
  assert.equal(preview.canIssue, false); assert.equal(preview.effectivePenalty, 0)
  await operator.post(`/admin/cases/${futureCase._id}/decide`, { version: 2, itemVerdicts: futureVerdicts,
    reason: 'Chính sách tương lai', publicConclusion: 'Không được ghi' }).expect(409)
  const before = (await User.findById(tutor.id)).tutorIncidents
  const otherCase = (await operator.post('/admin/cases', { subjectRole: 'tutor', subjectAccountId: tutor.id,
    items: [{ reasonCode: 'OTHER', description: 'Phản hồi ngoài danh mục xử phạt' }] }).expect(201)).body.case
  await operator.post(`/admin/cases/${otherCase._id}/assign`, { version: 1 }).expect(200)
  const result = (await operator.post(`/admin/cases/${otherCase._id}/decide`, { version: 2,
    itemVerdicts: otherCase.items.map(i => ({ itemId: i.itemId, verdict: 'confirmed' })),
    reason: 'Lưu phản hồi ngoài danh mục', publicConclusion: 'Lưu phản hồi, chưa áp mức phạt' }).expect(200)).body
  assert.equal(result.case.penaltyPoints, 0)
  assert.deepEqual((await User.findById(tutor.id)).tutorIncidents, before)
})

test('UC10.7 templates match T01, T07, P01–P06 and keep OTHER unpenalized', () => {
  assert.equal(DEFAULT_POLICY_REASONS.tutor.length, 8)
  assert.equal(DEFAULT_POLICY_REASONS.parent.length, 7)
  assert.match(DEFAULT_POLICY_REASONS.tutor.find(r => r.code === 'T01').label, /Đến muộn, thay đổi không báo/)
  assert.match(DEFAULT_POLICY_REASONS.tutor.find(r => r.code === 'T07').label, /Thao túng đánh giá, Token hoặc bồi hoàn/)
  assert.equal(DEFAULT_POLICY_REASONS.tutor.find(r => r.code === 'OTHER').penaltyPoints, 0)
})
