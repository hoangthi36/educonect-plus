import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { MongoMemoryServer } from 'mongodb-memory-server'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { hashPassword } from '../src/utils/password.js'

const ORIGIN = 'http://127.0.0.1:3000'
const PASSWORD = 'MatKhauThuNghiem!123'
const registration = { name: 'Thử deploy', email: 'deploy@example.test', password: PASSWORD, role: 'parent' }
const credentials = { email: registration.email, password: PASSWORD }
let mongo
let config

async function post(agent, route, body) {
  const csrf = await agent.get('/api/auth/csrf').expect(200)
  return agent.post('/api/auth/' + route).set('Origin', ORIGIN).set('x-csrf-token', csrf.body.csrfToken).send(body)
}

before(async () => {
  mongo = await MongoMemoryServer.create()
  config = { nodeEnv: 'test', production: false, appOrigin: ORIGIN,
    sessionSecret: 'no-otp-test-secret-longer-than-thirty-two-characters',
    sessionTtlHours: 1, loginRateLimitMax: 100, registerRateLimitMax: 100, sessionCookieName: 'no-otp.sid' }
  await connectDatabase(mongo.getUri('registration_without_otp'))
  await User.syncIndexes()
})

beforeEach(async () => { await User.deleteMany({}) })
after(async () => { await disconnectDatabase(); await mongo?.stop() })

test('default registration accepts a test email without delivery, then logs in with password', async () => {
  let delivered = 0
  const agent = request.agent(createApp({ config, serveClient: false, deliverOtp: async () => { delivered++ } }))
  const response = await post(agent, 'register', registration)
  assert.equal(response.status, 201)
  assert.equal(response.body.user.email, registration.email)
  assert.equal(response.body.user.emailVerified, false)
  assert.equal('verificationRequired' in response.body || 'challengeId' in response.body, false)
  await agent.get('/api/auth/me').expect(401)
  const stored = await User.findOne({}).select('+emailVerification')
  assert.equal(stored.registrationPending, false)
  assert.equal(stored.emailVerifiedAt, undefined)
  assert.equal(stored.emailVerification, undefined)
  assert.equal((await post(agent, 'login', { email: registration.email, password: 'wrong-password' })).status, 401)
  assert.equal((await post(agent, 'login', credentials)).status, 200)
  await agent.get('/api/auth/me').expect(200)
  await agent.get('/api/admin/summary').expect(403)
  assert.equal(delivered, 0)
  assert.equal((await post(agent, 'register', { ...registration, password: PASSWORD + 'changed' })).status, 409)
})

test('OTP endpoints are inactive and email recovery remains unavailable without a delivery channel', async () => {
  const agent = request.agent(createApp({ config, serveClient: false }))
  assert.equal((await post(agent, 'verify-email', { challengeId: 'a'.repeat(43), code: '000000' })).status, 404)
  assert.equal((await post(agent, 'resend-verification', { challengeId: 'a'.repeat(43) })).status, 404)
  assert.equal((await post(agent, 'recovery', { email: registration.email })).status, 503)
})

test('an old pending registration is released only after the correct password without claiming email verification', async () => {
  await User.create({ name: registration.name, emailNormalized: registration.email, role: 'parent',
    passwordHash: await hashPassword(PASSWORD), registrationPending: true,
    profile: { location: 'Existing profile' },
    emailVerification: { challengeId: 'a'.repeat(43), digest: 'old-digest', expiresAt: new Date(Date.now() + 60_000) } })
  const agent = request.agent(createApp({ config, serveClient: false }))
  assert.equal((await post(agent, 'login', { email: registration.email, password: 'wrong-password' })).status, 401)
  assert.equal((await User.findOne({})).registrationPending, true)
  const response = await post(agent, 'login', credentials)
  assert.equal(response.status, 200)
  assert.equal(response.body.user.emailVerified, false)
  await agent.get('/api/auth/me').expect(200)
  const stored = await User.findOne({}).select('+emailVerification')
  assert.equal(stored.registrationPending, false)
  assert.equal(stored.emailVerification, undefined)
  assert.equal(stored.emailVerifiedAt, undefined)
  assert.equal(stored.profile.location, 'Existing profile')
  const otpEnabledAgain = request.agent(createApp({ config: { ...config, emailOtpEnabled: true }, serveClient: false }))
  assert.equal((await post(otpEnabledAgain, 'login', credentials)).status, 200)
})

test('disabled accounts remain blocked and pending state is not cleared by an invalid login', async () => {
  await User.create({ name: registration.name, emailNormalized: registration.email, role: 'parent',
    passwordHash: await hashPassword(PASSWORD), registrationPending: true, accountStatus: 'disabled' })
  const agent = request.agent(createApp({ config, serveClient: false }))
  assert.equal((await post(agent, 'login', credentials)).status, 401)
  assert.equal((await User.findOne({})).registrationPending, true)
})

test('production registration and login work without OTP while retaining secure cookies', async () => {
  const origin = 'https://educonect.example'
  const app = createApp({ config: { ...config, production: true, appOrigin: origin }, serveClient: false })
  const csrf = await request(app).get('/api/auth/csrf').set('X-Forwarded-Proto', 'https').expect(200)
  const cookie = csrf.headers['set-cookie'][0].split(';')[0]
  const submit = (route, body) => request(app).post('/api/auth/' + route).set('X-Forwarded-Proto', 'https')
    .set('Cookie', cookie).set('Origin', origin).set('x-csrf-token', csrf.body.csrfToken).send(body)
  await submit('register', registration).expect(201)
  const loggedIn = await submit('login', credentials).expect(200)
  assert.match(loggedIn.headers['set-cookie'][0], /Secure/)
  assert.match(loggedIn.headers['set-cookie'][0], /HttpOnly/)
  assert.equal(loggedIn.body.user.emailVerified, false)
})
