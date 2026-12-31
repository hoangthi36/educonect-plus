import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { collection } from '../src/services/domain.js'
import { getActiveReportPolicy } from '../src/services/reportPolicies.js'
import { hashPassword } from '../src/utils/password.js'

process.env.NODE_ENV = 'test'

const ORIGIN = 'http://127.0.0.1:5173'
const PASSWORD = 'MatKhauPoliciesRatManh!123'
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
    get: (path) => agent.get('/api/admin' + path),
    post: (path, body) => agent.post('/api/admin' + path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body),
    patch: (path, body) => agent.patch('/api/admin' + path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body),
  }
}

before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const mongoUri = repl.getUri('educonect_admin_policies_test')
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

test('UC10.7-10.8 Admin /api/admin/report-policies: quyền, mẫu chuẩn, khóa editVersion, bất biến khi công bố, sao chép & ngừng áp dụng', async () => {
  await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Không Quyền Policies',
    emailNormalized: 'no-policies@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['posts'],
  })
  const policiesAdmin = await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Cấu Hình Tố Cáo',
    emailNormalized: 'policies-admin@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['policies'],
  })

  const noPerm = await loginAgent('no-policies@example.test')
  await noPerm.get('/report-policies').expect(403)
  await noPerm.post('/report-policies', { subjectRole: 'tutor', useDefaultTemplate: true }).expect(403)
  await noPerm.post('/report-policies/apply', { subjectRole: 'tutor', initialize: true }).expect(403)

  const admin = await loginAgent('policies-admin@example.test')

  // 1. Tạo nháp v1 cho gia sư từ mẫu chuẩn T01-T07 + OTHER
  const createTutorRes = await admin.post('/report-policies', {
    subjectRole: 'tutor',
    useDefaultTemplate: true,
    reason: 'Khởi tạo bảng lý do tố cáo gia sư chuẩn UC10.7',
  }).expect(201)

  const tutorV1 = createTutorRes.body.policy
  assert.equal(tutorV1.subjectRole, 'tutor')
  assert.equal(tutorV1.reporterRole, 'parent')
  assert.equal(tutorV1.version, 1)
  assert.equal(tutorV1.editVersion, 1)
  assert.equal(tutorV1.status, 'draft')
  assert.deepEqual(
    tutorV1.reasons.map((r) => r.code),
    ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'OTHER'],
  )
  const t02 = tutorV1.reasons.find((r) => r.code === 'T02')
  const otherReason = tutorV1.reasons.find((r) => r.code === 'OTHER')
  assert.equal(t02.countsTowardK, true)
  assert.equal(otherReason.isOther, true)
  assert.equal(otherReason.penaltyPoints, 0)
  assert.equal(otherReason.durationDays, 0)

  // 2. Tạo nháp v1 cho phụ huynh từ mẫu chuẩn P01-P06 + OTHER
  const createParentRes = await admin.post('/report-policies', {
    subjectRole: 'parent',
    useDefaultTemplate: true,
  }).expect(201)
  assert.deepEqual(
    createParentRes.body.policy.reasons.map((r) => r.code),
    ['P01', 'P02', 'P03', 'P04', 'P05', 'P06', 'OTHER'],
  )

  // 3. Từ chối mức phạt sai (15), trùng mã code, hoặc countsTowardK cho phụ huynh
  const badPenaltyRes = await admin.post('/report-policies', {
    subjectRole: 'tutor',
    reasons: [
      {
        code: 'T01',
        groupCode: 'schedule',
        groupLabel: 'Lịch hẹn',
        label: 'Mức phạt không hợp lệ 15 điểm',
        penaltyPoints: 15,
        durationDays: 30,
      },
    ],
  }).expect(400)
  assert.ok(badPenaltyRes.body.error.fields['reasons.0.penaltyPoints'])

  const dupCodeRes = await admin.post('/report-policies', {
    subjectRole: 'tutor',
    reasons: [
      {
        code: 'T01',
        groupCode: 'schedule',
        groupLabel: 'Lịch hẹn',
        label: 'Lý do thứ nhất',
        penaltyPoints: 5,
        durationDays: 30,
      },
      {
        code: 't01',
        groupCode: 'schedule',
        groupLabel: 'Lịch hẹn',
        label: 'Lý do bị trùng mã',
        penaltyPoints: 10,
        durationDays: 60,
      },
    ],
  }).expect(400)
  assert.ok(dupCodeRes.body.error.fields['reasons.1.code'])

  const badKForParentRes = await admin.post('/report-policies', {
    subjectRole: 'parent',
    reasons: [
      {
        code: 'P02',
        groupCode: 'commitment',
        groupLabel: 'Cam kết',
        label: 'Không được bật countsTowardK cho phụ huynh',
        penaltyPoints: 10,
        durationDays: 60,
        countsTowardK: true,
      },
    ],
  }).expect(400)
  assert.ok(badKForParentRes.body.error.fields['reasons.0.countsTowardK'])

  // 4. Sửa nháp tăng editVersion và từ chối editVersion cũ (409)
  const updatedReasons = tutorV1.reasons.map((r) => (
    r.code === 'T01'
      ? { ...r, label: 'Đến trễ hoặc bỏ buổi học đầu không báo trước (đã cập nhật)' }
      : r
  ))
  const patchRes = await admin.patch(`/report-policies/${tutorV1._id}`, {
    editVersion: tutorV1.editVersion,
    title: 'Chính sách tố cáo gia sư · Đợt 1',
    effectiveFrom: '2026-12-20',
    reasons: updatedReasons,
    reason: 'Chuẩn hóa mô tả lý do T01 trước khi công bố',
  }).expect(200)

  const tutorV1Updated = patchRes.body.policy
  assert.equal(tutorV1Updated.editVersion, 2)
  assert.equal(tutorV1Updated.title, 'Chính sách tố cáo gia sư · Đợt 1')
  assert.ok(tutorV1Updated.effectiveFrom)

  await admin.patch(`/report-policies/${tutorV1._id}`, {
    editVersion: 1,
    title: 'Ghi đè bằng editVersion cũ',
  }).expect(409)

  // 5. Công bố bắt buộc lý do (400 nếu thiếu), chuyển sang published
  const missingPublishReason = await admin.post(`/report-policies/${tutorV1._id}/publish`, {
    editVersion: tutorV1Updated.editVersion,
    reason: '   ',
  }).expect(400)
  assert.ok(missingPublishReason.body.error.fields.reason)

  const publishV1Res = await admin.post(`/report-policies/${tutorV1._id}/publish`, {
    editVersion: tutorV1Updated.editVersion,
    reason: 'Công bố áp dụng chính thức bộ lý do gia sư v1',
  }).expect(200)
  const tutorV1Published = publishV1Res.body.policy
  assert.equal(tutorV1Published.status, 'published')
  assert.equal(tutorV1Published.editVersion, 3)
  assert.ok(tutorV1Published.publishedAt)

  // 6. Phiên bản đã công bố bất biến khi PATCH (409)
  await admin.patch(`/report-policies/${tutorV1._id}`, {
    editVersion: tutorV1Published.editVersion,
    title: 'Cố sửa bản đã công bố',
  }).expect(409)

  // 7. Nhân bản v1 -> v2 qua sourcePolicyId; công bố v2 tự động retire v1
  const cloneRes = await admin.post('/report-policies', {
    subjectRole: 'tutor',
    sourcePolicyId: tutorV1._id,
    reason: 'Tạo nháp v2 để bổ sung quy định',
  }).expect(201)
  const tutorV2 = cloneRes.body.policy
  assert.equal(tutorV2.version, 2)
  assert.equal(tutorV2.sourcePolicyId, tutorV1._id)
  assert.equal(tutorV2.sourceVersion, 1)
  assert.equal(tutorV2.status, 'draft')

  const publishV2Res = await admin.post(`/report-policies/${tutorV2._id}/publish`, {
    editVersion: tutorV2.editVersion,
    reason: 'Công bố v2 thay thế v1',
  }).expect(200)
  assert.equal(publishV2Res.body.policy.status, 'published')

  const v1Reloaded = await admin.get(`/report-policies/${tutorV1._id}`).expect(200)
  assert.equal(v1Reloaded.body.policy.status, 'retired')
  assert.ok(v1Reloaded.body.policy.retiredAt)

  const activeTutor = await getActiveReportPolicy('tutor')
  assert.equal(activeTutor._id, tutorV2._id)
  assert.equal(activeTutor.version, 2)

  const listTutorRes = await admin.get('/report-policies?subjectRole=tutor').expect(200)
  assert.equal(listTutorRes.body.activeByRole.tutor._id, tutorV2._id)

  // 8. Ngừng áp dụng thủ công một phiên bản (retire), từ chối thiếu reason và từ chối PATCH/retire lại
  await admin.post(`/report-policies/${tutorV2._id}/retire`, {
    reason: '',
  }).expect(400)

  const retireV2Res = await admin.post(`/report-policies/${tutorV2._id}/retire`, {
    editVersion: publishV2Res.body.policy.editVersion,
    reason: 'Tạm dừng áp dụng để rà soát bảng mức phạt',
  }).expect(200)
  assert.equal(retireV2Res.body.policy.status, 'retired')

  await admin.post(`/report-policies/${tutorV2._id}/retire`, {
    reason: 'Ngừng lần hai không hợp lệ',
  }).expect(409)

  assert.equal(await getActiveReportPolicy('tutor'), null)

  // 9. Kiểm tra nhật ký adminAudit ghi đủ create_draft, update_draft, publish, retire
  const audits = await collection('adminAudit')
    .find({ targetType: 'report_policy', actorId: policiesAdmin.id })
    .toArray()
  const actions = new Set(audits.map((entry) => entry.action))
  assert.ok(actions.has('create_draft'))
  assert.ok(actions.has('update_draft'))
  assert.ok(actions.has('publish'))
  assert.ok(actions.has('retire'))
})
