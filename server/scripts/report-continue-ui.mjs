import assert from 'node:assert/strict'
/* global document, requestAnimationFrame */
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { collection } from '../src/services/domain.js'
import { hashPassword } from '../src/utils/password.js'

const artifacts = await mkdtemp(join(tmpdir(), 'report-continue-ui-'))
const server = createServer()
let repl, browser, activePage
try {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connectDatabase(repl.getUri('report_continue_ui'))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const app = createApp({ config: { nodeEnv: 'test', appOrigin: origin, sessionSecret: randomUUID(),
    sessionCookieName: 'report-continue.sid', sessionTtlHours: 1, loginRateLimitMax: 100 }, serveClient: true })
  server.on('request', app)
  const password = randomUUID(), passwordHash = await hashPassword(password)
  const users = []
  for (const role of ['parent', 'tutor']) users.push(await User.create({
    name: 'Report continue ' + role, role, emailNormalized: role + '@example.test', passwordHash,
  }))
  await collection('teachingRecords').insertOne({ _id: 'continue-class', parentId: users[0].id, tutorId: users[1].id,
    status: 'active', confirmedAt: new Date('2024-01-01'), proposal: { content: 'Lớp kiểm thử bước Tiếp tục', fee: 150000, schedule: 'Thứ hai' } })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  for (const user of users) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'America/Los_Angeles' })
    const csrf = (await (await context.request.get(origin + '/api/auth/csrf')).json()).csrfToken
    const login = await context.request.post(origin + '/api/auth/login', {
      headers: { Origin: origin, 'x-csrf-token': csrf }, data: { email: user.emailNormalized, password },
    })
    assert.equal(login.status(), 200)
    const page = activePage = await context.newPage()
    page.setDefaultTimeout(10000)
    const errors = []
    let reportsSent = 0
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', req => { if (req.method() === 'POST' && req.url() === origin + '/api/reports') reportsSent++ })
    await page.goto(origin + '/connections?tab=classes')
    await page.getByRole('button', { name: 'Báo cáo', exact: true }).click()
    await page.getByRole('dialog').waitFor()
    const reason = user.role === 'parent' ? 'T02' : 'P01'
    for (let idx = 0; idx < 4; idx++) {
      if (idx) await page.getByRole('button', { name: 'Thêm lý do phụ', exact: true }).click()
      await page.getByLabel('Hành vi *', { exact: true }).nth(idx).selectOption(reason)
      await page.getByLabel('Mô tả sự việc *', { exact: true }).nth(idx).fill('Nội dung kiểm thử chuyển bước ' + idx)
    }
    await page.locator('.uc10-modal__body').evaluate(el => { el.scrollTop = el.scrollHeight })
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    await page.getByLabel('Thời điểm xảy ra *', { exact: true }).evaluate(input => new Promise((resolve, reject) => {
      const deadline = Date.now() + 3000
      function check() {
        if (document.activeElement === input) return resolve(true)
        if (Date.now() >= deadline) return reject(new Error('Continue must focus the invalid date instead of silently staying at the footer'))
        requestAnimationFrame(check)
      }
      check()
    }))
    const feedback = page.locator('.uc10-report-feedback')
    assert.ok(await feedback.isVisible(), 'Continue must explain why it cannot proceed in the visible footer')
    await page.screenshot({ path: join(artifacts, user.role + '-date-error.png') })
    await page.getByLabel('Thời điểm xảy ra *', { exact: true }).fill('1/1/2025 9:05')
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    await page.locator('.uc10-dropzone').first().waitFor()
    assert.equal(reportsSent, 0, 'The first Continue must only advance the form')
    // The second Continue must also explain missing evidence and focus its input.
    await page.locator('.uc10-modal__body').evaluate(el => { el.scrollTop = el.scrollHeight })
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-invalid') === 'true')
    assert.ok(await feedback.isVisible())
    await page.screenshot({ path: join(artifacts, user.role + '-evidence-error.png') })
    for (const input of await page.getByLabel('Tham chiếu chứng cứ khác (nếu có)', { exact: true }).all()) {
      await input.fill('Tham chiếu bằng chứng kiểm thử được lưu trong hồ sơ.')
    }
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).waitFor()
    assert.equal(reportsSent, 0, 'The second Continue must not submit the report')
    await page.getByRole('button', { name: 'Quay lại', exact: true }).click()
    await page.locator('.uc10-dropzone').first().waitFor()
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    const createdPromise = page.waitForResponse(response => response.url() === origin + '/api/reports' && response.request().method() === 'POST')
    await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click()
    const created = await createdPromise
    assert.equal(created.status(), 201, JSON.stringify(await created.json()))
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    const doc = await collection('moderationCases').findOne({ _id: (await created.json()).report.id })
    assert.equal(doc.occurredAt.toISOString(), '2025-01-01T02:05:00.000Z')
    assert.equal(doc.items.length, 4)
    assert.deepEqual(errors, [])
    await context.close()
    console.log(user.role + ': validation feedback, both Continue buttons, Back and real submission PASS')
  }
  console.log('Report Continue UI PASS. Artifacts: ' + artifacts)
} catch (error) {
  await activePage?.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {})
  console.log('Artifacts: ' + artifacts)
  throw error
} finally {
  await browser?.close()
  server.closeAllConnections()
  if (server.listening) await new Promise(resolve => server.close(resolve))
  await disconnectDatabase()
  await repl?.stop()
}
