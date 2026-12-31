import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { MongoMemoryServer } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { collection } from '../src/services/domain.js'
import {
  computeSearchRank,
  decodeCursor,
  encodeCursor,
  haversineKm,
  matchOffers,
  normalizeText,
  selectFeatured,
} from '../src/services/tutors.js'
import { hashPassword } from '../src/utils/password.js'

process.env.NODE_ENV = 'test'

let mongoServer
let app
let passwordHash
let tutorsSeed = {}

async function seedTutor({
  name,
  email,
  accountStatus = 'active',
  tutorIncidents = [],
  verificationStatus = 'verified',
  profile = {},
  documents = [
    { id: 'doc-id', kind: 'identity', status: 'verified', reason: '' },
    { id: 'doc-deg', kind: 'degree', status: 'verified', reason: '' },
  ],
  stats = null,
}) {
  const user = await User.create({ emailVerifiedAt: new Date(),
    name,
    emailNormalized: email,
    passwordHash,
    role: 'tutor',
    accountStatus,
    tutorIncidents,
    profile,
  })

  if (verificationStatus) {
    await collection('verification').insertOne({
      _id: user.id,
      name: user.name,
      profile: user.profile.toObject(),
      status: verificationStatus,
      version: 1,
      submittedAt: new Date(),
      documents,
    })
  }

  if (stats) {
    await collection('tutorStats').insertOne({ _id: user.id, ...stats })
  }

  return user.id
}

before(async () => {
  mongoServer = await MongoMemoryServer.create()
  const mongoUri = mongoServer.getUri('educonect_tutors_test')
  await connectDatabase(mongoUri)
  await User.syncIndexes()

  passwordHash = await hashPassword('MatKhauTestRatManh!123')
  app = createApp({
    config: {
      nodeEnv: 'test',
      production: false,
      port: 3000,
      mongoUri,
      sessionSecret: 'test-secret-that-is-longer-than-thirty-two-characters',
      appOrigin: 'http://127.0.0.1:5173',
      sessionTtlHours: 8,
      loginRateLimitMax: 50,
      registerRateLimitMax: 50,
      sessionCookieName: 'educonect.sid',
    },
    serveClient: false,
  })

  const activeHaNoiId = await seedTutor({
    name: 'Nguyễn Văn Minh',
    email: 'minh@example.test',
    profile: {
      displayName: 'Thầy Minh Toán',
      phone: '0912345678',
      address: 'Số 12 ngõ 5 Cầu Giấy',
      birthYear: 1995,
      location: 'Hà Nội',
      ward: 'Đống Đa',
      headline: 'Chuyên ôn Toán THCS và THPT',
      occupation: 'Giáo viên',
      institution: 'ĐH Sư phạm Hà Nội',
      degree: 'Thạc sĩ',
      major: 'Toán học',
      experience: '6 năm kinh nghiệm',
      method: 'Bám sát trọng tâm và luyện đề',
      achievements: 'Nhiều học sinh đỗ chuyên',
      offers: [
        { subject: 'Toán', level: 'Lớp 9', fee: 200000, minutes: 90, availability: 'Tối Thứ 2, 4' },
        { subject: 'Toán', level: 'Lớp 12', fee: 350000, minutes: 90, availability: 'Tối Thứ 6' },
      ],
    },
    documents: [
      { id: 'f-id', kind: 'identity', status: 'verified', reason: '' },
      { id: 'f-deg', kind: 'degree', status: 'verified', reason: '' },
      { id: 'f-cert', kind: 'certificate', status: 'pending', reason: '' },
    ],
    stats: {
      priorityScore: 92,
      N: 10,
      D: 0,
      ratingAvg: 4.8,
      positiveRate: 100,
      criteriaSummary: [{ code: 'clarity', avg: 4.9, count: 10 }],
    },
  })

  await collection('verification').updateOne(
    { _id: activeHaNoiId },
    { $set: { 'profile.coordinates': { type: 'Point', coordinates: [105.825, 21.015] } } },
  )

  const daNangId = await seedTutor({
    name: 'Lê Thu Trang',
    email: 'trang@example.test',
    profile: {
      displayName: 'Cô Trang Tiếng Anh',
      location: 'Đà Nẵng',
      ward: 'Hải Châu',
      headline: 'Luyện IELTS và giao tiếp',
      experience: '4 năm giảng dạy',
      method: 'Giao tiếp phản xạ 1-1',
      offers: [
        { subject: 'Tiếng Anh', level: 'IELTS', fee: 250000, minutes: 90, availability: 'Tối Thứ 3, 5' },
      ],
    },
    stats: { priorityScore: 84, N: 6, D: 0, ratingAvg: 4.5, positiveRate: 83.3 },
  })
  await collection('verification').updateOne(
    { _id: daNangId },
    { $set: { 'profile.coordinates': { lat: 21.0285, lng: 105.8542 } } },
  )

  const legacyTutorId = await seedTutor({
    name: 'Phạm Hữu Tài',
    email: 'tai@example.test',
    profile: {
      location: 'Hà Nội',
      ward: 'Cầu Giấy',
      headline: 'Gia sư Vật lý và Toán cơ bản',
      subjects: ['Toán', 'Vật lý'],
      sessionFee: 180000,
      sessionDurationMinutes: 90,
    },
    stats: { priorityScore: 65, N: 0, D: 0, ratingAvg: null },
  })

  const pendingId = await seedTutor({
    name: 'Chưa Duyệt',
    email: 'pending@example.test',
    verificationStatus: 'pending',
    profile: {
      location: 'Hà Nội',
      offers: [{ subject: 'Toán', level: 'Lớp 9', fee: 150000, minutes: 90 }],
    },
    stats: { priorityScore: 99, N: 12, D: 0, ratingAvg: 5 },
  })

  const disabledId = await seedTutor({
    name: 'Bị Vô Hiệu',
    email: 'disabled@example.test',
    accountStatus: 'disabled',
    profile: {
      location: 'Hà Nội',
      offers: [{ subject: 'Toán', level: 'Lớp 9', fee: 150000, minutes: 90 }],
    },
    stats: { priorityScore: 99, N: 12, D: 0, ratingAvg: 5 },
  })

  const lockedId = await seedTutor({
    name: 'Khóa 4 Vụ',
    email: 'locked@example.test',
    tutorIncidents: ['inc-1', 'inc-2', 'inc-3', 'inc-4'],
    profile: {
      location: 'Hà Nội',
      offers: [{ subject: 'Toán', level: 'Lớp 9', fee: 150000, minutes: 90 }],
    },
    stats: { priorityScore: 99, N: 12, D: 20, ratingAvg: 5 },
  })

  tutorsSeed = { activeHaNoiId, daNangId, legacyTutorId, pendingId, disabledId, lockedId }
})

