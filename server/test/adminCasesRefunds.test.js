import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { collection, transaction } from '../src/services/domain.js'
import { postTokens, readWallet } from '../src/services/tokens.js'
import { hashPassword } from '../src/utils/password.js'
import { DEFAULT_POLICY_REASONS } from '../src/services/reportPolicies.js'

process.env.NODE_ENV = 'test'

const ORIGIN = 'http://127.0.0.1:5173'
const PASSWORD = 'MatKhauCasesRefunds!123'
let repl
let app
let passwordHash

async function loginAgent(email) {
  const agent = request.agent(app)
  let csrf = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken
  await agent
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', csrf)
    .send({ email, password: PASSWORD })
    .expect(200)
  csrf = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken
  return {
    agent,
    consent: (id) => agent.post('/api/reports/refunds/' + id + '/confirm')
      .set('Origin', ORIGIN).set('x-csrf-token', csrf).send({}),
    get: (path) => agent.get('/api/admin' + path),
    post: (path, body) => agent.post('/api/admin' + path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body),
  }
}

before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const mongoUri = repl.getUri('educonect_admin_cases_refunds_test')
  await connectDatabase(mongoUri)
  await User.syncIndexes()
  passwordHash = await hashPassword(PASSWORD)

  app = createApp({
    config: {
      nodeEnv: 'test',
      production: false,
      port: 3000,
      mongoUri,
      sessionSecret: 'test-secret-that-is-longer-than-thirty-two-characters',
      appOrigin: ORIGIN,
      sessionTtlHours: 8,
      loginRateLimitMax: 50,
      registerRateLimitMax: 50,
      sessionCookieName: 'educonect.sid',
    },
    serveClient: false,
  })
})

after(async () => {
  await disconnectDatabase()
  await repl?.stop()
})

