import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { MongoMemoryServer } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { hashPassword } from '../src/utils/password.js'

const ORIGIN = 'http://127.0.0.1:3000'
const PASSWORD = 'MatKhauRatManh!123'
const registration = { name: 'Kiểm thử OTP', email: 'otp@example.test', password: PASSWORD, role: 'parent' }
let mongo
let config
let app
let codes

async function post(agent, route, body) {
  const csrf = await agent.get('/api/auth/csrf').expect(200)
  return agent.post(`/api/auth/${route}`).set('Origin', ORIGIN).set('x-csrf-token', csrf.body.csrfToken).send(body)
}

async function pending(agent = request.agent(app)) {
  const response = await post(agent, 'register', registration)
  assert.equal(response.status, 202)
  return { agent, challenge: response.body }
}

before(async () => {
  mongo = await MongoMemoryServer.create()
  config = {
    nodeEnv: 'test', production: false, emailOtpEnabled: true, mongoUri: mongo.getUri('email_verification'),
    sessionSecret: 'otp-test-secret-longer-than-thirty-two-characters', appOrigin: ORIGIN,
    sessionTtlHours: 1, loginRateLimitMax: 100, registerRateLimitMax: 100, sessionCookieName: 'otp.sid',
  }
  await connectDatabase(config.mongoUri)
  await User.syncIndexes()
})

beforeEach(async () => {
  await User.deleteMany({})
  codes = []
  app = createApp({ config, serveClient: false, deliverOtp: async (email, code) => { codes.push({ email, code }) } })
})

after(async () => {
  await disconnectDatabase()
  await mongo?.stop()
})

test('registration delivers one OTP, stores only a digest, and cannot authenticate until verified', async () => {
  const { agent, challenge } = await pending()
  assert.equal(codes.length, 1)
  assert.equal(codes[0].email, registration.email)
  assert.match(codes[0].code, /^\d{6}$/)
  assert.equal(challenge.verificationRequired, true)
  assert.equal('code' in challenge || 'user' in challenge || 'passwordHash' in challenge, false)
  await agent.get('/api/auth/me').expect(401)
  const login = await post(agent, 'login', { email: registration.email, password: PASSWORD })
  assert.equal(login.status, 403)
  assert.equal(login.body.error.code, 'REGISTRATION_INCOMPLETE')
  assert.equal('challengeId' in login.body, false)
  assert.equal(codes.length, 1, 'login never sends an OTP')
  const resumed = await post(agent, 'register', registration)
  assert.equal(resumed.status, 202)
  assert.equal(resumed.body.challengeId, challenge.challengeId)
  assert.equal(codes.length, 1, 'registration retry during cooldown reuses the existing challenge')
  await agent.get('/api/auth/me').expect(401)
  const stored = await User.findOne({}).select('+emailVerification')
  assert.equal(stored.emailVerifiedAt, undefined)
  assert.equal(stored.registrationPending, true)
  assert.notEqual(stored.emailVerification.digest, codes[0].code)
  assert.equal(JSON.stringify(stored).includes(`"${codes[0].code}"`), false)
  assert.equal((await post(agent, 'verify-email', { challengeId: challenge.challengeId, code: codes[0].code })).status, 200)
  await agent.get('/api/auth/me').expect(401)
  const success = await post(agent, 'login', { email: registration.email, password: PASSWORD })
  assert.equal(success.status, 200)
  assert.equal(success.body.user.emailVerified, true)
  assert.equal('emailVerification' in success.body.user, false)
  await agent.get('/api/auth/me').expect(200)
  const verified = await User.findOne({}).select('+emailVerification')
  assert.ok(verified.emailVerifiedAt)
  assert.equal(verified.registrationPending, false)
  assert.equal(verified.emailVerification, undefined)
  assert.equal((await post(agent, 'verify-email', { challengeId: challenge.challengeId, code: codes[0].code })).status, 400)
  const withoutMail = request.agent(createApp({ config, serveClient: false }))
  assert.equal((await post(withoutMail, 'login', { email: registration.email, password: PASSWORD })).status, 200)
  await withoutMail.get('/api/auth/me').expect(200)
  assert.equal(codes.length, 1, 'subsequent logins only require email and password')
})

test('five wrong attempts lock the code; malformed challenges and expired codes fail', async () => {
  const { agent, challenge } = await pending()
  const code = codes[0].code === '000000' ? '000001' : '000000'
  assert.equal((await post(agent, 'verify-email', { challengeId: {}, code })).status, 400)
  assert.equal((await post(agent, 'verify-email', { challengeId: challenge.challengeId, code: 123456 })).status, 400)
  for (let i = 0; i < 5; i++) {
    const wrong = await post(agent, 'verify-email', { challengeId: challenge.challengeId, code })
    assert.equal(wrong.status, 400)
    assert.equal(wrong.body.error.code, 'INVALID_OTP')
  }
  assert.equal((await post(agent, 'verify-email', { challengeId: challenge.challengeId, code: codes[0].code })).status, 400)
  const stored = await User.findOne({}).select('+emailVerification')
  assert.equal(stored.emailVerification.attempts, 5)
  await User.updateOne({}, { $set: { 'emailVerification.attempts': 0, 'emailVerification.expiresAt': new Date(0) } })
  assert.equal((await post(agent, 'verify-email', { challengeId: challenge.challengeId, code: codes[0].code })).status, 400)
})

