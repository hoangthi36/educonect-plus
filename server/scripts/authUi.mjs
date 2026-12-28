import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { hashPassword } from '../src/utils/password.js'

process.env.NODE_ENV = 'test'
const mongo = await MongoMemoryServer.create()
const server = createServer()
const artifacts = await mkdtemp(join(tmpdir(), 'educonect-otp-ui-'))
const password = randomUUID()
const otpEnabled = process.argv.includes('--otp')
let browser
try {
  await connectDatabase(mongo.getUri('auth_ui'))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  const config = { nodeEnv: 'test', production: false, emailOtpEnabled: otpEnabled, appOrigin: origin, sessionSecret: randomUUID(),
    sessionTtlHours: 1, sessionCookieName: 'auth.ui', loginRateLimitMax: 100, registerRateLimitMax: 100 }
  const delivered = new Map()
  let deliveryCount = 0
  let failDelivery = false
  const app = createApp({ config, serveClient: true, deliverOtp: async (email, code) => {
    if (failDelivery) throw new Error('SMTP fixture unavailable')
    delivered.set(email, code)
    deliveryCount++
  } })
  server.on('request', app)
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const errors = []
  async function check(page, name) {
    const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth)
    assert.ok(overflow < 2, `${name}: horizontal overflow ${overflow}`)
    await page.screenshot({ path: join(artifacts, `${name}.png`), fullPage: true })
  }
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    const email = `auth-${width}@example.test`
    await page.goto(`${origin}/register`)
    await page.getByLabel('Họ và tên', { exact: true }).fill('Kiểm thử email')
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.locator('[name=password]').fill(password)
    await page.getByRole('button', { name: 'Đăng ký', exact: true }).click()
    if (otpEnabled) {
    await page.getByRole('heading', { name: 'Xác thực email' }).waitFor()
    await page.getByText(email, { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: /Gửi lại mã sau/ }).isDisabled(), true)
    await check(page, `otp-${width}`)
    const wrongCode = delivered.get(email) === '000000' ? '000001' : '000000'
    await page.locator('[name=code]').fill(wrongCode)
    await page.getByRole('button', { name: 'Xác thực email', exact: true }).click()
    await page.getByRole('alert').waitFor()
    await check(page, `otp-error-${width}`)
    // Login never sends OTP; finish interrupted registration on RegisterPage.
    await page.reload()
    await page.goto(`${origin}/login`)
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.locator('[name=password]').fill(password)
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await page.getByRole('alert').filter({ hasText: 'Bạn chưa hoàn tất đăng ký' }).waitFor()
    assert.equal(await page.getByRole('heading', { name: 'Xác thực email' }).count(), 0)
    await page.getByRole('link', { name: 'Hoàn tất đăng ký', exact: true }).click()
    await page.getByLabel('Họ và tên', { exact: true }).fill('Kiểm thử email')
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.locator('[name=password]').fill(password)
    await page.getByRole('button', { name: 'Đăng ký', exact: true }).click()
    await page.getByRole('heading', { name: 'Xác thực email' }).waitFor()
    await page.locator('[name=code]').fill(delivered.get(email))
    await page.getByRole('button', { name: 'Xác thực email', exact: true }).click()
    }
    await page.waitForURL(url => url.pathname === '/login')
    await page.getByText('Đăng ký thành công. Hãy đăng nhập.').waitFor()
    const sentBeforeLogin = deliveryCount
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.locator('[name=password]').fill(password)
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await page.waitForURL(url => url.pathname === '/tutors')
    assert.equal(deliveryCount, sentBeforeLogin, 'login must not send OTP')
    assert.equal(await page.getByRole('heading', { name: 'Xác thực email' }).count(), 0)
    const user = await User.findOne({ emailNormalized: email })
    assert.equal(Boolean(user.emailVerifiedAt), otpEnabled)
    assert.equal(user.registrationPending, false)
    if (!otpEnabled) assert.equal(delivered.has(email), false)
    await page.reload()
    await page.locator('.site-header').waitFor()
    await check(page, `authenticated-${width}`)
    await context.close()
    console.log(`PASS: ${otpEnabled ? 'registration OTP' : 'registration without OTP or email delivery'}, password login and reload at ${width}px`)
  }

  const legacyEmail = 'legacy-auth@example.test'
  await User.create({ name: 'Tài khoản cũ', emailNormalized: legacyEmail, role: 'parent', passwordHash: await hashPassword(password) })
  const context = await browser.newContext({ viewport: { width: 390, height: 900 } })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${origin}/login`)
  await page.getByLabel('Email', { exact: true }).fill(legacyEmail)
  await page.locator('[name=password]').fill(password)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await page.waitForURL(url => url.pathname === '/tutors')
  assert.equal(delivered.has(legacyEmail), false)
  assert.equal(await page.getByRole('heading', { name: 'Xác thực email' }).count(), 0)
  await check(page, 'legacy-password-login-390')
  await context.close()

  failDelivery = true
  const failedContext = await browser.newContext({ viewport: { width: 390, height: 900 } })
  const failurePage = await failedContext.newPage()
  failurePage.on('pageerror', error => errors.push(error.message))
  await failurePage.goto(`${origin}/register`)
  await failurePage.getByLabel('Họ và tên', { exact: true }).fill('Lỗi gửi email')
  await failurePage.getByLabel('Email', { exact: true }).fill('delivery-error@example.test')
  await failurePage.locator('[name=password]').fill(password)
  await failurePage.getByRole('button', { name: 'Đăng ký', exact: true }).click()
  if (otpEnabled) {
    await failurePage.getByRole('alert').filter({ hasText: 'Không gửi được email' }).waitFor()
    await check(failurePage, 'delivery-error-390')
  } else {
    await failurePage.waitForURL(url => url.pathname === '/login')
    await failurePage.getByText('Đăng ký thành công. Hãy đăng nhập.').waitFor()
    assert.equal(delivered.has('delivery-error@example.test'), false)
    await check(failurePage, 'no-delivery-required-390')
  }
  assert.equal(await failurePage.getByRole('heading', { name: 'Xác thực email' }).count(), 0)
  await failedContext.close()
  assert.deepEqual(errors, [])
  console.log(`PASS: legacy login and ${otpEnabled ? 'delivery error' : 'registration while delivery is unavailable'}. No browser exceptions.`)
  console.log(`UI screenshots: ${artifacts}`)
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
  await disconnectDatabase()
  await mongo.stop()
}
