import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { createApp } from '../src/app.js'
import { attachRealtime } from '../src/realtime.js'
import User from '../src/models/User.js'
import { hashPassword } from '../src/utils/password.js'
import { collection, transaction } from '../src/services/domain.js'
import { postTokens } from '../src/services/tokens.js'
import { sendRequest, transition } from '../src/services/connections.js'

const artifacts = await mkdtemp(join(tmpdir(), 'educonect-uc2-ui-'))
console.log('Screenshots:', artifacts)
let repl, server, io, browser, app
const errors = []
try {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connectDatabase(repl.getUri('uc2_ui'))
  server = createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const config = { nodeEnv: 'test', production: false, appOrigin: origin, sessionSecret: randomUUID(),
    sessionTtlHours: 1, sessionCookieName: 'uc2.sid', loginRateLimitMax: 100, registerRateLimitMax: 100 }
  app = createApp({ config, serveClient: true })
  server.on('request', app)
  io = await attachRealtime(server, app, config)
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const password = randomUUID(), passwordHash = await hashPassword(password)
  const req = (user, body, id) => ({ authUser: { id: user.id }, activeRole: user.role, body, params: { id } })

  async function account(role) {
    return User.create({ emailVerifiedAt: new Date(), name: role === 'parent' ? 'Phụ huynh kiểm thử' : 'Gia sư kiểm thử', role,
      emailNormalized: randomUUID() + '@example.test', passwordHash,
      profile: { location: 'Quận 3', offers: [{ subject: 'Toán', level: '10', fee: 300000, minutes: 90 }] } })
  }
  async function open(user, width) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 768 } })
    const csrf = async () => (await (await context.request.get(origin + '/api/auth/csrf')).json()).csrfToken
    const response = await context.request.post(origin + '/api/auth/login', { headers: { Origin: origin, 'x-csrf-token': await csrf() }, data: { email: user.emailNormalized, password } })
    assert.equal(response.status(), 200)
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    page.on('pageerror', error => errors.push(error.message))
    return page
  }
  async function check(page, name) {
    const dimensions = await page.evaluate(() => {
      const root = globalThis.document.documentElement, list = globalThis.document.querySelector('.pair-chat__contacts')
      const room = globalThis.document.querySelector('.pair-chat__room'), messages = globalThis.document.querySelector('.pair-chat__messages')
      return { horizontal: root.scrollWidth - globalThis.innerWidth, vertical: root.scrollHeight - globalThis.innerHeight,
        list: list?.getBoundingClientRect().width, room: room?.getBoundingClientRect().width,
        header: globalThis.document.querySelector('.pair-chat__header')?.getBoundingClientRect().height,
        timeline: messages ? { height: messages.clientHeight, scroll: messages.scrollHeight } : null }
    })
    assert.ok(dimensions.horizontal <= 1, name + ' horizontal overflow: ' + JSON.stringify(dimensions))
    assert.ok(dimensions.vertical <= 1, name + ' page overflow: ' + JSON.stringify(dimensions))
    if (page.viewportSize().width === 1366 && dimensions.room) assert.equal(dimensions.list, 300)
    if (dimensions.header) assert.ok(dimensions.header < 160, name + ' header stacked vertically')
    if (dimensions.timeline) assert.ok(dimensions.timeline.height > 70, name + ' timeline collapsed')
    await page.screenshot({ path: join(artifacts, name + '.png'), fullPage: true })
    console.log('OK', page.viewportSize().width, name)
  }
  for (const width of [1366, 390]) {
    const parent = await account('parent'), tutor = await account('tutor')
    await collection('verification').insertOne({ _id: tutor.id, status: 'verified' })
    await transaction(session => postTokens({ type: 'purchase', tutorId: tutor.id, reference: randomUUID() }, session))
    const record = await sendRequest(req(parent, { targetId: tutor.id, requestId: randomUUID() }))
    const parentPage = await open(parent, width), tutorPage = await open(tutor, width)
    await parentPage.goto(origin + '/connections?id=' + record._id)
    await tutorPage.goto(origin + '/connections?id=' + record._id)
    await tutorPage.getByRole('button', { name: 'Đồng ý trao đổi', exact: true }).waitFor()
    await check(parentPage, width + '-parent-pending')
    await check(tutorPage, width + '-tutor-pending')
    await tutorPage.getByRole('button', { name: 'Đồng ý trao đổi', exact: true }).click()
    await parentPage.getByLabel('Tin nhắn', { exact: true }).waitFor()
    await tutorPage.getByLabel('Tin nhắn', { exact: true }).fill('Lớp 10, học 18:30, học phí 300.000 đ/buổi')
    await tutorPage.getByRole('button', { name: 'Gửi', exact: true }).click()
    await parentPage.locator('.chat-message p').getByText('Lớp 10, học 18:30, học phí 300.000 đ/buổi', { exact: true }).waitFor()
    assert.equal(await parentPage.getByLabel('Đính kèm tệp').isDisabled(), true)
    assert.equal(await parentPage.getByText('Chọn làm chứng cứ', { exact: true }).count(), 0)
    await parentPage.getByLabel('Tin nhắn', { exact: true }).fill('Nhà ở số nhà 12')
    await parentPage.getByRole('button', { name: 'Gửi', exact: true }).click()
    await parentPage.getByRole('button', { name: 'Thử lại', exact: true }).waitFor()
    assert.equal(await parentPage.getByLabel('Tin nhắn', { exact: true }).inputValue(), 'Nhà ở số nhà 12')
    await parentPage.getByLabel('Tin nhắn', { exact: true }).fill('Nội dung dài '.repeat(65))
    await parentPage.getByRole('button', { name: 'Gửi', exact: true }).click()
    await parentPage.locator('.pair-chat__composer').getByText('Đã gửi', { exact: true }).waitFor()
    await check(parentPage, width + '-parent-chat')
    await check(tutorPage, width + '-tutor-chat')
    await parentPage.context().setOffline(true)
    await parentPage.waitForFunction(() => globalThis.document.querySelector('.connection-toolbar').textContent.includes('Mất kết nối'))
    await check(parentPage, width + '-offline')
    await parentPage.context().setOffline(false)
    await parentPage.waitForFunction(() => globalThis.document.querySelector('.connection-toolbar').textContent.includes('Đã kết nối trực tuyến'))
    assert.ok(!(await parentPage.locator('.connection-page').innerText()).includes('Token'))
    await parentPage.getByLabel('Tùy chọn hội thoại').click()
    await parentPage.getByRole('button', { name: 'Báo cáo', exact: true }).click()
    await parentPage.getByRole('button', { name: 'Chọn làm chứng cứ', exact: true }).first().click()
    await parentPage.getByRole('button', { name: 'Tiếp tục báo cáo', exact: true }).click()
    await parentPage.getByRole('dialog').getByText('Tin nhắn làm chứng cứ (1)', { exact: true }).waitFor()
    await parentPage.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click()
    await parentPage.locator('.connection-complaint').getByRole('button', { name: 'Hủy', exact: true }).click()
    await tutorPage.getByRole('button', { name: 'Tạo đề xuất học', exact: true }).click()
    await tutorPage.getByLabel('Nội dung học').fill('Toán lớp 10')
    await tutorPage.getByLabel('Lịch học', { exact: true }).fill('Thứ 2, 4 lúc 18:30; phường 12, quận 3')
    await tutorPage.getByLabel('Học phí (đ/buổi)').fill('300000')
    await tutorPage.getByRole('button', { name: 'Gửi đề xuất học', exact: true }).click()
    await parentPage.locator('.connection-proposal').getByRole('button', { name: 'Xác nhận học', exact: true }).waitFor()
    await check(parentPage, width + '-parent-proposal')
    await parentPage.locator('.connection-proposal').getByRole('button', { name: 'Xác nhận học', exact: true }).click()
    const dialog = parentPage.getByRole('dialog')
    await dialog.getByText('Học phí: 300.000 đ/buổi', { exact: true }).waitFor()
    assert.ok(!(await dialog.innerText()).includes('Token'))
    await check(parentPage, width + '-confirm-dialog')
    await dialog.getByRole('button', { name: 'Xác nhận học', exact: true }).click()
    await parentPage.getByLabel('Thông tin lớp đã xác nhận').waitFor()
    assert.equal(await parentPage.getByLabel('Đính kèm tệp').isEnabled(), true)
    const pdf = await PDFDocument.create(); pdf.addPage()
    await parentPage.locator('.pair-chat__composer input[type=file]').setInputFiles({ name: 'bai-hoc.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) })
    await tutorPage.getByRole('button', { name: 'Tải tài liệu PDF', exact: true }).waitFor()
    const downloaded = tutorPage.waitForEvent('download')
    await tutorPage.getByRole('button', { name: 'Tải tài liệu PDF', exact: true }).click()
    assert.equal((await downloaded).suggestedFilename(), 'tai-lieu.pdf')
    await check(parentPage, width + '-parent-confirmed')
    await check(tutorPage, width + '-tutor-confirmed')
    if (width === 390) {
      await parentPage.getByLabel('Quay lại danh sách').click()
      await parentPage.getByLabel('Danh sách hội thoại').waitFor({ state: 'visible' })
      await check(parentPage, width + '-mobile-list')
    }
    await parentPage.getByRole('button', { name: 'Lớp học', exact: true }).click()
    await parentPage.locator('.teaching-card').waitFor()
    assert.ok(!(await parentPage.locator('.connection-page').innerText()).includes('Token'))
    assert.equal(await parentPage.getByText('Thông báo hệ thống', { exact: true }).count(), 0)
    await check(parentPage, width + '-classes')

    const closeParent = await account('parent')
    const closable = await sendRequest(req(tutor, { targetId: closeParent.id, requestId: randomUUID() }))
    await transition(req(closeParent, { action: 'accept', version: 0 }, closable._id))
    await tutorPage.goto(origin + '/connections?id=' + closable._id)
    await tutorPage.getByLabel('Tùy chọn hội thoại').click()
    await tutorPage.getByRole('button', { name: 'Đóng kết nối', exact: true }).click()
    assert.equal((await collection('connections').findOne({ _id: closable._id })).status, 'chat')
    await tutorPage.getByRole('dialog').getByRole('button', { name: 'Xác nhận đóng', exact: true }).click()
    await tutorPage.getByText('Chat bị khóa: kết nối đã đóng. Bạn vẫn có thể xem lịch sử tin nhắn.', { exact: true }).waitFor()
    await check(tutorPage, width + '-closed')
    await parentPage.context().close(); await tutorPage.context().close()
  }
  assert.deepEqual(errors, [])
  console.log('UC2 UI passed: 1366px and 390px, parent and tutor, Socket.IO and API unchanged.')
} finally {
  await browser?.close()
  await new Promise(resolve => io ? io.close(resolve) : resolve())
  if (server?.listening) await new Promise(resolve => server.close(resolve))
  if (app?.sessionStore) await new Promise(resolve => app.sessionStore.close(resolve))
  await disconnectDatabase()
  await repl?.stop()
}