after(async () => {
  await disconnectDatabase()
  await mongoServer?.stop()
})

test('normalizeText xử lý dấu tiếng Việt và chữ đ/Đ', () => {
  assert.equal(normalizeText('Đà Nẵng'), 'da nang')
  assert.equal(normalizeText('Đống Đa, Hà Nội'), 'dong da, ha noi')
  assert.equal(normalizeText('  Toán   Lớp 12  '), 'toan lop 12')
})

test('matchOffers bắt buộc khớp đồng thời trên cùng dòng học phí và hỗ trợ hồ sơ cũ', () => {
  const profile = {
    offers: [
      { subject: 'Toán', level: 'Lớp 9', fee: 200000, minutes: 90 },
      { subject: 'Toán', level: 'Lớp 12', fee: 350000, minutes: 90 },
    ],
  }

  assert.equal(matchOffers(profile, { subject: 'Toán', level: 'lớp 12', maxPrice: 250000 }), null)
  assert.equal(matchOffers(profile, { subject: 'Toán lớp 12', maxPrice: 250000 }), null)

  const matched = matchOffers(profile, { subject: 'Toán', maxPrice: 250000 })
  assert.equal(matched.rate, 200000)
  assert.equal(matched.primary.level, 'Lớp 9')

  const legacyProfile = { subjects: ['Toán', 'Vật lý'], sessionFee: 180000, sessionDurationMinutes: 90 }
  assert.equal(matchOffers(legacyProfile, { subject: 'Toán', level: 'Lớp 9' }), null)
  const legacyMatch = matchOffers(legacyProfile, { subject: 'Toán', maxPrice: 200000 })
  assert.equal(legacyMatch.legacy, true)
  assert.equal(legacyMatch.rate, 180000)
})

test('computeSearchRank tính A, X, đẩy thiếu tọa độ xuống cuối khi near=true và lọc theo bán kính', () => {
  const noGps = computeSearchRank({
    id: 't1',
    stats: { priorityScore: 80 },
    coords: null,
    rate: 200000,
    filters: { near: false },
  })
  assert.equal(noGps.X, 0.7 * 100 + 0.3 * 80)
  assert.equal(noGps.unknownDistance, false)

  const user = { lat: 21.015, lng: 105.825 }
  const tutor = { lat: 21.045, lng: 105.825 }
  const dist = haversineKm(user.lat, user.lng, tutor.lat, tutor.lng)
  const expectedA = 100 * Math.max(0, 1 - dist / 10)
  const withGps = computeSearchRank({
    id: 't2',
    stats: { priorityScore: 80 },
    coords: tutor,
    rate: 200000,
    filters: { near: true, lat: user.lat, lng: user.lng },
  })
  assert.ok(Math.abs(withGps.X - (0.7 * expectedA + 0.3 * 80)) < 1e-9)
  assert.equal(withGps.unknownDistance, false)

  const missingTutorCoords = computeSearchRank({
    id: 't3',
    stats: { priorityScore: 95 },
    coords: null,
    rate: 200000,
    filters: { near: true, lat: user.lat, lng: user.lng },
  })
  assert.equal(missingTutorCoords.unknownDistance, true)
  assert.equal(missingTutorCoords.X, -1)

  const outOfRadius = computeSearchRank({
    id: 't4',
    stats: { priorityScore: 95 },
    coords: tutor,
    rate: 200000,
    filters: { near: true, lat: user.lat, lng: user.lng, radius: 1 },
  })
  assert.equal(outOfRadius, null)
})

