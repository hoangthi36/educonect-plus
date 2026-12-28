import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { recordAdminAudit, sanitizeAuditValue } from '../src/services/adminAudit.js'
import { collection } from '../src/services/domain.js'
import { hashPassword } from '../src/utils/password.js'

process.env.NODE_ENV = 'test'

const ORIGIN = 'http://127.0.0.1:5173'
const PASSWORD = 'MatKhauAuditRatManh!123'
let repl
let app
let passwordHash

async function loginAgent(email) {
  const agent = request.agent(app)
  const csrf = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken
  await agent
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', csrf)
    .send({ email, password: PASSWORD })
    .expect(200)
  return {
    get: (path) => agent.get('/api/admin' + path),
  }
}

before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const mongoUri = repl.getUri('educonect_admin_audit_test')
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

test('Admin /api/admin/audit: quyền audit, lọc dữ liệu nhạy cảm, tổng hợp 3 nguồn, lọc và phân trang cursor', async () => {
  await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Không Quyền Audit',
    emailNormalized: 'no-audit@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['cases'],
  })
  const auditAdmin = await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Kiểm Toán',
    emailNormalized: 'audit-admin@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['audit'],
  })
  const tutor = await User.create({ emailVerifiedAt: new Date(),
    name: 'Gia sư Hồ Sơ',
    emailNormalized: 'tutor-audit@example.test',
    passwordHash,
    role: 'tutor',
  })

  const noPerm = await loginAgent('no-audit@example.test')
  await noPerm.get('/audit').expect(403)

  // Kiểm tra hàm sanitizeAuditValue trực tiếp
  const sanitized = sanitizeAuditValue({
    title: 'An toàn',
    passwordHash: 'secret-hash',
    cookie: 'sid=123',
    cccd: '012345678901',
    cv: 'cv-data',
    documents: [{ id: 'cccd', objectKey: 'k' }],
    phone: '0901234567',
    address: 'Số 10 Hàng Bài',
    emailNormalized: 'user@secret.test',
    internalNote: 'Ghi chú nội bộ nhạy cảm',
    nested: { version: 2, objectKey: 'private/abc.pdf', ok: 'kept' },
  })
  assert.deepEqual(sanitized, {
    title: 'An toàn',
    nested: { version: 2, ok: 'kept' },
  })

  // 1. Ghi qua recordAdminAudit (lọc ngay khi ghi)
  await recordAdminAudit({
    actorId: auditAdmin.id,
    targetType: 'post',
    targetId: 'post-audit-1',
    action: 'update',
    reason: 'Ẩn bài chứa liên hệ',
    before: { status: 'published', phone: '0988777666' },
    after: { status: 'hidden', cccd: '999999999', internalNote: 'bí mật nội bộ' },
    referenceId: 'ref-post-1',
  })

  const storedAudit = await collection('adminAudit').findOne({ targetId: 'post-audit-1' })
  assert.equal(storedAudit.before.phone, undefined)
  assert.equal(storedAudit.after.cccd, undefined)
  assert.equal(storedAudit.after.internalNote, undefined)
  assert.equal(storedAudit.after.status, 'hidden')

  // 2. Chèn thẳng bản ghi cũ có dữ liệu nhạy cảm vào adminAudit để kiểm tra lọc lúc đọc
  const dec18MorningUtc = new Date('2026-12-18T02:00:00.000Z') // 09:00 UTC+7 18/12/2026
  const dec17MorningUtc = new Date('2026-12-17T02:00:00.000Z') // 09:00 UTC+7 17/12/2026
  await collection('adminAudit').insertOne({
    _id: 'raw-legacy-audit',
    actorId: auditAdmin.id,
    targetType: 'report_policy',
    targetId: 'policy-legacy-1',
    action: 'publish',
    reason: 'Công bố chính sách cũ',
    before: { status: 'draft', passwordHash: 'leak-hash', secret: 'tok' },
    after: { status: 'published', emailNormalized: 'leak@example.test', objectKey: 'priv/doc.pdf' },
    referenceId: 'ref-policy-1',
    createdAt: dec18MorningUtc,
  })

  // 3. Dữ liệu từ accountDecisions
  await collection('accountDecisions').insertOne({
    _id: 'acc-dec-1',
    accountId: tutor.id,
    actorId: auditAdmin.id,
    status: 'disabled',
    reason: 'Khóa tài khoản do 4 vụ vi phạm',
    createdAt: dec17MorningUtc,
    version: 3,
  })

  // 4. Dữ liệu từ verificationHistory (có documents chứa objectKey/cccd)
  await collection('verificationHistory').insertOne({
    _id: `${tutor.id}:1`,
    owner: tutor.id,
    reviewer: auditAdmin.id,
    status: 'verified',
    version: 1,
    reason: 'Đủ 3 tài liệu hợp lệ',
    decidedAt: dec17MorningUtc,
    documents: [
      { id: 'cccd', objectKey: 'private/cccd-123.jpg', cccd: '001122334455', status: 'verified' },
      { id: 'cv', objectKey: 'private/cv-123.pdf', status: 'verified' },
    ],
  })

  const auditClient = await loginAgent('audit-admin@example.test')

  // Đọc tất cả 4 bản ghi qua phân trang cursor (limit=2)
  const page1 = await auditClient.get('/audit?limit=2').expect(200)
  assert.equal(page1.body.total, 4)
  assert.equal(page1.body.items.length, 2)
  assert.ok(page1.body.nextCursor)
  assert.equal(page1.body.items[0].actorName, 'Admin Kiểm Toán')

  const page2 = await auditClient.get(`/audit?limit=2&cursor=${encodeURIComponent(page1.body.nextCursor)}`).expect(200)
  assert.equal(page2.body.items.length, 2)
  assert.equal(page2.body.nextCursor, null)

  const allItems = [...page1.body.items, ...page2.body.items]
  assert.equal(new Set(allItems.map((i) => i._id)).size, 4)

  // Không rò rỉ dữ liệu nhạy cảm ở bất kỳ dòng nào trong JSON trả về
  const serialized = JSON.stringify(allItems)
  assert.ok(!serialized.includes('leak-hash'))
  assert.ok(!serialized.includes('leak@example.test'))
  assert.ok(!serialized.includes('audit-admin@example.test'))
  assert.ok(!serialized.includes('private/cccd-123.jpg'))
  assert.ok(!serialized.includes('001122334455'))
  assert.ok(!serialized.includes('0988777666'))
  assert.ok(!serialized.includes('internalNote'))

  const verifItem = allItems.find((i) => i.targetType === 'verification')
  assert.deepEqual(verifItem.after, { status: 'verified', version: 1, documentCount: 2 })

  // Lọc theo targetType, action, q, from/to
  const accOnly = await auditClient.get(`/audit?targetType=account&targetId=${tutor.id}`).expect(200)
  assert.equal(accOnly.body.total, 1)
  assert.equal(accOnly.body.items[0].action, 'disable_account')

  const dateFiltered = await auditClient.get('/audit?from=2026-12-17&to=2026-12-17&q=tai%20lieu').expect(200)
  assert.equal(dateFiltered.body.total, 1)
  assert.equal(dateFiltered.body.items[0].targetType, 'verification')

  const refFiltered = await auditClient.get('/audit?referenceId=ref-policy-1').expect(200)
  assert.equal(refFiltered.body.total, 1)
  assert.equal(refFiltered.body.items[0].action, 'publish')

  // Từ chối tham số sai (from > to, ngày không hợp lệ, cursor hỏng, targetType sai)
  await auditClient.get('/audit?from=2026-12-19&to=2026-12-18').expect(400)
  await auditClient.get('/audit?from=2026-02-31').expect(400)
  await auditClient.get('/audit?cursor=bad-cursor-value').expect(400)
  await auditClient.get('/audit?targetType=unknown_type').expect(400)
})
