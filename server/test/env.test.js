import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadRootEnv, projectRootEnvPath, readConfig } from '../src/config/env.js'

const testDirectory = path.dirname(fileURLToPath(import.meta.url))
const repositoryRoot = path.resolve(testDirectory, '../..')

test('đường dẫn .env luôn trỏ tới project root, không phụ thuộc cwd', () => {
  assert.equal(projectRootEnvPath, path.join(repositoryRoot, '.env'))
})

test('biến môi trường nền tảng được ưu tiên hơn file env', () => {
  const platformValue = 'platform-secret-kept-without-printing'
  const targetEnv = { SESSION_SECRET: platformValue }

  loadRootEnv({
    env: targetEnv,
    envPath: path.join(repositoryRoot, '.env.example'),
  })

  assert.equal(targetEnv.SESSION_SECRET, platformValue)
  assert.equal(targetEnv.NODE_ENV, 'development')
  assert.equal(targetEnv.MONGODB_URI, 'mongodb://127.0.0.1:27017/educonect_dev')
  assert.equal(targetEnv.MONGODB_MAX_POOL_SIZE, '10')
})

test('cấu hình Mongo pool có mặc định an toàn và nhận override hợp lệ', () => {
  const baseEnv = {
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://fixture.invalid/educonect',
    SESSION_SECRET: 'fixture-secret-longer-than-thirty-two-characters',
    APP_ORIGIN: 'https://educonect.example',
  }

  assert.equal(readConfig(baseEnv).mongoMaxPoolSize, 10)
  assert.equal(readConfig({ ...baseEnv, MONGODB_MAX_POOL_SIZE: '7' }).mongoMaxPoolSize, 7)
  assert.throws(
    () => readConfig({ ...baseEnv, MONGODB_MAX_POOL_SIZE: '0' }),
    /Giá trị cấu hình số không hợp lệ/,
  )
})

test('OTP is disabled by default even in production and SMTP config is only read when explicitly enabled', () => {
  const base = { NODE_ENV: 'production', MONGODB_URI: 'mongodb://fixture.invalid/educonect',
    SESSION_SECRET: 'fixture-secret-longer-than-thirty-two-characters', APP_ORIGIN: 'https://educonect.example' }
  assert.equal(readConfig(base).emailOtpEnabled, false)
  assert.equal(readConfig({ ...base, GMAIL_USER: 'invalid', GMAIL_APP_PASSWORD: 'invalid' }).gmail, null)
  const enabled = readConfig({ ...base, ENABLE_EMAIL_OTP: 'true', GMAIL_USER: 'sender@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' })
  assert.equal(enabled.emailOtpEnabled, true)
  assert.equal(enabled.gmail.user, 'sender@gmail.com')
})

test('production on Render uses its public URL and still prefers an explicit APP_ORIGIN', () => {
  const base = { NODE_ENV: 'production', MONGODB_URI: 'mongodb://fixture.invalid/educonect',
    SESSION_SECRET: 'fixture-secret-longer-than-thirty-two-characters', RENDER_EXTERNAL_URL: 'https://educonect-fixture.onrender.com' }
  assert.equal(readConfig(base).appOrigin, base.RENDER_EXTERNAL_URL)
  assert.equal(readConfig({ ...base, APP_ORIGIN: 'https://educonect.example' }).appOrigin, 'https://educonect.example')
  assert.throws(() => readConfig({ ...base, RENDER_EXTERNAL_URL: 'http://fixture.example' }), /HTTPS/)
  assert.throws(() => readConfig({ ...base, RENDER_EXTERNAL_URL: 'https://fixture.example/path' }), /origin/)
  assert.throws(() => readConfig({ ...base, NODE_ENV: 'development' }), /APP_ORIGIN/)
  assert.throws(() => readConfig({ ...base, RENDER_EXTERNAL_URL: '' }), /APP_ORIGIN/)
})
