import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { MongoMemoryServer } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { hashPassword, verifyPassword } from '../src/utils/password.js'

process.env.NODE_ENV = 'test'

const ORIGIN = 'http://127.0.0.1:3000'
const PASSWORD = 'MatKhauRatManh!123'
let mongoServer
let app
let config
const otpCodes = new Map()

async function csrf(agent) {
  const response = await agent.get('/api/auth/csrf').expect(200)
  return response.body.csrfToken
}

async function register(agent, input, expectedStatus = 202) {
  const token = await csrf(agent)
  const response = await agent
    .post('/api/auth/register')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', token)
    .send(input)
    .expect(expectedStatus)
  if (expectedStatus === 202) {
    await agent.post('/api/auth/verify-email').set('Origin', ORIGIN).set('x-csrf-token', token)
      .send({ challengeId: response.body.challengeId, code: otpCodes.get(response.body.email) }).expect(200)
  }
  return response
}

async function login(agent, email, password = PASSWORD, expectedStatus = 200) {
  const token = await csrf(agent)
  return agent
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', token)
    .send({ email, password })
    .expect(expectedStatus)
}

before(async () => {
  mongoServer = await MongoMemoryServer.create()
  const mongoUri = mongoServer.getUri('educonect_test')
  config = {
    nodeEnv: 'test',
    production: false,
    port: 3000,
    mongoUri,
    sessionSecret: 'test-secret-that-is-longer-than-thirty-two-characters',
    appOrigin: ORIGIN,
    sessionTtlHours: 8,
    loginRateLimitMax: 2,
    registerRateLimitMax: 20,
    sessionCookieName: 'educonect.sid',
  }
  await connectDatabase(mongoUri)
  await User.syncIndexes()
  app = createApp({ config, serveClient: false, deliverOtp: async (email, code) => { otpCodes.set(email, code) } })
})

after(async () => {
  await disconnectDatabase()
  await mongoServer?.stop()
})

test('health, readiness và API 404 có shape an toàn', async () => {
  const health = await request(app).get('/api/health').expect(200, { status: 'ok' })
  assert.equal(health.headers['cache-control'], 'private, no-store')
  await request(app).get('/api/ready').expect(200, { status: 'ready' })
  const missing = await request(app).get('/api/unknown').expect(404)
  assert.equal(missing.body.error.code, 'API_NOT_FOUND')
})

test('đăng ký chỉ nhận parent/tutor, reject field nhạy cảm, hash mật khẩu và email trùng', async () => {
  const agent = request.agent(app)

  const injected = await register(agent, {
    name: 'Phụ huynh Một',
    email: 'parent@example.com',
    password: PASSWORD,
    role: 'parent',
    credits: 999,
    isVerified: true,
  }, 400)
  assert.equal(injected.body.error.code, 'VALIDATION_ERROR')
  assert.equal(await User.countDocuments(), 0)

  const created = await register(agent, {
    name: 'Phụ huynh Một',
    email: 'Parent@Example.com',
    password: PASSWORD,
    role: 'parent',
  })
  assert.equal(created.body.verificationRequired, true)
  assert.equal(created.body.email, 'parent@example.com')
  assert.equal('user' in created.body, false)

  const stored = await User.findOne({ emailNormalized: 'parent@example.com' }).select('+passwordHash')
  assert.notEqual(stored.passwordHash, PASSWORD)
  assert.equal(await verifyPassword(stored.passwordHash, PASSWORD), true)
  assert.ok(stored.emailVerifiedAt)

  await register(agent, {
    name: 'Trùng Email',
    email: 'parent@example.com',
    password: PASSWORD,
    role: 'parent',
  }, 409)

  const adminAttempt = await register(agent, {
    name: 'Admin Public',
    email: 'public-admin@example.com',
    password: PASSWORD,
    role: 'admin',
  }, 400)
  assert.equal(adminAttempt.body.error.fields.role.includes('phụ huynh'), true)
})