test('selectFeatured chọn 9 chính + 1 khám phá luân phiên theo ngày VN, loại D>0 và tự bù nhóm chính', () => {
  const primaries = Array.from({ length: 11 }, (_, i) => ({
    id: `p-${String(i).padStart(2, '0')}`,
    P: 90 - i,
    N: 5,
    D: 0,
  }))
  const discoveries = [
    { id: 'd-01', P: 65, N: 1, D: 0 },
    { id: 'd-02', P: 62, N: 2, D: 0 },
    { id: 'd-penalized', P: 69, N: 0, D: 5 },
  ]

  const day1 = selectFeatured([...primaries, ...discoveries], new Date('2026-01-01T02:00:00+07:00'))
  const day2 = selectFeatured([...primaries, ...discoveries], new Date('2026-01-02T02:00:00+07:00'))
  assert.equal(day1.length, 10)
  assert.equal(day1[9].id, 'd-01')
  assert.equal(day2[9].id, 'd-02')
  assert.equal(day1.some((c) => c.id === 'd-penalized'), false)

  const withoutDiscovery = selectFeatured(primaries)
  assert.equal(withoutDiscovery.length, 10)
  assert.equal(withoutDiscovery[9].id, 'p-09')
})

test('encodeCursor / decodeCursor hoạt động và từ chối cursor hỏng', () => {
  const token = encodeCursor({ offset: 12, asOf: '2026-12-18T00:00:00.000Z' })
  assert.deepEqual(decodeCursor(token), { offset: 12, asOf: '2026-12-18T00:00:00.000Z' })
  assert.throws(() => decodeCursor('not-valid-json!'), { status: 400 })
})

test('GET /api/tutors/featured chỉ trả gia sư hợp lệ UC8', async () => {
  const res = await request(app).get('/api/tutors/featured').expect(200)
  const ids = res.body.items.map((item) => item.id)

  assert.equal(ids.includes(tutorsSeed.activeHaNoiId), true)
  assert.equal(ids.includes(tutorsSeed.daNangId), true)
  assert.equal(ids.includes(tutorsSeed.legacyTutorId), true)
  assert.equal(ids.includes(tutorsSeed.pendingId), false)
  assert.equal(ids.includes(tutorsSeed.disabledId), false)
  assert.equal(ids.includes(tutorsSeed.lockedId), false)
})

test('GET /api/tutors lọc, sắp xếp, ưu tiên gần và phân trang bằng cursor chính xác', async () => {
  const noMatch = await request(app)
    .get('/api/tutors?subject=Toán&level=Lớp 12&maxPrice=250000')
    .expect(200)
  assert.equal(noMatch.body.total, 0)
  assert.deepEqual(noMatch.body.items, [])

  const daNang = await request(app).get('/api/tutors?location=Da Nang').expect(200)
  assert.deepEqual(daNang.body.items.map((item) => item.id), [tutorsSeed.daNangId])

  const freeText = await request(app).get('/api/tutors?q=Thay Minh').expect(200)
  assert.deepEqual(freeText.body.items.map((item) => item.id), [tutorsSeed.activeHaNoiId])

  const priceAsc = await request(app).get('/api/tutors?sort=price_asc').expect(200)
  assert.deepEqual(
    priceAsc.body.items.map((item) => item.id),
    [tutorsSeed.legacyTutorId, tutorsSeed.activeHaNoiId, tutorsSeed.daNangId],
  )

  const priceDesc = await request(app).get('/api/tutors?sort=price_desc').expect(200)
  assert.deepEqual(
    priceDesc.body.items.map((item) => item.id),
    [tutorsSeed.daNangId, tutorsSeed.activeHaNoiId, tutorsSeed.legacyTutorId],
  )

  const nearRes = await request(app)
    .get('/api/tutors?near=true&lat=21.015&lng=105.825')
    .expect(200)
  assert.equal(nearRes.body.items[0].id, tutorsSeed.activeHaNoiId)
  assert.equal(nearRes.body.items[0].distanceKm, 0)
  assert.equal(nearRes.body.items.at(-1).id, tutorsSeed.legacyTutorId)
  assert.equal(nearRes.body.items.at(-1).distanceKm, null)

  const distSort = await request(app)
    .get('/api/tutors?sort=distance&lat=21.0285&lng=105.8542&radius=5')
    .expect(200)
  assert.deepEqual(distSort.body.items.map((item) => item.id), [tutorsSeed.daNangId, tutorsSeed.activeHaNoiId])

  const page1 = await request(app).get('/api/tutors?limit=2').expect(200)
  assert.equal(page1.body.items.length, 2)
  assert.equal(page1.body.total, 3)
  assert.ok(page1.body.nextCursor)

  const page2 = await request(app)
    .get(`/api/tutors?limit=2&cursor=${encodeURIComponent(page1.body.nextCursor)}`)
    .expect(200)
  assert.equal(page2.body.items.length, 1)
  assert.equal(page2.body.nextCursor, null)

  const combinedIds = [...page1.body.items, ...page2.body.items].map((item) => item.id)
  assert.equal(new Set(combinedIds).size, 3)
})

