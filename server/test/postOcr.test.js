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
const PASSWORD = 'MatKhauPostOcrRatManh!123'
const JPG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3])
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF')

let repl
let appDefault
let appWithAdapter
let ocrHandler = async () => ''
let passwordHash

async function loginAgent(targetApp, email) {
  const agent = request.agent(targetApp)
  let csrf = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken
  await agent
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', csrf)
    .send({ email, password: PASSWORD })
    .expect(200)
  csrf = (await agent.get('/api/auth/csrf').expect(200)).body.csrfToken
  return {
    get: (path) => agent.get(path),
    postJson: (path, body) => agent.post(path).set('Origin', ORIGIN).set('x-csrf-token', csrf).send(body),
    postBinary: (path, buf) => agent
      .post(path)
      .set('Origin', ORIGIN)
      .set('x-csrf-token', csrf)
      .set('Content-Type', 'application/octet-stream')
      .send(buf),
    del: (path) => agent.delete(path).set('Origin', ORIGIN).set('x-csrf-token', csrf),
  }
}

before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const mongoUri = repl.getUri('educonect_uc7_ocr_test')
  await connectDatabase(mongoUri)
  await User.syncIndexes()
  passwordHash = await hashPassword(PASSWORD)

  const baseConfig = {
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
  }

  appDefault = createApp({ config: baseConfig, serveClient: false })
  appWithAdapter = createApp({
    config: baseConfig,
    postOcrAdapter: {
      name: 'mock-ocr',
      extractText: (buffer, mime) => ocrHandler(buffer, mime),
    },
    serveClient: false,
  })
})

after(async () => {
  await disconnectDatabase()
  await repl?.stop()
})