test('CSRF và Origin bảo vệ request thay đổi', async () => {
  const agent = request.agent(app)
  const token = await csrf(agent)

  await agent
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: 'parent@example.com', password: PASSWORD })
    .expect(403)

  await agent
    .post('/api/auth/login')
    .set('Origin', 'https://evil.invalid')
    .set('x-csrf-token', token)
    .send({ email: 'parent@example.com', password: PASSWORD })
    .expect(403)
})

test('login rotate session, refresh giữ phiên, profile owner-only, RBAC và logout hủy phiên', async () => {
  const agent = request.agent(app)
  const preAuth = await agent.get('/api/auth/csrf').expect(200)
  const preAuthCookie = preAuth.headers['set-cookie'][0].split(';')[0]

  await agent
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', preAuth.body.csrfToken)
    .send({ email: 'parent@example.com', password: 'SaiMatKhau!123' })
    .expect(401)

  const loggedIn = await agent
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', preAuth.body.csrfToken)
    .send({ email: 'parent@example.com', password: PASSWORD })
    .expect(200)

  const loginCookie = loggedIn.headers['set-cookie'][0].split(';')[0]
  assert.notEqual(loginCookie, preAuthCookie)
  assert.match(loggedIn.headers['set-cookie'][0], /HttpOnly/i)
  assert.match(loggedIn.headers['set-cookie'][0], /SameSite=Lax/i)

  const restartedApp = createApp({ config, serveClient: false })
  const restored = await request(restartedApp)
    .get('/api/auth/me')
    .set('Cookie', loginCookie)
    .expect(200)
  assert.equal(restored.body.user.role, 'parent')

  await agent.get('/api/admin/summary').expect(403)

  const profileCsrf = await csrf(agent)
  const forbiddenPatch = await agent
    .patch('/api/me/profile')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', profileCsrf)
    .send({ role: 'admin', accountStatus: 'active', credits: 2 })
    .expect(400)
  assert.equal(forbiddenPatch.body.error.code, 'VALIDATION_ERROR')

  const updated = await agent
    .patch('/api/me/profile')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', profileCsrf)
    .send({ name: 'Phụ huynh Đã Sửa', location: 'Hà Nội', phone: 'Thông tin riêng tư' })
    .expect(200)
  assert.equal(updated.body.user.name, 'Phụ huynh Đã Sửa')
  assert.equal(updated.body.user.profile.location, 'Hà Nội')
  assert.equal(updated.body.user.role, 'parent')

  const logoutCsrf = await csrf(agent)
  await agent
    .post('/api/auth/logout')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', logoutCsrf)
    .expect(204)
  await agent.get('/api/auth/me').expect(401)
})

test('tutor sai quyền admin; admin CLI-style có quyền summary', async () => {
  const tutorAgent = request.agent(app)
  await register(tutorAgent, {
    name: 'Gia sư Thật',
    email: 'tutor@example.com',
    password: PASSWORD,
    role: 'tutor',
  })
  await login(tutorAgent, 'tutor@example.com')
  await tutorAgent.get('/api/admin/summary').expect(403)

  const tutorProfileCsrf = await csrf(tutorAgent)
  const tutorProfile = await tutorAgent
    .patch('/api/me/profile')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', tutorProfileCsrf)
    .send({ sessionFee: 150000, sessionDurationMinutes: 90 })
    .expect(200)
  assert.equal(tutorProfile.body.user.profile.sessionFee, 150000)
  assert.equal(tutorProfile.body.user.profile.sessionDurationMinutes, 90)

  const persistedTutor = await User.findOne({ emailNormalized: 'tutor@example.com' })
  assert.equal(persistedTutor.profile.sessionFee, 150000)
  assert.equal(persistedTutor.profile.sessionDurationMinutes, 90)

  await tutorAgent
    .patch('/api/me/profile')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', tutorProfileCsrf)
    .send({ sessionFee: 149999, sessionDurationMinutes: 90 })
    .expect(400)

  const parentAgent = request.agent(app)
  await register(parentAgent, {
    name: 'Phụ huynh Kiểm tra Phí',
    email: 'fee-parent@example.com',
    password: PASSWORD,
    role: 'parent',
  })
  await login(parentAgent, 'fee-parent@example.com')
  const parentProfileCsrf = await csrf(parentAgent)
  await parentAgent
    .patch('/api/me/profile')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', parentProfileCsrf)
    .send({ sessionFee: 150000, sessionDurationMinutes: 90 })
    .expect(400)

  await User.create({ emailVerifiedAt: new Date(),
    name: 'Quản trị Test',
    emailNormalized: 'admin@example.com',
    passwordHash: await hashPassword(PASSWORD),
    role: 'admin',
    adminPermissions: ['accounts'],
  })
  const adminAgent = request.agent(app)
  await login(adminAgent, 'admin@example.com')
  const summary = await adminAgent.get('/api/admin/summary').expect(200)
  assert.equal(summary.body.users.parent, 2)
  assert.equal(summary.body.users.tutor, 1)
  assert.equal(summary.body.users.admin, 1)
})

