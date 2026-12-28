import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { PayOS } from '@payos/node'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { QRPay } from 'vietnam-qr-pay'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { createApp } from '../src/app.js'
import { attachRealtime } from '../src/realtime.js'
import User from '../src/models/User.js'
import { hashPassword } from '../src/utils/password.js'
import { collection } from '../src/services/domain.js'
import { readWallet } from '../src/services/tokens.js'

// Isolated database and provider fixture; never sends a bank transfer or calls PayOS.
const repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
const server = createServer()
const artifacts = await mkdtemp(join(tmpdir(), 'educonect-payos-ui-'))
const checksumKey = randomUUID()
const sdk = new PayOS({ clientId: 'ui-fixture', apiKey: 'ui-fixture', checksumKey, logLevel: 'off' })
const links = new Map()
const payos = {
  webhooks: { verify: body => sdk.webhooks.verify(body) },
  paymentRequests: {
    async create(body) {
      const id = 'fixture' + body.orderCode
      links.set(body.orderCode, { id, orderCode: body.orderCode, amount: body.amount, amountPaid: 0, status: 'PENDING' })
      return { paymentLinkId: id, orderCode: body.orderCode, amount: body.amount, currency: 'VND',
        bin: '970422', accountNumber: '0000000000', accountName: 'EDUCONECT UI TEST', description: body.description,
        checkoutUrl: 'https://pay.payos.vn/web/' + id,
        qrCode: QRPay.initVietQR({ bankBin: '970422', bankNumber: '0000000000',
          amount: String(body.amount), purpose: body.description }).build() }
    },
    async get(code) { return links.get(code) },
  },
}
let browser, io
try {
  await connectDatabase(repl.getUri('payments_ui'))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const config = { nodeEnv: 'test', production: false, appOrigin: origin, sessionSecret: randomUUID(),
    sessionTtlHours: 1, sessionCookieName: 'payment-ui.sid', loginRateLimitMax: 100 }
  const app = createApp({ config, payosClient: payos, serveClient: true })
  server.on('request', app)
  io = await attachRealtime(server, app, config)
  const password = randomUUID()
  const passwordHash = await hashPassword(password)
  const adminUser = await User.create({ emailVerifiedAt: new Date(), role: 'admin', name: 'Admin UI', emailNormalized: 'admin-ui@example.test',
    passwordHash, adminPermissions: ['tokens', 'dashboard'] })
  const tutorUser = await User.create({ emailVerifiedAt: new Date(), role: 'tutor', name: 'Tutor UI', emailNormalized: 'tutor-ui@example.test', passwordHash })
  await collection('verification').insertOne({ _id: tutorUser.id, status: 'verified' })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const admin = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  const tutor = await (await browser.newContext({ viewport: { width: 390, height: 900 } })).newPage()
  const errors = []
  for (const page of [admin, tutor]) {
    page.setDefaultTimeout(20000)
    page.on('pageerror', error => errors.push(error.message))
  }
  async function login(page, user, adminLogin) {
    await page.goto(origin + (adminLogin ? '/admin/login' : '/login'))
    await page.locator('[name=email]').fill(user.emailNormalized)
    await page.locator('[name=password]').fill(password)
    const response = page.waitForResponse(r => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST')
    await page.locator('form button[type=submit]').click()
    assert.equal((await response).status(), 200)
    await page.waitForURL(url => !url.pathname.endsWith('/login'))
  }
  async function savePrice(value) {
    await admin.getByLabel('Giá mỗi Token (VND)').fill(String(value))
    const response = admin.waitForResponse(r => r.url().endsWith('/api/admin/tokens/pricing') && r.request().method() === 'PATCH')
    await admin.getByRole('button', { name: 'Lưu giá Token', exact: true }).click()
    assert.equal((await response).status(), 200)
    await admin.getByText(/Đã lưu/).waitFor()
  }
  async function snapshot(page, label) {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.ok(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1), label + ' overflow')
      await page.screenshot({ path: join(artifacts, label + '-' + width + '.png'), fullPage: true, animations: 'disabled' })
    }
  }
  await login(admin, adminUser, true)
  await admin.goto(origin + '/admin/tokens')
  await savePrice(0)
  await snapshot(admin, 'admin-zero-price')
  await login(tutor, tutorUser, false)
  await tutor.goto(origin + '/tutor/credits')
  await tutor.getByRole('button', { name: 'Nhận gói miễn phí', exact: true }).click()
  await tutor.getByText('Đã cộng 2 Token vào ví.', { exact: true }).waitFor()
  await tutor.locator('.credit-balances > div').first().getByText('2', { exact: true }).waitFor()
  assert.equal((await readWallet(tutorUser.id)).available, 2)
  assert.equal(await tutor.getByRole('button', { name: 'Đã thanh toán', exact: true }).count(), 0)
  await snapshot(tutor, 'free-purchase')
  await savePrice(1000)
  await tutor.reload()
  await tutor.getByRole('heading', { name: 'Gói 2 Token – 2.000đ' }).waitFor()
  await tutor.getByRole('button', { name: 'Mua gói Token', exact: true }).click()
  await tutor.getByRole('link', { name: 'Thanh toán qua PayOS', exact: true }).waitFor()
  await tutor.getByAltText('VietQR chuyển khoản mua Token').waitFor()
  assert.equal(await tutor.getByRole('button', { name: 'Đã thanh toán', exact: true }).count(), 0)
  const order = await collection('payments').findOne({ tutorId: tutorUser.id, provider: 'payos' })
  assert.equal(order.amount, 2000)
  assert.equal((await readWallet(tutorUser.id)).available, 2)
  await snapshot(tutor, 'payos-pending')
  const data = { orderCode: order.payosOrderCode, amount: order.amount, description: order._id,
    accountNumber: '0000000000', reference: 'UI-' + order._id, transactionDateTime: '2026-12-28 10:00:00',
    currency: 'VND', paymentLinkId: order.payos.paymentLinkId, code: '00', desc: 'Thành công' }
  const body = { code: '00', desc: 'success', success: true, data,
    signature: await sdk.crypto.createSignatureFromObj(data, checksumKey) }
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(origin + '/api/payments/payos/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    assert.equal(response.status, 200)
  }
  await tutor.getByText('Đã cộng 2 Token vào ví.', { exact: true }).waitFor()
  await tutor.locator('.credit-balances > div').first().getByText('4', { exact: true }).waitFor()
  assert.equal((await readWallet(tutorUser.id)).available, 4)
  assert.equal(await collection('tokenLedger').countDocuments({ reference: order._id }), 1)
  assert.equal(await collection('notifications').countDocuments({ reference: order._id, recipientId: adminUser.id }), 1)
  await snapshot(tutor, 'payos-paid')
  await admin.reload()
  await admin.getByText('Miễn phí · 0đ', { exact: true }).waitFor()
  await admin.getByText('PayOS', { exact: true }).waitFor()
  await snapshot(admin, 'admin-payment-history')
  assert.deepEqual(errors, [])
  console.log('PASS: Admin changes prices; free checkout and PayOS signed webhook credit once; live wallet; no self-confirm button; 390/1440px layouts.')
  console.log('Screenshots:', artifacts)
} finally {
  await browser?.close()
  io?.close()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  await disconnectDatabase()
  await repl.stop()
}
