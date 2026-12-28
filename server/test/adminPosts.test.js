import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { collection } from '../src/services/domain.js'
import { hashPassword } from '../src/utils/password.js'

process.env.NODE_ENV = 'test'

const ORIGIN = 'http://127.0.0.1:5173'
const PASSWORD = 'MatKhauPostsRatManh!123'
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
    del: (path, body) => agent.delete('/api/admin' + path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body),
  }
}

before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const mongoUri = repl.getUri('educonect_admin_posts_test')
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

test('UC7 Admin /api/admin/posts: kiểm tra quyền, tác giả, lọc liên hệ, sửa giữ firstPublishedAt, xóa mềm & khôi phục', async () => {
  await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Không Quyền Posts',
    emailNormalized: 'no-posts@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['accounts'],
  })
  const postsAdmin = await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Bài Đăng',
    emailNormalized: 'posts-admin@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['posts'],
  })
  const parent = await User.create({ emailVerifiedAt: new Date(),
    name: 'Phụ huynh Đỗ Lan',
    emailNormalized: 'parent-post@example.test',
    passwordHash,
    role: 'parent',
    profile: { location: 'Đà Nẵng' },
  })
  const tutor = await User.create({ emailVerifiedAt: new Date(),
    name: 'Gia sư Trần Minh',
    emailNormalized: 'tutor-post@example.test',
    passwordHash,
    role: 'tutor',
    profile: { location: 'Hà Nội', offers: [{ subject: 'Toán', level: 'Lớp 9', fee: 200000, minutes: 90 }] },
  })

  const noPerm = await loginAgent('no-posts@example.test')
  await noPerm.get('/posts').expect(403)

  const admin = await loginAgent('posts-admin@example.test')

  // Tạo bài phụ huynh hợp lệ -> lưu đúng authorId (không phải adminId) và có firstPublishedAt
  const createdParent = await admin.post('/posts', {
    kind: 'parent_need',
    authorId: parent.id,
    title: 'Tìm gia sư Toán lớp 7 tại Hải Châu',
    content: 'Học sinh cần kèm toán đại số và hình học hai buổi mỗi tuần.',
    subject: 'Toán',
    level: 'Lớp 7',
    location: 'Đà Nẵng',
    schedule: 'Tối Thứ 3, 5',
    fee: 200000,
  }).expect(201)

  const post = createdParent.body.post
  assert.equal(post.authorId, parent.id)
  assert.equal(post.createdByAdminId, postsAdmin.id)
  assert.equal(post.status, 'published')
  assert.equal(post.version, 1)
  assert.ok(post.firstPublishedAt)

  // Gia sư chưa duyệt verification -> từ chối tạo bài tutor_promo
  await admin.post('/posts', {
    kind: 'tutor_promo',
    authorId: tutor.id,
    title: 'Nhận dạy Toán lớp 9 ôn thi vào 10',
    content: 'Kèm sát lộ trình căn bản và luyện đề theo năng lực.',
    subject: 'Toán',
    level: 'Lớp 9',
    location: 'Hà Nội',
  }).expect(400)

  // Duyệt verification cho gia sư rồi tạo lại thành công
  await collection('verification').insertOne({
    _id: tutor.id,
    name: tutor.name,
    profile: tutor.profile.toObject(),
    status: 'verified',
    version: 1,
    submittedAt: new Date(),
    documents: [],
  })
  await admin.post('/posts', {
    kind: 'tutor_promo',
    authorId: tutor.id,
    title: 'Nhận dạy Toán lớp 9 ôn thi vào 10',
    content: 'Kèm sát lộ trình căn bản và luyện đề theo năng lực.',
    subject: 'Toán',
    level: 'Lớp 9',
    location: 'Hà Nội',
    status: 'pending',
  }).expect(201)

  // Chặn thông tin liên hệ
  const contactErr = await admin.post('/posts', {
    kind: 'parent_need',
    authorId: parent.id,
    title: 'Tìm gia sư Toán lớp 8',
    content: 'Liên hệ zalo 0912345678 để trao đổi lịch học trực tiếp.',
    subject: 'Toán',
    level: 'Lớp 8',
    location: 'Hà Nội',
  }).expect(400)
  assert.equal(contactErr.body.error.code, 'VALIDATION_ERROR')

  // Lọc kind, không dấu Da Nang, status
  const daNangList = await admin.get('/posts?kind=parent_need&location=Da Nang').expect(200)
  assert.equal(daNangList.body.total, 1)
  assert.equal(daNangList.body.items[0]._id, post._id)

  // Sửa bài giữ nguyên firstPublishedAt, tăng version, version cũ trả 409
  const updated = await admin.patch(`/posts/${post._id}`, {
    version: 1,
    title: 'Tìm gia sư Toán lớp 7 tại Hải Châu (cập nhật)',
  }).expect(200)
  assert.equal(updated.body.post.version, 2)
  assert.equal(updated.body.post.firstPublishedAt, post.firstPublishedAt)

  await admin.patch(`/posts/${post._id}`, {
    version: 1,
    title: 'Sửa bằng phiên bản cũ',
  }).expect(409)

  // Ẩn bài bắt buộc có lý do
  await admin.patch(`/posts/${post._id}`, { version: 2, status: 'hidden' }).expect(400)
  const hidden = await admin.patch(`/posts/${post._id}`, {
    version: 2,
    status: 'hidden',
    reason: 'Nội dung cần rà soát lại mức phí',
  }).expect(200)
  assert.equal(hidden.body.post.status, 'hidden')
  assert.equal(hidden.body.post.version, 3)

  // Tạo connection gắn postId để kiểm tra xóa mềm không làm đổi connection
  await collection('connections').insertOne({
    _id: 'conn-from-post',
    parentId: parent.id,
    tutorId: tutor.id,
    postId: post._id,
    status: 'chat',
    version: 1,
  })

  // Xóa mềm
  const deleted = await admin.del(`/posts/${post._id}`, {
    version: 3,
    reason: 'Phụ huynh đề nghị gỡ bài',
  }).expect(200)
  assert.ok(deleted.body.post.deletedAt)
  assert.equal(deleted.body.post.version, 4)

  const activeList = await admin.get('/posts?kind=parent_need').expect(200)
  assert.equal(activeList.body.total, 0)
  const deletedList = await admin.get('/posts?kind=parent_need&status=deleted').expect(200)
  assert.equal(deletedList.body.total, 1)

  const connAfterDelete = await collection('connections').findOne({ _id: 'conn-from-post' })
  assert.equal(connAfterDelete.status, 'chat')

  // Khôi phục giữ nguyên firstPublishedAt và khôi phục status trước xóa ('hidden')
  const restored = await admin.post(`/posts/${post._id}/restore`, {
    version: 4,
    reason: 'Khôi phục để đối chiếu lịch sử',
  }).expect(200)
  assert.equal(restored.body.post.deletedAt, null)
  assert.equal(restored.body.post.status, 'hidden')
  assert.equal(restored.body.post.firstPublishedAt, post.firstPublishedAt)

  const audits = await collection('adminAudit').find({ targetType: 'post', targetId: post._id }).toArray()
  assert.deepEqual(
    audits.map((entry) => entry.action),
    ['create', 'update', 'status:hidden', 'soft_delete', 'restore'],
  )
})