test('giới hạn thử đăng nhập theo IP và email', async () => {
  const agent = request.agent(app)
  const token = await csrf(agent)
  const attempt = () => agent
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .set('x-csrf-token', token)
    .send({ email: 'rate-limit@example.com', password: PASSWORD })

  await attempt().expect(401)
  await attempt().expect(401)
  const limited = await attempt().expect(429)
  assert.equal(limited.body.error.code, 'RATE_LIMITED')
})

test('legacy role, concurrent addition, separate profiles, session role and no Admin escalation', async () => {
  const agent = request.agent(app)
  const email = 'dual@example.test'
  await User.collection.insertOne({ emailVerifiedAt: new Date(), role: 'parent', name: 'Dual', emailNormalized: email,
    passwordHash: await hashPassword(PASSWORD), accountStatus: 'active', profile: { location: 'A' } })
  await login(agent, email)
  const token = await csrf(agent)
  const call = (path, data) => agent.post('/api/me/profile/' + path).set('Origin', ORIGIN).set('x-csrf-token', token).send(data)
  await call('switch', { role: 'admin' }).expect(403)
  await call('switch', { role: 'tutor' }).expect(403)
  const add = { role: 'tutor', profile: { location: 'B', offers: [{ subject: 'Toán', level: '12', fee: 350000, minutes: 90 }] } }
  await call('roles', { ...add, profile: { ...add.profile, verificationStatus: 'verified' } }).expect(400)
  const results = await Promise.all([call('roles', add), call('roles', add)])
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409])
  await call('switch', { role: 'tutor' }).expect(200)
  const current = (await agent.get('/api/auth/me').expect(200)).body.user
  assert.equal(current.role, 'tutor')
  assert.equal(current.profile.offers[0].fee, 350000)
  await agent.patch('/api/me/profile').set('Origin', ORIGIN).set('x-csrf-token', token).send({ location: 'C' }).expect(200)
  await agent.get('/api/admin/summary').expect(403)
  assert.equal((await call('switch', { role: 'parent' })).body.user.profile.location, 'A')
  assert.equal((await call('switch', { role: 'tutor' })).body.user.profile.location, 'C')
  await agent.get('/api/me/profile').set('x-active-role', 'parent').expect(409)
})

test('UC1: recovery is unavailable without delivery, single use with delivery invalidates prior sessions', async () => {
  const email = 'recovery@example.test'
  const agent = request.agent(app)
  await register(agent, { email, password: PASSWORD, name: 'Recovery', role: 'parent' })
  await login(agent, email)
  const call = async (client, path, data) => {
    const token = await csrf(client)
    return client.post('/api/auth/' + path).set('Origin', ORIGIN).set('x-csrf-token', token).send(data)
  }
  assert.equal((await call(agent, 'recovery', { email })).status, 503)
  let reset
  const delivery = request.agent(createApp({ config, deliverReset: async (_email, link) => { reset = link.split('#')[1] } }))
  const response = await call(delivery, 'recovery', { email })
  assert.equal(response.status, 202)
  assert.deepEqual(response.body, { accepted: true })
  const payload = { password: PASSWORD + '2', token: reset }
  assert.equal((await call(delivery, 'reset', payload)).status, 204)
  assert.equal((await call(delivery, 'reset', payload)).status, 400)
  await agent.get('/api/auth/me').expect(401)
  await login(delivery, email, payload.password)
})
