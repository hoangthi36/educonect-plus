import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { collection } from '../src/services/domain.js'
import { computePostFeedScoreF, interleaveFeed, rankTutorPromoPosts } from '../src/services/posts.js'
import { hashPassword } from '../src/utils/password.js'

process.env.NODE_ENV = 'test'

const ORIGIN = 'http://127.0.0.1:5173'
const PASSWORD = 'MatKhauPostsUc7RatManh!123'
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
    get: (path) => agent.get('/api/posts' + path),
    post: (path, body) => agent.post('/api/posts' + path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body),
    patch: (path, body) => agent.patch('/api/posts' + path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body),
  }
}

before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const mongoUri = repl.getUri('educonect_uc7_posts_test')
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

test('UC7 xóa bản nháp: chỉ chủ bài, đúng phiên bản và không xóa bài công khai', async()=>{
  const email='draft-delete@example.test',otherEmail='other-draft-delete@example.test'
  for(const emailNormalized of [email,otherEmail])await User.create({ emailVerifiedAt: new Date(),name:'Phụ huynh kiểm thử',emailNormalized,passwordHash,role:'parent',profile:{location:'Hà Nội'}})
  const owner=await loginAgent(email),other=await loginAgent(otherEmail)
  const input={title:'Tìm gia sư môn Toán',content:'Cần ôn tập kiến thức môn Toán',subject:'Toán',level:'Lớp 9',location:'Hà Nội',fee:150000,saveAsDraft:true}
  const draft=(await owner.post('/',input).expect(201)).body.post
  const remove=async(actor,version)=>{
    const csrf=(await actor.agent.get('/api/auth/csrf')).body.csrfToken
    return actor.agent.delete('/api/posts/'+draft._id).set('Origin',ORIGIN).set('x-csrf-token',csrf).send({version})
  }
  assert.equal((await remove(other,1)).status,403)
  assert.equal((await remove(owner,2)).status,409)
  assert.equal((await remove(owner,1)).status,200)
  await owner.get('/'+draft._id).expect(404)
  const published=(await owner.post('/',{...input,saveAsDraft:false}).expect(201)).body.post
  const csrf=(await owner.agent.get('/api/auth/csrf')).body.csrfToken
  await owner.agent.delete('/api/posts/'+published._id).set('Origin',ORIGIN).set('x-csrf-token',csrf).send({version:1}).expect(409)
  await collection('posts').deleteMany({_id:{$in:[draft._id,published._id]}})
})

test('UC10.4 ranking bài đăng: công thức F = 0.6*P + 0.4*L, giới hạn 1 bài/gia sư trong top 10 và luân phiên bảng tin', () => {
  const nowMs = Date.UTC(2026, 11, 18, 12, 0, 0)
  const post42h = { _id: 'p-42h', authorId: 't1', firstPublishedAt: new Date(nowMs - 42 * 3600 * 1000) }
  const score42h = computePostFeedScoreF(post42h, { priorityScore: 91.07 }, nowMs)
  assert.equal(Math.round(score42h.L * 100) / 100, 75)
  assert.equal(Math.round(score42h.F * 100) / 100, 84.64)

  const postOld = { _id: 'p-old', authorId: 't1', firstPublishedAt: new Date(nowMs - 200 * 3600 * 1000) }
  const scoreOld = computePostFeedScoreF(postOld, { priorityScore: 80 }, nowMs)
  assert.equal(scoreOld.L, 0)
  assert.equal(scoreOld.F, 48)

  // 11 gia sư, gia sư #1 có 2 bài đạt P = 95 cao nhất -> bài thứ 2 bị đẩy sau vị trí 10
  const statsMap = new Map()
  const posts = []
  statsMap.set('tutor-1', { priorityScore: 95 })
  posts.push({ _id: 'a-top1', authorId: 'tutor-1', firstPublishedAt: new Date(nowMs) })
  posts.push({ _id: 'a-top2', authorId: 'tutor-1', firstPublishedAt: new Date(nowMs - 1000) })
  for (let i = 2; i <= 11; i += 1) {
    statsMap.set(`tutor-${i}`, { priorityScore: 90 - i })
    posts.push({ _id: `p-${i}`, authorId: `tutor-${i}`, firstPublishedAt: new Date(nowMs) })
  }

  const ranked = rankTutorPromoPosts(posts, statsMap, nowMs)
  assert.equal(ranked.length, 12)
  const top10Authors = new Set(ranked.slice(0, 10).map((p) => p.authorId))
  assert.equal(top10Authors.size, 10)
  assert.equal(ranked[0]._id, 'a-top1')
  assert.equal(ranked[10]._id, 'a-top2')

  const mixed = interleaveFeed(
    [{ _id: 'par-1' }, { _id: 'par-2' }, { _id: 'par-3' }],
    [{ _id: 'tut-1' }],
  )
  assert.deepEqual(mixed.map((x) => x._id), ['par-1', 'tut-1', 'par-2', 'par-3'])
})