test('resend enforces cooldown and invalidates the old challenge; concurrent verification is single-use', async () => {
  const { agent, challenge } = await pending()
  const early = await post(agent, 'resend-verification', { challengeId: challenge.challengeId })
  assert.equal(early.status, 429)
  assert.equal(early.body.error.code, 'OTP_COOLDOWN')
  assert.equal(codes.length, 1)
  await User.updateOne({}, { $set: { 'emailVerification.resendAt': new Date(0) } })
  const [first, second] = await Promise.all([
    post(agent, 'resend-verification', { challengeId: challenge.challengeId }),
    post(agent, 'resend-verification', { challengeId: challenge.challengeId }),
  ])
  assert.equal([first, second].filter(result => result.status === 202).length, 1)
  assert.equal(codes.length, 2)
  const next = [first, second].find(result => result.status === 202).body
  assert.notEqual(next.challengeId, challenge.challengeId)
  assert.equal((await post(agent, 'verify-email', { challengeId: challenge.challengeId, code: codes[0].code })).status, 400)
  const body = { challengeId: next.challengeId, code: codes[1].code }
  const results = await Promise.all([post(agent, 'verify-email', body), post(agent, 'verify-email', body)])
  assert.deepEqual(results.map(result => result.status).sort(), [200, 400])
})

test('legacy accounts log in with password only; only unfinished new registrations are blocked', async () => {
  const user = await User.create({ name: 'Tài khoản cũ', emailNormalized: registration.email,
    passwordHash: await hashPassword(PASSWORD), role: 'tutor' })
  const agent = request.agent(app)
  assert.equal((await post(agent, 'login', { email: registration.email, password: 'WrongPassword!123' })).status, 401)
  assert.equal(codes.length, 0)
  const loggedIn = await post(agent, 'login', { email: registration.email, password: PASSWORD })
  assert.equal(loggedIn.status, 200)
  assert.equal('challengeId' in loggedIn.body, false)
  assert.equal(loggedIn.body.user.emailVerified, false)
  assert.equal(codes.length, 0)
  assert.equal((await post(agent, 'login', { email: registration.email, password: PASSWORD })).status, 200)
  await agent.get('/api/auth/me').expect(200)
  await User.updateOne({ _id: user.id }, { $unset: { emailVerifiedAt: '' } })
  await agent.get('/api/auth/me').expect(200)
  assert.equal(codes.length, 0)
  await User.updateOne({ _id: user.id }, { $set: { registrationPending: true } })
  const invalidSession = await agent.get('/api/auth/me').expect(401)
  assert.equal(invalidSession.body.error.code, 'REGISTRATION_INCOMPLETE')
})

test('missing Gmail configuration fails closed before creating a user; delivery failures allow safe retry', async () => {
  const unavailable = request.agent(createApp({ config, serveClient: false }))
  const result = await post(unavailable, 'register', registration)
  assert.equal(result.status, 503)
  assert.equal(result.body.error.code, 'MAIL_UNAVAILABLE')
  assert.equal(await User.countDocuments(), 0)
  const broken = request.agent(createApp({ config, serveClient: false, deliverOtp: async () => { throw new Error('SMTP fixture') } }))
  const failure = await post(broken, 'register', registration)
  assert.equal(failure.status, 503)
  assert.equal(failure.body.error.code, 'MAIL_SEND_FAILED')
  const stored = await User.findOne({}).select('+emailVerification')
  assert.equal(stored.emailVerifiedAt, undefined)
  assert.equal(stored.emailVerification.digest, undefined)
  const takeover = await post(request.agent(app), 'register', { ...registration, password: 'AttackerPassword!123' })
  assert.equal(takeover.status, 409)
  const { challenge } = await pending()
  assert.ok(challenge.challengeId)
  assert.equal(await User.countDocuments(), 1)
})

test('blocked accounts and unknown challenges cannot verify or resend', async () => {
  const { agent, challenge } = await pending()
  await User.updateOne({}, { $set: { accountStatus: 'disabled', 'emailVerification.resendAt': new Date(0) } })
  assert.equal((await post(agent, 'verify-email', { challengeId: challenge.challengeId, code: codes[0].code })).status, 400)
  assert.equal((await post(agent, 'resend-verification', { challengeId: challenge.challengeId })).status, 400)
  assert.equal((await post(agent, 'resend-verification', { challengeId: 'a'.repeat(43) })).status, 400)
})

test('verification requires CSRF and the configured Origin, and limits requests per IP', async () => {
  const { agent, challenge } = await pending()
  const body = { challengeId: challenge.challengeId, code: codes[0].code }
  await agent.post('/api/auth/verify-email').set('Origin', ORIGIN).send(body).expect(403)
  const csrf = await agent.get('/api/auth/csrf')
  await agent.post('/api/auth/verify-email').set('Origin', 'https://evil.example')
    .set('x-csrf-token', csrf.body.csrfToken).send(body).expect(403)
  let limited
  for (let i = 0; i < 31; i++) {
    limited = await post(agent, 'verify-email', { challengeId: 'a'.repeat(43), code: '000000' })
  }
  assert.equal(limited.status, 429)
  assert.equal(limited.body.error.code, 'RATE_LIMITED')
})

test('password recovery through an email link also verifies the address and clears any pending OTP', async () => {
  const { agent, challenge } = await pending()
  let resetToken
  const recovery = request.agent(createApp({ config, serveClient: false,
    deliverReset: async (_email, link) => { resetToken = link.split('#')[1] } }))
  assert.equal((await post(recovery, 'recovery', { email: registration.email })).status, 202)
  assert.equal((await post(recovery, 'reset', { token: resetToken, password: PASSWORD + 'new' })).status, 204)
  assert.equal((await post(agent, 'verify-email', { challengeId: challenge.challengeId, code: codes[0].code })).status, 400)
  const stored = await User.findOne({}).select('+emailVerification')
  assert.ok(stored.emailVerifiedAt)
  assert.equal(stored.registrationPending, false)
  assert.equal(stored.emailVerification, undefined)
})
