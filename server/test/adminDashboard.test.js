import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { MongoMemoryServer } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { aggregateMonthlyRevenue, buildMonthRange } from '../src/services/adminDashboard.js'
import { collection } from '../src/services/domain.js'
import { hashPassword } from '../src/utils/password.js'

process.env.NODE_ENV = 'test'

const ORIGIN = 'http://127.0.0.1:5173'
const PASSWORD = 'MatKhauAdminRatManh!123'
let mongoServer
let app
let passwordHash

async function loginAs(email) {
  const agent = request.agent(app)
  const csrf = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken
  await agent
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', csrf)
    .send({ email, password: PASSWORD })
    .expect(200)
  return agent
}

before(async () => {
  mongoServer = await MongoMemoryServer.create()
  const mongoUri = mongoServer.getUri('educonect_admin_dashboard_test')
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

  await User.create({ emailVerifiedAt: new Date(),
    name: 'Phụ huynh Hai Vai Trò',
    emailNormalized: 'dual@example.test',
    passwordHash,
    role: 'parent',
    profile: { location: 'Hà Nội' },
    otherProfile: {
      location: 'Hà Nội',
      offers: [{ subject: 'Toán', level: 'Lớp 9', fee: 200000, minutes: 90 }],
    },
  })

  await User.create({ emailVerifiedAt: new Date(),
    name: 'Gia sư Bị Khóa Tài Khoản',
    emailNormalized: 'disabled-tutor@example.test',
    passwordHash,
    role: 'tutor',
    accountStatus: 'disabled',
    profile: { location: 'Hà Nội' },
  })

  await User.create({ emailVerifiedAt: new Date(),
    name: 'Gia sư Bị Khóa 4 Vụ',
    emailNormalized: 'locked-tutor@example.test',
    passwordHash,
    role: 'tutor',
    accountStatus: 'active',
    tutorIncidents: ['inc-1', 'inc-2', 'inc-3', 'inc-4'],
    profile: { location: 'Đà Nẵng' },
  })

  await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Không Token',
    emailNormalized: 'admin-basic@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['accounts', 'verification'],
  })

  await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Tài Chính',
    emailNormalized: 'admin-finance@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['accounts', 'tokens', 'verification', 'cases'],
  })

  await collection('verification').insertOne({
    _id: 'ver-pending-1',
    name: 'Gia sư Chờ Duyệt',
    status: 'pending',
    version: 1,
    submittedAt: new Date('2026-12-10T03:00:00.000Z'),
    documents: [],
  })

  await collection('payments').insertMany([
    {
      _id: 'EC-PAID-1',
      tutorId: 't1',
      amount: 300000,
      quantity: 2,
      currency: 'VND',
      status: 'paid',
      createdAt: new Date('2026-01-31T17:30:00.000Z'),
      updatedAt: new Date('2026-01-31T17:30:00.000Z'),
    },
    {
      _id: 'EC-PAID-2',
      tutorId: 't2',
      amount: 300000,
      quantity: 2,
      currency: 'VND',
      status: 'paid',
      createdAt: new Date('2026-03-15T10:00:00.000Z'),
      updatedAt: new Date('2026-03-15T10:00:00.000Z'),
    },
    {
      _id: 'EC-PENDING-3',
      tutorId: 't3',
      amount: 300000,
      quantity: 2,
      currency: 'VND',
      status: 'pending',
      createdAt: new Date('2026-03-16T10:00:00.000Z'),
    },
    {
      _id: 'EC-REVIEW-4',
      tutorId: 't4',
      amount: 300000,
      quantity: 2,
      currency: 'VND',
      status: 'review',
      createdAt: new Date('2026-03-17T10:00:00.000Z'),
    },
  ])

  await collection('tokenLedger').insertOne({
    _id: 'refund:case-1',
    type: 'refund',
    tutorId: 't1',
    parentId: 'p1',
    caseId: 'case-1',
    reference: 'conn-1',
    createdAt: new Date('2026-03-20T05:00:00.000Z'),
  })

  await collection('teachingRecords').insertOne({
    _id: 'teach-1',
    parentId: 'p1',
    tutorId: 't1',
    status: 'active',
    confirmedAt: new Date('2026-03-18T05:00:00.000Z'),
  })
})

after(async () => {
  await disconnectDatabase()
  await mongoServer?.stop()
})

test('buildMonthRange mặc định 12 tháng, hỗ trợ from/to và từ chối khoảng sai', () => {
  const defaultRange = buildMonthRange({ now: new Date('2026-12-18T08:00:00+07:00') })
  assert.equal(defaultRange.months, 12)
  assert.equal(defaultRange.from, '2026-01')
  assert.equal(defaultRange.to, '2026-12')
  assert.equal(defaultRange.keys.length, 12)

  const custom = buildMonthRange({ from: '2026-01', to: '2026-03' })
  assert.deepEqual(custom.keys, ['2026-01', '2026-02', '2026-03'])

  assert.throws(() => buildMonthRange({ from: '2026-12', to: '2026-01' }), { status: 400 })
  assert.throws(() => buildMonthRange({ from: '2024-01', to: '2026-12' }), { status: 400 })
  assert.throws(() => buildMonthRange({ months: '99' }), { status: 400 })
})