test('UC7 /api/posts: đăng/sửa/đóng bài, C=79 vs C=80, chặn hasContact, UC8 gia sư, xếp hạng F, kết nối UC2 và phân trang', async () => {
  const parent1 = await User.create({ emailVerifiedAt: new Date(),
    name: 'Phụ huynh Trần Mai',
    emailNormalized: 'parent1-uc7@example.test',
    passwordHash,
    role: 'parent',
    profile: { location: 'Hà Nội' },
  })
  const parent2 = await User.create({ emailVerifiedAt: new Date(),
    name: 'Phụ huynh Lê Bảo',
    emailNormalized: 'parent2-uc7@example.test',
    passwordHash,
    role: 'parent',
    profile: { location: 'TP.HCM' },
  })
  const unverifiedTutor = await User.create({ emailVerifiedAt: new Date(),
    name: 'Gia sư Chưa Duyệt',
    emailNormalized: 'tutor-unverified-uc7@example.test',
    passwordHash,
    role: 'tutor',
    profile: { location: 'Hà Nội' },
  })
  const verifiedTutor = await User.create({ emailVerifiedAt: new Date(),
    name: 'Gia sư Phạm Đức',
    emailNormalized: 'tutor-verified-uc7@example.test',
    passwordHash,
    role: 'tutor',
    profile: {
      displayName: 'Thầy Phạm Đức',
      location: 'Hà Nội',
      offers: [{ subject: 'Toán', level: 'Lớp 12', fee: 220000, minutes: 90 }],
    },
  })
  await collection('verification').insertOne({
    _id: verifiedTutor.id,
    status: 'verified',
    name: verifiedTutor.name,
    profile: verifiedTutor.profile,
  })
  await collection('tutorStats').insertOne({
    _id: verifiedTutor.id,
    priorityScore: 91.07,
    ratingAvg: 4.8,
    ratingCount: 10,
  })

  const p1 = await loginAgent('parent1-uc7@example.test')
  const p2 = await loginAgent('parent2-uc7@example.test')
  const tUnverified = await loginAgent('tutor-unverified-uc7@example.test')
  const tVerified = await loginAgent('tutor-verified-uc7@example.test')

  // 1. Chặn hasContact khi tạo bài & từ chối gia sư chưa duyệt UC8
  await p1.post('/', {
    title: 'Tìm gia sư Toán lớp 9 gọi 0912345678',
    content: 'Cần học trực tiếp tại Cầu Giấy vào buổi tối.',
    subject: 'Toán',
    level: 'Lớp 9',
    location: 'Cầu Giấy, Hà Nội',
    fee: 200000,
  }).expect(400)

  await tUnverified.post('/', {
    title: 'Gia sư chưa duyệt đăng bài giới thiệu',
    content: 'Nhận dạy môn Toán ôn thi vào lớp 10.',
    subject: 'Toán',
    level: 'Lớp 9',
    location: 'Hà Nội',
    fee: 180000,
  }).expect(400)

  // 2. Ranh giới chỉ số tuân thủ C của phụ huynh: C = 80 vẫn published, C = 79 sang pending, hết hạn quay lại published
  const caseParentId = 'parent-penalty-case-1'
  await collection('moderationCases').insertOne({
    _id: caseParentId,
    incidentId: caseParentId,
    subjectAccountId: parent1.id,
    subjectRole: 'parent',
    decision: 'confirmed',
    penaltyPoints: 20,
    expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000),
  })

  const postAtC80 = (await p1.post('/', {
    title: 'Tìm gia sư Toán lớp 9 khu vực Cầu Giấy',
    content: 'Học sinh cần ôn chắc kiến thức nền tảng và luyện đề thi vào 10.',
    subject: 'Toán',
    level: 'Lớp 9',
    location: 'Cầu Giấy, Hà Nội',
    schedule: 'Tối thứ 2, 4, 6',
    fee: 200000,
  }).expect(201)).body
  assert.equal(postAtC80.post.status, 'published')
  assert.equal(postAtC80.requiresReview, false)

  await collection('moderationCases').updateOne({ _id: caseParentId }, { $set: { penaltyPoints: 21 } })

  const postAtC79 = (await p1.post('/', {
    title: 'Tìm gia sư Tiếng Anh lớp 9 gấp',
    content: 'Cần củng cố ngữ pháp và kỹ năng đọc hiểu cho học sinh lớp 9.',
    subject: 'Tiếng Anh',
    level: 'Lớp 9',
    location: 'Đống Đa, Hà Nội',
    fee: 210000,
  }).expect(201)).body
  assert.equal(postAtC79.post.status, 'pending')
  assert.equal(postAtC79.requiresReview, true)

  // Kiểm tra C=79: bài pending ẩn ở GET /api/posts nhưng hiện ở GET /api/posts/mine
  const mineP1 = await p1.get('/mine').expect(200)
  assert.equal(mineP1.body.complianceC, 79)
  assert.equal(mineP1.body.total, 2)

  // Hết hạn phạt -> C = 100 -> bài mới lại published
  await collection('moderationCases').updateOne(
    { _id: caseParentId },
    { $set: { expiresAt: new Date(Date.now() - 1000) } },
  )
  const postAfterExpiry = (await p1.post('/', {
    title: 'Tìm gia sư Vật lý lớp 10',
    content: 'Học trực tiếp 2 buổi mỗi tuần, giải bài tập nâng cao.',
    subject: 'Vật lý',
    level: 'Lớp 10',
    location: 'Thanh Xuân, Hà Nội',
    fee: 220000,
  }).expect(201)).body
  assert.equal(postAfterExpiry.post.status, 'published')

  // 3. Gia sư đã duyệt đăng bài tutor_promo thành công, giữ firstPublishedAt khi sửa, khóa version 409, chặn người khác 403
  const tutorPromo = (await tVerified.post('/', {
    title: 'Gia sư Toán lớp 12 ôn thi Đại học khu vực Hà Nội',
    content: 'Giảng dạy bám sát đề thi chuẩn, kiểm tra định kỳ mỗi 2 tuần.',
    subject: 'Toán',
    level: 'Lớp 12',
    location: 'Hai Bà Trưng, Hà Nội',
    schedule: 'Tối thứ 3, 5, 7',
    fee: 240000,
  }).expect(201)).body.post
  assert.equal(tutorPromo.status, 'published')
  assert.ok(tutorPromo.firstPublishedAt)

  await p2.patch(`/${tutorPromo._id}`, {
    version: tutorPromo.version,
    title: 'Sửa trộm bài của người khác',
  }).expect(403)

  await tVerified.patch(`/${tutorPromo._id}`, {
    version: tutorPromo.version,
    content: 'Liên hệ facebook cá nhân để hẹn lịch học ngay.',
  }).expect(400)

  const patchedTutorPromo = (await tVerified.patch(`/${tutorPromo._id}`, {
    version: tutorPromo.version,
    title: 'Gia sư Toán lớp 12 chuyên luyện thi (ưu đãi học thử)',
  }).expect(200)).body.post
  assert.equal(patchedTutorPromo.version, 2)
  assert.equal(patchedTutorPromo.firstPublishedAt, tutorPromo.firstPublishedAt)

  await tVerified.patch(`/${tutorPromo._id}`, {
    version: 1,
    title: 'Cố ghi đè với version cũ',
  }).expect(409)

  // Chặn tự sửa bài đang bị hidden
  const hiddenPostId = 'post-hidden-by-admin'
  await collection('posts').insertOne({
    _id: hiddenPostId,
    kind: 'parent_need',
    authorId: parent2.id,
    authorRole: 'parent',
    authorName: parent2.name,
    title: 'Bài nhu cầu đã bị Admin ẩn',
    content: 'Nội dung đang bị tạm ẩn để chờ xử lý.',
    subject: 'Toán',
    level: 'Lớp 8',
    location: 'Quận 1, TP.HCM',
    schedule: '',
    fee: 180000,
    status: 'hidden',
    deletedAt: null,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })
  await p2.patch(`/${hiddenPostId}`, { version: 1, title: 'Cố tự sửa khi đã bị ẩn' }).expect(409)

  // 4. Bảng tin công khai: lọc không dấu, ratingAvg/ratingCount cho gia sư, ẩn bài pending/hidden, phân trang cursor
  const publicAll = await request(app).get('/api/posts?limit=2').expect(200)
  assert.equal(publicAll.body.total, 3) // postAtC80, postAfterExpiry, tutorPromo (postAtC79 pending & hiddenPostId excluded)
  assert.equal(publicAll.body.items.length, 2)
  assert.ok(publicAll.body.nextCursor)
  const page2 = await request(app)
    .get(`/api/posts?limit=2&cursor=${encodeURIComponent(publicAll.body.nextCursor)}`)
    .expect(200)
  assert.equal(page2.body.items.length, 1)
  assert.equal(page2.body.nextCursor, null)

  const searchToan = await request(app).get('/api/posts?kind=tutor_promo&q=luyen%20thi&minFee=200000&maxFee=250000').expect(200)
  assert.equal(searchToan.body.total, 1)
  assert.equal(searchToan.body.items[0]._id, tutorPromo._id)
  assert.equal(searchToan.body.items[0].ratingAvg, 4.8)
  assert.equal(searchToan.body.items[0].ratingCount, 10)

  await request(app).get('/api/posts?minFee=300000&maxFee=100000').expect(400)
  await request(app).get('/api/posts?cursor=not-a-valid-cursor').expect(400)

  // 5. Kết nối UC2 trực tiếp từ bài đăng, chặn tự kết nối, và đóng bài không đóng lớp học đang chạy
  assert.equal(unverifiedTutor.role, 'tutor')
  await tVerified.post(`/${tutorPromo._id}/connect`, {
    requestId: 'req-self-1',
  }).expect(400)

  const connRes = await p1.post(`/${tutorPromo._id}/connect`, {
    requestId: 'req-from-post-1',
  }).expect(201)
  assert.equal(connRes.body.parentId, parent1.id)
  assert.equal(connRes.body.tutorId, verifiedTutor.id)

  const activeTeachId = 'teach-active-from-post'
  await collection('teachingRecords').insertOne({
    _id: activeTeachId,
    connectionId: connRes.body._id,
    tutorId: verifiedTutor.id,
    parentId: parent1.id,
    status: 'active',
    confirmedAt: new Date(),
  })

  const closedRes = await tVerified.post(`/${tutorPromo._id}/close`, {
    version: patchedTutorPromo.version,
  }).expect(200)
  assert.equal(closedRes.body.post.status, 'closed')

  const teachAfterClose = await collection('teachingRecords').findOne({ _id: activeTeachId })
  assert.equal(teachAfterClose.status, 'active')

  // Không thể kết nối từ bài đã đóng (409)
  await p2.post(`/${tutorPromo._id}/connect`, {
    requestId: randomUUID(),
  }).expect(409)

  // Không thể xem công khai bài đã đóng khi là khách (404), chủ bài vẫn xem được (200)
  await request(app).get(`/api/posts/${tutorPromo._id}`).expect(404)
  await tVerified.get(`/${tutorPromo._id}`).expect(200)
})