test('GET /api/tutors trả 400 VALIDATION_ERROR khi tham số lọc sai', async () => {
  const invalidCases = [
    '/api/tutors?maxPrice=-1',
    '/api/tutors?minPrice=300000&maxPrice=200000',
    '/api/tutors?sort=invalid',
    '/api/tutors?sort=distance',
    '/api/tutors?radius=10',
    '/api/tutors?lat=999&lng=105',
    '/api/tutors?cursor=bad_cursor',
  ]

  for (const path of invalidCases) {
    const res = await request(app).get(path).expect(400)
    assert.equal(res.body.error.code, 'VALIDATION_ERROR', `Expected VALIDATION_ERROR for ${path}`)
  }
})

test('GET /api/tutors/:id trả hồ sơ công khai sạch dữ liệu riêng tư và 404 khi bị khóa/chưa duyệt', async () => {
  const res = await request(app).get(`/api/tutors/${tutorsSeed.activeHaNoiId}`).expect(200)
  const tutor = res.body

  assert.equal(tutor.id, tutorsSeed.activeHaNoiId)
  assert.equal(tutor.name, 'Thầy Minh Toán')
  assert.equal(tutor.location, 'Đống Đa, Hà Nội')
  assert.equal(tutor.ratingAvg, 4.8)
  assert.equal(tutor.ratingCount, 10)
  for (const key of ['positiveRate', 'criteriaSummary', 'priorityScore', 'weights']) assert.ok(!(key in tutor))
  assert.deepEqual(tutor.verifiedDocuments, ['degree'])

  const forbiddenFields = [
    'phone', 'email', 'address', 'birthYear', 'passwordHash',
    'tutorIncidents', 'documents', 'P', 'D', 'T', 'X', 'coordinates',
  ]
  for (const field of forbiddenFields) {
    assert.equal(Object.hasOwn(tutor, field), false, `Public profile must not expose ${field}`)
  }

  for (const hiddenId of [
    tutorsSeed.pendingId,
    tutorsSeed.disabledId,
    tutorsSeed.lockedId,
    'not-an-object-id',
    '507f1f77bcf86cd799439011',
  ]) {
    await request(app).get(`/api/tutors/${hiddenId}`).expect(404)
  }
})

test('Public reviews filter before pagination and support legacy stars', async () => {
  const tutorId = tutorsSeed.activeHaNoiId
  const base = { tutorId, parentId: tutorId, shareComment: true, commentModerationStatus: 'approved', comment: 'Dạy tốt', stars: 4 }
  await collection('reviews').insertMany([
    {}, { status: 'SCORED', scoreUnits: 270 }, { comment: '090 123 4567' }, { comment: 'a@b.vn' },
    { comment: '   ' }, { removed: true }, { shareComment: false }, { commentModerationStatus: 'pending' },
    { status: 'FEEDBACK_ONLY' }, { comment: 'Z a l o' },
  ].map((row, i) => ({ ...base, ...row, periodKey: String(i), createdAt: new Date(2026, 0, i + 1) })))
  const path = '/api/reviews/tutor/' + tutorId + '?limit=1'
  const { body } = await request(app).get(path).expect(200)
  assert.equal(body.total, 2)
  assert.deepEqual(Object.keys(body.items[0]).sort(), ['comment', 'commentVersion', 'parentName', 'publicId', 'rating', 'submittedAt'])
  assert.match(body.items[0].publicId, /^[a-f0-9]{64}$/)
  assert.match(body.items[0].parentName, /\*{3}$/)
  assert.equal(body.items[0].rating, 4.5)
  const next = await request(app).get(path).query({ cursor: body.nextCursor }).expect(200)
  assert.equal(next.body.items[0].rating, 4)
  assert.equal(next.body.nextCursor, null)
})