test('UC10 & UC5 Admin /api/admin/cases & /api/admin/refunds: quyền, vòng đời vụ việc, applyTutorIncident, đảo quyết định, gộp trùng và hoàn Token UC5', async () => {
  await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Chỉ Cases',
    emailNormalized: 'cases-only@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['cases'],
  })
  await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Chỉ Refunds',
    emailNormalized: 'refunds-only@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['refunds'],
  })
  const opsAdmin = await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Tổng Hợp Ops',
    emailNormalized: 'ops-admin@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['cases', 'refunds', 'tokens', 'policies'],
  })
  const tutor = await User.create({ emailVerifiedAt: new Date(),
    name: 'Gia sư Vũ Hải',
    emailNormalized: 'tutor-case@example.test',
    passwordHash,
    role: 'tutor',
    profile: { location: 'Hà Nội', subjects: ['Toán'] },
  })
  const parent = await User.create({ emailVerifiedAt: new Date(),
    name: 'Phụ huynh Nguyễn Hà',
    emailNormalized: 'parent-case@example.test',
    passwordHash,
    role: 'parent',
    profile: { location: 'Hà Nội' },
  })

  const casesOnly = await loginAgent('cases-only@example.test')
  const refundsOnly = await loginAgent('refunds-only@example.test')
  const ops = await loginAgent('ops-admin@example.test')
  // Policies are explicit test fixtures; templates never authorize a decision.
  await collection('reportPolicies').insertMany(['tutor', 'parent'].map(subjectRole => ({
    _id: 'cases-test-policy-' + subjectRole, subjectRole, status: 'published', version: 1,
    effectiveFrom: new Date('2020-01-01'), publishedAt: new Date('2020-01-01'),
    reasons: DEFAULT_POLICY_REASONS[subjectRole],
  })))

  // 1. Tách quyền cases vs refunds
  await casesOnly.get('/refunds').expect(403)
  await refundsOnly.get('/cases').expect(403)
  const initList = await casesOnly.get('/cases').expect(200)
  assert.ok(initList.body.reasonCatalog.tutor.reasons.some((r) => r.code === 'T02'))

  // 2. Tạo vụ việc gia sư (server bỏ qua penaltyPoints giả từ client, đọc T01/T02 từ catalog)
  const createRes = await casesOnly.post('/cases', {
    subjectRole: 'tutor',
    subjectAccountId: tutor.id,
    reporterId: parent.id,
    connectionId: 'conn-refund-1',
    summary: 'Bỏ hẹn buổi đầu và tự ý hủy cam kết',
    evidenceSummary: 'Ảnh chụp tin nhắn lịch hẹn và xác nhận hủy',
    items: [
      { reasonCode: 'T01', description: 'Đến trễ buổi đầu 40 phút', penaltyPoints: 999 },
      { reasonCode: 'T02', description: 'Tự ý hủy cam kết sau kết nối', evidenceRef: 'ev-msg-1' },
    ],
  }).expect(201)

  const case1 = createRes.body.case
  assert.equal(case1.status, 'open')
  assert.equal(case1.version, 1)
  assert.equal(case1.items[0].penaltyPoints, 5)
  assert.equal(case1.items[1].penaltyPoints, 10)
  assert.equal(case1.items[1].countsTowardK, true)

  // Nhận xử lý & kiểm tra khóa version 409
  const assignRes = await casesOnly.post(`/cases/${case1._id}/assign`, {
    version: case1.version,
  }).expect(200)
  assert.equal(assignRes.body.case.status, 'in_review')
  assert.equal(assignRes.body.case.version, 2)

  await casesOnly.post(`/cases/${case1._id}/assign`, {
    version: 1,
  }).expect(409)

  // Yêu cầu bổ sung
  const suppRes = await casesOnly.post(`/cases/${case1._id}/supplement`, {
    version: assignRes.body.case.version,
    reason: 'Yêu cầu cung cấp thêm ảnh xác nhận giờ hẹn ban đầu',
  }).expect(200)
  assert.equal(suppRes.body.case.status, 'pending_supplement')
  assert.equal(suppRes.body.case.version, 3)

  // Xem trước ảnh hưởng
  const verdicts = case1.items.map((item) => ({ itemId: item.itemId, verdict: 'confirmed', stopped: item.reasonCode === 'T02' }))
  const previewRes = await casesOnly.post(`/cases/${case1._id}/preview`, {
    itemVerdicts: verdicts,
  }).expect(200)
  assert.equal(previewRes.body.impactPreview.effectivePenalty, 10)
  assert.equal(previewRes.body.impactPreview.afterD, 10)
  assert.equal(previewRes.body.impactPreview.afterK, 1)
  assert.equal(previewRes.body.impactPreview.afterIncidentCount, 1)
  assert.equal(previewRes.body.impactPreview.willLockTutor, false)

  // Kết luận vụ việc (confirmed -> gọi applyTutorIncident & scheduleRankRefresh)
  const decideRes = await casesOnly.post(`/cases/${case1._id}/decide`, {
    version: suppRes.body.case.version,
    reason: 'Đủ bằng chứng về cả T01 và T02',
    publicConclusion: 'Xác nhận vi phạm cam kết sau kết nối (-10 điểm uy tín trong 60 ngày).',
    internalNote: 'Đã đối chiếu log chat trước buổi học.',
    itemVerdicts: verdicts,
  }).expect(200)

  const decided = decideRes.body.case
  assert.equal(decided.status, 'resolved')
  assert.equal(decided.decision, 'confirmed')
  assert.equal(decided.decisionVersion, 1)
  assert.equal(decided.penaltyPoints, 10)
  assert.equal(decided.durationDays, 60)
  assert.equal(decided.countsTowardK, true)

  const tutorAfterDecide = await User.findById(tutor.id).lean()
  assert.deepEqual(tutorAfterDecide.tutorIncidents, [case1.incidentId])
  const rankJob = await collection('rankingJobs').findOne({ _id: `tutor:${tutor.id}` })
  assert.ok(rankJob && rankJob.revision >= 1)
  assert.equal(await collection('caseDecisions').countDocuments({ caseId: case1._id }), 1)
  assert.equal(await collection('notifications').countDocuments({ reference: case1._id, type: 'caseDecided' }), 2)

  // 3. Tạo vụ khiếu nại liên kết vụ gốc
  const appealRes = await casesOnly.post('/cases', {
    subjectRole: 'tutor',
    subjectAccountId: tutor.id,
    parentCaseId: case1._id,
    summary: 'Gia sư gửi khiếu nại bổ sung bằng chứng đã báo trước',
    items: [{ reasonCode: 'T02', description: 'Đề nghị xem xét lại xác nhận hủy lịch' }],
  }).expect(201)
  assert.equal(appealRes.body.case.isAppeal, true)
  assert.equal(appealRes.body.case.parentCaseId, case1._id)
  assert.equal(appealRes.body.case.originalDecisionVersion, 1)

  // 4. Đảo quyết định vụ gốc -> gỡ khỏi tutorIncidents & tạo bản caseDecisions v2 bất biến
  const reverseRes = await casesOnly.post(`/cases/${case1._id}/reverse`, {
    version: decided.version,
    reason: 'Bằng chứng bổ sung cho thấy phụ huynh đồng ý dời lịch',
    publicConclusion: 'Đảo quyết định: không tính vi phạm cho vụ việc này.',
  }).expect(200)
  assert.equal(reverseRes.body.case.decision, 'reversed')
  assert.equal(reverseRes.body.case.decisionVersion, 2)
  assert.equal(reverseRes.body.case.penaltyPoints, 0)

  const tutorAfterReverse = await User.findById(tutor.id).lean()
  assert.deepEqual(tutorAfterReverse.tutorIncidents, [])
  assert.equal(await collection('caseDecisions').countDocuments({ caseId: case1._id }), 2)

  const detailCase1 = await casesOnly.get(`/cases/${case1._id}`).expect(200)
  assert.equal(detailCase1.body.appeals.length, 1)
  assert.equal(detailCase1.body.decisions.length, 2)
  assert.equal(detailCase1.body.impactPreview.afterIncidentCount, 0)

  // 5. Gộp trùng 2 vụ mở cùng gia sư
  const dupTarget = (await casesOnly.post('/cases', {
    subjectRole: 'tutor',
    subjectAccountId: tutor.id,
    summary: 'Vụ chính về hành vi liên hệ ngoài luồng',
    items: [{ reasonCode: 'T04', description: 'Gửi số điện thoại trước khi xác nhận' }],
  }).expect(201)).body.case
  const dupSource = (await casesOnly.post('/cases', {
    subjectRole: 'tutor',
    subjectAccountId: tutor.id,
    summary: 'Báo cáo trùng cùng tin nhắn',
    items: [{ reasonCode: 'T04', description: 'Ảnh chụp tin nhắn trùng lặp' }],
  }).expect(201)).body.case

  const mergeRes = await casesOnly.post(`/cases/${dupSource._id}/merge`, {
    version: dupSource.version,
    targetCaseId: dupTarget._id,
    reason: 'Cùng một sự việc gửi liên hệ ngoài luồng',
  }).expect(200)
  assert.equal(mergeRes.body.source.decision, 'duplicate')
  assert.equal(mergeRes.body.source.mergedIntoCaseId, dupTarget._id)
  assert.equal(mergeRes.body.target.items.length, 2)
  assert.equal(mergeRes.body.target.items[1].mergedFromCaseId, dupSource._id)

  // 6. Vụ việc phụ huynh (P03 -10 vào C, không ảnh hưởng tutorIncidents)
  const parentCase = (await casesOnly.post('/cases', {
    subjectRole: 'parent',
    subjectAccountId: parent.id,
    reporterId: tutor.id,
    items: [{ reasonCode: 'P03', description: 'Chậm thanh toán học phí nhiều tuần dù đã nhắc' }],
  }).expect(201)).body.case

  const decideParentRes = await casesOnly.post(`/cases/${parentCase._id}/decide`, {
    version: (await casesOnly.post(`/cases/${parentCase._id}/assign`, { version: parentCase.version }).expect(200)).body.case.version,
    reason: 'Có bằng chứng chậm thanh toán',
    publicConclusion: 'Xác nhận vi phạm P03 (-10 điểm C trong 60 ngày).',
    itemVerdicts: [{ itemId: parentCase.items[0].itemId, verdict: 'confirmed' }],
  }).expect(200)
  assert.equal(decideParentRes.body.case.decision, 'confirmed')
  assert.equal(decideParentRes.body.impact.beforeC, 100)
  assert.equal(decideParentRes.body.impact.afterC, 90)

  // 7. Hàng chờ bồi hoàn Token qua UC5
  await transaction(async (session) => {
    await postTokens({ type: 'purchase', tutorId: tutor.id, reference: 'order-r-1' }, session)
    await postTokens({ type: 'hold', tutorId: tutor.id, parentId: parent.id, reference: 'conn-refund-1' }, session)
    await postTokens({ type: 'consume', tutorId: tutor.id, parentId: parent.id, reference: 'conn-refund-1' }, session)
  })
  await collection('teachingRecords').insertOne({
    _id: 'teach-refund-1',
    connectionId: 'conn-refund-1',
    tutorId: tutor.id,
    parentId: parent.id,
    status: 'ended',
    confirmedAt: new Date(),
  })

  // Tạo và bác một yêu cầu bồi hoàn riêng trên parentCase
  const rejectedRefund = (await refundsOnly.post('/refunds', {
    caseId: parentCase._id,
    teachingId: 'teach-refund-1',
    note: 'Yêu cầu thử nghiệm để kiểm tra bác bỏ',
  }).expect(201)).body.refund
  const rejectRes = await refundsOnly.post(`/refunds/${rejectedRefund._id}/reject`, {
    version: rejectedRefund.version,
    reason: 'Không thuộc diện hoàn Token tự động',
  }).expect(200)
  assert.equal(rejectRes.body.refund.status, 'rejected')

  // Tạo yêu cầu bồi hoàn cho case1 (vụ đã đảo vẫn tách biệt quyền hoàn UC5 nếu đủ 2 bên xác nhận & bằng chứng)
  const refund1 = (await refundsOnly.post('/refunds', {
    caseId: case1._id,
    teachingId: 'teach-refund-1',
    note: 'Hai bên đồng thuận hoàn 1 Token do đổi lịch học',
  }).expect(201)).body.refund
  assert.equal(refund1.status, 'pending')

  const guardian = await loginAgent(parent.emailNormalized)
  const teacher = await loginAgent(tutor.emailNormalized)
  // Approval must come from both authenticated participants. Admin flags are insufficient.
  const forged = { version: refund1.version, reason: 'Đối chiếu', parentConfirmed: true,
    tutorConfirmed: true, evidenceVerified: true }
  await refundsOnly.post(`/refunds/${refund1._id}/approve`, forged).expect(409)
  await refundsOnly.consent(refund1._id).expect(403)
  await guardian.consent(refund1._id).expect(204)
  await guardian.consent(refund1._id).expect(204)
  await refundsOnly.post(`/refunds/${refund1._id}/approve`, { ...forged, version: refund1.version + 1 }).expect(409)
  await teacher.consent(refund1._id).expect(204)
  const afterConsent = (await refundsOnly.get(`/refunds/${refund1._id}`).expect(200)).body.refund
  assert.equal(afterConsent.version, refund1.version + 2)
  await refundsOnly.post(`/refunds/${refund1._id}/approve`, {
    version: afterConsent.version, reason: 'Chưa kiểm tra', evidenceVerified: false,
  }).expect(409)
  await refundsOnly.post(`/refunds/${refund1._id}/execute`, { version: afterConsent.version }).expect(409)
  assert.equal((await readWallet(tutor.id)).refunded, 0)

  const fullApprove = await refundsOnly.post(`/refunds/${refund1._id}/approve`, {
    version: afterConsent.version,
    reason: 'Đủ xác nhận phụ huynh, gia sư và bằng chứng hợp lệ',
    parentConfirmed: true,
    tutorConfirmed: true,
    evidenceVerified: true,
  }).expect(200)

  const execRes = await refundsOnly.post(`/refunds/${refund1._id}/execute`, {
    version: fullApprove.body.refund.version,
  }).expect(200)
  assert.equal(execRes.body.refund.status, 'completed')
  assert.equal(execRes.body.refund.ledgerEntryId, 'refund:conn-refund-1')
  assert.equal(execRes.body.idempotent, false)

  const retryExecRes = await refundsOnly.post(`/refunds/${refund1._id}/execute`, {}).expect(200)
  assert.equal(retryExecRes.body.idempotent, true)

  const wallet = await readWallet(tutor.id)
  assert.deepEqual([wallet.available, wallet.held, wallet.used, wallet.refunded], [2, 0, 1, 1])

  // Tạo yêu cầu khác cùng connectionId -> UC5 khóa trùng trả 409, không cộng thêm Token
  const refundDup = (await refundsOnly.post('/refunds', {
    caseId: dupTarget._id,
    teachingId: 'teach-refund-1',
    note: 'Thử hoàn trùng cùng kết nối cho vụ khác',
  }).expect(201)).body.refund
  await teacher.consent(refundDup._id).expect(204)
  await guardian.consent(refundDup._id).expect(204)
  const approveDup = (await refundsOnly.post(`/refunds/${refundDup._id}/approve`, {
    version: refundDup.version + 2,
    reason: 'Thử nghiệm khóa trùng UC5',
    parentConfirmed: true,
    tutorConfirmed: true,
    evidenceVerified: true,
  }).expect(200)).body.refund
  await refundsOnly.post(`/refunds/${refundDup._id}/execute`, {
    version: approveDup.version,
  }).expect(409)
  const failed = (await refundsOnly.get(`/refunds/${refundDup._id}`).expect(200)).body.refund
  assert.equal(failed.status, 'pending_execution')
  assert.equal(failed.attempts, 1)
  assert.ok(failed.lastError)
  assert.equal((await readWallet(tutor.id)).refunded, 1)

  // 8. Kiểm tra adminAudit & dashboard đồng bộ số liệu thật
  const caseAudits = await collection('adminAudit')
    .find({ targetType: 'moderation_case' })
    .toArray()
  const caseActions = new Set(caseAudits.map((a) => a.action))
  assert.ok(caseActions.has('create'))
  assert.ok(caseActions.has('create_appeal'))
  assert.ok(caseActions.has('assign'))
  assert.ok(caseActions.has('request_supplement'))
  assert.ok(caseActions.has('decide'))
  assert.ok(caseActions.has('reverse'))
  assert.ok(caseActions.has('merge'))

  const refundAudits = await collection('adminAudit').find({ targetType: 'refund_request' }).toArray()
  const refundActions = new Set(refundAudits.map((a) => a.action))
  assert.ok(refundActions.has('create'))
  assert.ok(refundActions.has('approve'))
  assert.ok(refundActions.has('execute'))
  assert.ok(refundActions.has('reject'))

  const dashRes = await ops.get('/dashboard').expect(200)
  assert.equal(opsAdmin.role, 'admin')
  assert.equal(dashRes.body.counters.openCases, 2) // appeal + dupTarget
  assert.equal(dashRes.body.quality.confirmedCasesInPeriod, 1) // parentCase (case1 đã reversed)
  assert.equal(dashRes.body.quality.refundedTokensInPeriod, 1)
})