test('aggregateMonthlyRevenue chốt giao tháng UTC+7, gộp 600.000đ loại trùng/chờ và lấp tháng trống bằng 0', () => {
  const range = buildMonthRange({ from: '2026-01', to: '2026-03' })
  const orders = [
    {
      _id: 'EC-1',
      status: 'paid',
      currency: 'VND',
      amount: 300000,
      updatedAt: new Date('2026-01-31T17:30:00.000Z'), // 00:30 ngày 01/02 giờ VN
    },
    {
      _id: 'EC-1', // trùng ID
      status: 'paid',
      currency: 'VND',
      amount: 300000,
      updatedAt: new Date('2026-01-31T17:30:00.000Z'),
    },
    {
      _id: 'EC-2',
      status: 'paid',
      currency: 'VND',
      amount: 300000,
      updatedAt: new Date('2026-03-02T03:00:00.000Z'),
    },
    {
      _id: 'EC-3',
      status: 'pending',
      currency: 'VND',
      amount: 300000,
      createdAt: new Date('2026-03-02T03:00:00.000Z'),
    },
    {
      _id: 'EC-4',
      status: 'review',
      currency: 'VND',
      amount: 300000,
      createdAt: new Date('2026-03-02T03:00:00.000Z'),
    },
  ]

  const result = aggregateMonthlyRevenue(orders, range.keys)
  assert.equal(result.totalAmount, 600000)
  assert.equal(result.totalOrders, 2)
  assert.deepEqual(
    result.series.map((item) => ({ month: item.month, amount: item.amount, orderCount: item.orderCount })),
    [
      { month: '2026-01', amount: 0, orderCount: 0 },
      { month: '2026-02', amount: 300000, orderCount: 1 },
      { month: '2026-03', amount: 300000, orderCount: 1 },
    ],
  )
})

test('GET /api/admin/dashboard chặn 401/403 khi chưa đăng nhập hoặc là Client', async () => {
  await request(app).get('/api/admin/dashboard').expect(401)
  const parentAgent = await loginAs('dual@example.test')
  await parentAgent.get('/api/admin/dashboard').expect(403)
})

test('GET /api/admin/dashboard đếm đúng tài khoản hai vai trò, ẩn doanh thu nếu thiếu quyền tokens và trả đủ số liệu khi có quyền', async () => {
  const basicAgent = await loginAs('admin-basic@example.test')
  const restrictedRes = await basicAgent.get('/api/admin/dashboard?from=2026-01&to=2026-04').expect(200)

  assert.equal(restrictedRes.body.users.uniqueClients, 3)
  assert.equal(restrictedRes.body.users.parent.total, 1)
  assert.equal(restrictedRes.body.users.tutor.total, 3)
  assert.equal(restrictedRes.body.users.tutor.disabled, 1)
  assert.equal(restrictedRes.body.users.tutor.locked, 1)
  assert.equal(restrictedRes.body.counters.pendingVerifications, 1)
  assert.equal(restrictedRes.body.revenue.restricted, true)
  assert.equal('totalAmount' in restrictedRes.body.revenue, false)
  assert.equal('series' in restrictedRes.body.revenue, false)
  assert.equal(restrictedRes.body.queues.some((item) => item.type === 'verification'), true)
  assert.equal(restrictedRes.body.queues.some((item) => item.type === 'payment'), false)

  const financeAgent = await loginAs('admin-finance@example.test')
  const financeRes = await financeAgent.get('/api/admin/dashboard?from=2026-01&to=2026-04').expect(200)

  assert.equal(financeRes.body.revenue.restricted, false)
  assert.equal(financeRes.body.revenue.totalAmount, 600000)
  assert.equal(financeRes.body.revenue.totalOrders, 2)
  assert.equal(financeRes.body.revenue.series.length, 4)
  assert.equal(financeRes.body.revenue.series.find((m) => m.month === '2026-02').amount, 300000)
  assert.equal(financeRes.body.quality.refundedTokensInPeriod, 1)
  assert.equal(financeRes.body.quality.confirmedInPeriod, 1)
  assert.equal(financeRes.body.quality.activeClasses, 1)
  assert.equal(financeRes.body.queues.some((item) => item.type === 'payment'), true)

  const invalidMonths = await financeAgent.get('/api/admin/dashboard?months=99').expect(400)
  assert.equal(invalidMonths.body.error.code, 'VALIDATION_ERROR')
  const invalidRange = await financeAgent.get('/api/admin/dashboard?from=2026-12&to=2026-01').expect(400)
  assert.equal(invalidRange.body.error.code, 'VALIDATION_ERROR')
})