test('UC7 Tác vụ 2: tải ảnh bài đăng, kiểm tra 4 nhánh OCR (pending_ocr, flagged, failed, clean), chặn ảnh chưa duyệt và hàng chờ Admin', async () => {
  await User.create({ emailVerifiedAt: new Date(),
    name: 'Phụ huynh Ảnh Một',
    emailNormalized: 'parent-img-1@example.test',
    passwordHash,
    role: 'parent',
    profile: { location: 'Hà Nội' },
  })
  await User.create({ emailVerifiedAt: new Date(),
    name: 'Phụ huynh Ảnh Hai',
    emailNormalized: 'parent-img-2@example.test',
    passwordHash,
    role: 'parent',
    profile: { location: 'Đà Nẵng' },
  })
  const postsAdmin = await User.create({ emailVerifiedAt: new Date(),
    name: 'Admin Duyệt Ảnh',
    emailNormalized: 'admin-img@example.test',
    passwordHash,
    role: 'admin',
    adminPermissions: ['posts'],
  })

  // --- Phần A: App mặc định (chưa cấu hình OCR ngoài -> pending_ocr an toàn) ---
  const ownerDefault = await loginAgent(appDefault, 'parent-img-1@example.test')
  const otherDefault = await loginAgent(appDefault, 'parent-img-2@example.test')
  const adminDefault = await loginAgent(appDefault, 'admin-img@example.test')

  const postDefault = (await ownerDefault.postJson('/api/posts', {
    title: 'Tìm gia sư Hóa học lớp 11 kèm ảnh minh họa',
    content: 'Cần ôn chuyên đề este và cân bằng phương trình hóa học.',
    subject: 'Hóa học',
    level: 'Lớp 11',
    location: 'Cầu Giấy, Hà Nội',
    fee: 200000,
  }).expect(201)).body.post

  // Từ chối PDF (400), từ chối người khác tải (403)
  await ownerDefault.postBinary(`/api/posts/${postDefault._id}/images`, PDF_BYTES).expect(400)
  await otherDefault.postBinary(`/api/posts/${postDefault._id}/images`, JPG_BYTES).expect(403)

  // Tải JPG không có OCR adapter -> pending_ocr
  const upPending = (await ownerDefault.postBinary(`/api/posts/${postDefault._id}/images?caption=De%20cuong`, JPG_BYTES).expect(201)).body
  assert.equal(upPending.image.ocrStatus, 'pending_ocr')
  assert.equal(upPending.post.pendingImageCount, 1)

  // Công khai không thấy ảnh pending_ocr và khách GET ảnh nhận 404
  const feedBeforeReview = await request(appDefault).get('/api/posts').expect(200)
  assert.equal(feedBeforeReview.body.items[0].images.length, 0)
  await request(appDefault).get(`/api/posts/${postDefault._id}/images/${upPending.image.imageId}`).expect(404)

  // Chủ bài và Admin quyền posts xem được ảnh pending_ocr (200)
  await ownerDefault.get(`/api/posts/${postDefault._id}/images/${upPending.image.imageId}`).expect(200)
  await adminDefault.get(`/api/posts/${postDefault._id}/images/${upPending.image.imageId}`).expect(200)

  // Hàng chờ Admin ?status=pending_images trả đúng bài này
  const queueRes = await adminDefault.get('/api/admin/posts?status=pending_images').expect(200)
  assert.equal(queueRes.body.items.length, 1)
  assert.equal(queueRes.body.items[0]._id, postDefault._id)

  // Admin duyệt ảnh sạch -> công khai & khách GET nhận 200
  const reviewedClean = (await adminDefault.postJson(
    `/api/admin/posts/${postDefault._id}/images/${upPending.image.imageId}/review`,
    { decision: 'clean', reason: 'Đã kiểm tra thủ công ảnh sạch' },
  ).expect(200)).body
  assert.equal(reviewedClean.image.ocrStatus, 'clean')
  assert.equal(reviewedClean.post.pendingImageCount, 0)

  const feedAfterReview = await request(appDefault).get('/api/posts').expect(200)
  assert.equal(feedAfterReview.body.items[0].images.length, 1)
  const imgBinaryRes = await request(appDefault).get(`/api/posts/${postDefault._id}/images/${upPending.image.imageId}`).expect(200)
  assert.equal(imgBinaryRes.headers['content-type'], 'image/jpeg')

  // --- Phần B: App tiêm adapter OCR kiểm tra flagged, failed, clean, retry-ocr, max 4 ảnh & delete ---
  const ownerAdapter = await loginAgent(appWithAdapter, 'parent-img-1@example.test')
  const adminAdapter = await loginAgent(appWithAdapter, 'admin-img@example.test')

  // Nhánh flagged (chữ trong ảnh chứa liên hệ)
  ocrHandler = async () => 'Nhắn Zalo 0912345678 để nhận lớp ngay'
  const upFlagged = (await ownerAdapter.postBinary(`/api/posts/${postDefault._id}/images`, PNG_BYTES).expect(201)).body
  assert.equal(upFlagged.image.ocrStatus, 'flagged')
  assert.ok(upFlagged.image.ocrTextSnippet.includes('Zalo'))
  await request(appWithAdapter).get(`/api/posts/${postDefault._id}/images/${upFlagged.image.imageId}`).expect(404)

  // Admin từ chối ảnh flagged -> rejected
  await adminAdapter.postJson(
    `/api/admin/posts/${postDefault._id}/images/${upFlagged.image.imageId}/review`,
    { decision: 'rejected', reason: 'Ảnh chứa số điện thoại và Zalo' },
  ).expect(200)
  await request(appWithAdapter).get(`/api/posts/${postDefault._id}/images/${upFlagged.image.imageId}`).expect(404)

  // Nhánh failed (adapter ném lỗi)
  ocrHandler = async () => {
    throw new Error('OCR worker timeout')
  }
  const upFailed = (await ownerAdapter.postBinary(`/api/posts/${postDefault._id}/images`, JPG_BYTES).expect(201)).body
  assert.equal(upFailed.image.ocrStatus, 'failed')
  assert.match(upFailed.image.ocrError, /OCR worker timeout/)
  await request(appWithAdapter).get(`/api/posts/${postDefault._id}/images/${upFailed.image.imageId}`).expect(404)

  // Admin chạy lại OCR khi engine hồi phục -> clean -> khách xem được
  ocrHandler = async () => 'Bảng điểm và giáo trình Toán lớp 11 chuẩn'
  const retried = (await adminAdapter.postJson(
    `/api/admin/posts/${postDefault._id}/images/${upFailed.image.imageId}/retry-ocr`,
    {},
  ).expect(200)).body
  assert.equal(retried.image.ocrStatus, 'clean')
  await request(appWithAdapter).get(`/api/posts/${postDefault._id}/images/${upFailed.image.imageId}`).expect(200)

  // Ảnh thứ 4 (clean ngay) và chặn ảnh thứ 5 (400)
  const upClean4 = (await ownerAdapter.postBinary(`/api/posts/${postDefault._id}/images`, PNG_BYTES).expect(201)).body
  assert.equal(upClean4.image.ocrStatus, 'clean')
  await ownerAdapter.postBinary(`/api/posts/${postDefault._id}/images`, JPG_BYTES).expect(400)

  // Chặn chú thích ảnh chứa liên hệ (400)
  await ownerAdapter.postBinary(`/api/posts/${postDefault._id}/images?caption=facebook.com/abc`, JPG_BYTES).expect(400)

  // Chủ bài xóa ảnh thứ 4 -> xóa cả trong postImages và metadata
  const deletedRes = (await ownerAdapter.del(`/api/posts/${postDefault._id}/images/${upClean4.image.imageId}`).expect(200)).body
  assert.equal(deletedRes.post.images.length, 3)
  assert.equal(await collection('postImages').findOne({ _id: upClean4.image.imageId }), null)

  // Kiểm tra adminAudit ghi nhận review_image & retry_ocr
  const audits = await collection('adminAudit')
    .find({ targetType: 'post', targetId: postDefault._id, actorId: postsAdmin.id })
    .toArray()
  const actions = new Set(audits.map((a) => a.action))
  assert.ok(actions.has('review_image'))
  assert.ok(actions.has('retry_ocr'))
})
