import assert from 'node:assert/strict'
/* global document, NodeFilter, getComputedStyle, innerWidth, DataTransfer, DragEvent */
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import sharp from 'sharp'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { createApp } from '../src/app.js'
import { attachRealtime } from '../src/realtime.js'
import User from '../src/models/User.js'
import { collection } from '../src/services/domain.js'
import { hashPassword } from '../src/utils/password.js'
import { DEFAULT_POLICY_REASONS } from '../src/services/reportPolicies.js'
import { recalculateTutorStats } from '../src/services/ranking.js'

const artifacts = await mkdtemp(join(tmpdir(), 'uc10-ui-'))
console.log('Artifacts: ' + artifacts)
const repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
const server = createServer()
let browser, realtime, activePage
const errors = [], results = []
try {
  await connectDatabase(repl.getUri('uc10_ui_isolated'))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const config = { nodeEnv: 'test', appOrigin: origin, sessionSecret: randomUUID(), sessionTtlHours: 1,
    sessionCookieName: 'uc10.ui', loginRateLimitMax: 100, registerRateLimitMax: 100 }
  const app = createApp({ config, serveClient: true })
  server.on('request', app)
  realtime = await attachRealtime(server, app, config)
  const password = randomUUID(), passwordHash = await hashPassword(password)
  const parent = await User.create({ emailVerifiedAt: new Date(), name: 'Phụ huynh kiểm thử UC10', role: 'parent', emailNormalized: 'parent-uc10@example.test', passwordHash, profile: { location: 'Hà Nội' } })
  const tutor = await User.create({ emailVerifiedAt: new Date(), name: 'Gia sư kiểm thử Nguyễn An', role: 'tutor', emailNormalized: 'tutor-uc10@example.test', passwordHash,
    profile: { location: 'Hà Nội', headline: 'Gia sư kiểm thử trong cơ sở dữ liệu cô lập', offers: [{ subject: 'Toán', level: 'Lớp 9', fee: 150000, minutes: 90, availability: 'Thứ hai' }] } })
  const admin = await User.create({ emailVerifiedAt: new Date(), name: 'Quản trị kiểm thử UC10', role: 'admin', emailNormalized: 'admin-uc10@example.test', passwordHash,
    adminPermissions: ['cases', 'policies', 'accounts', 'ranking', 'support', 'dashboard'] })
  await collection('verification').insertOne({ _id: tutor.id, status: 'verified', version: 1, documents: [] })
  await collection('reportPolicies').insertMany(['tutor', 'parent'].map(subjectRole => ({ _id: 'policy-ui-' + subjectRole,
    subjectRole, status: 'published', version: 1, editVersion: 1, title: 'Chính sách kiểm thử ' + subjectRole,
    effectiveFrom: new Date('2020-01-01'), publishedAt: new Date('2020-01-01'), reasons: DEFAULT_POLICY_REASONS[subjectRole], createdAt: new Date() })))
  const connId = 'uc10-ui-connection'
  const proposal = { id: 'proposal-ui', author: tutor.id, content: 'Lớp Toán kiểm thử UC10', schedule: 'Thứ hai 19:00', fee: 150000 }
  const confirmedAt = new Date(Date.now() - 35 * 86400000)
  await collection('connections').insertOne({ _id: connId, parentId: parent.id, tutorId: tutor.id, senderId: parent.id,
    status: 'confirmed', version: 1, messageCount: 2, proposal, createdAt: confirmedAt })
  await collection('teachingRecords').insertOne({ _id: 'uc10-ui-class', connectionId: connId, parentId: parent.id, tutorId: tutor.id,
    status: 'active', proposal, confirmedAt, createdAt: confirmedAt })
  await collection('messages').insertMany([1, 2].map(sequence => ({ _id: 'uc10-message-' + sequence, connectionId: connId,
    sequence, text: sequence === 1 ? 'Đã thống nhất lịch học thứ hai 19 giờ.' : 'Tin nhắn dùng làm bằng chứng kiểm thử.',
    senderId: sequence === 1 ? parent.id : tutor.id, sentAt: new Date() })))
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  async function session(user) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'vi-VN' })
    const csrf = (await (await context.request.get(origin + '/api/auth/csrf')).json()).csrfToken
    const response = await context.request.post(origin + '/api/auth/login', { headers: { Origin: origin, 'x-csrf-token': csrf }, data: { email: user.emailNormalized, password } })
    assert.equal(response.status(), 200)
    const page = await context.newPage(); page.setDefaultTimeout(12000)
    page.on('pageerror', e => errors.push(e.message))
    return page
  }
  async function audit(page, name, modal = false) {
    activePage = page
    for (const width of [1366, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await page.waitForTimeout(100)
      const data = await page.evaluate(() => {
        const root = document.querySelector('.uc10-modal') || document.querySelector('.uc10-page') || document.querySelector('.profile-page') || document.body
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        const small = []; let node
        while ((node = walker.nextNode())) {
          const el = node.parentElement
          if (!node.textContent.trim() || !el.getClientRects().length || el.closest('[aria-hidden=true],script,style,option') || getComputedStyle(el).visibility === 'hidden') continue
          const size = parseFloat(getComputedStyle(el).fontSize)
          if (size < 14) small.push({ text: node.textContent.trim().slice(0, 60), size })
        }
        return { width: document.documentElement.scrollWidth, viewport: innerWidth, small: small.slice(0, 10),
          uuids: root.innerText.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) || [] }
      })
      assert.ok(data.width <= data.viewport + 1, name + ' horizontal overflow: ' + JSON.stringify(data))
      assert.deepEqual(data.small, [], name + ' text smaller than 14px')
      assert.deepEqual(data.uuids, [], name + ' leaked UUID')
      if (modal) {
        const before = await page.locator('.uc10-modal__head').boundingBox()
        await page.locator('.uc10-modal__body').evaluate(el => { el.scrollTop = el.scrollHeight })
        const after = await page.locator('.uc10-modal__head').boundingBox()
        assert.equal(before.y, after.y)
        const foot = await page.locator('.uc10-modal__foot').boundingBox()
        assert.ok(foot.y + foot.height <= 900)
        const front = await page.locator('.uc10-modal__head').evaluate(el => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.x + 10, b.y + 10)) })
        assert.ok(front, 'Modal must be above header')
        await page.locator('.uc10-modal__body').evaluate(el => { el.scrollTop = 0 })
      }
      await page.screenshot({ path: join(artifacts, name + '-' + width + '.png'), fullPage: !modal })
      results.push(name + ': ' + width + 'px')
    }
  }
  const p = await session(parent)
  activePage = p
  await p.goto(origin + '/connections?id=' + connId)
  await p.waitForFunction(() => document.querySelector('[aria-label="Đính kèm tệp"]')?.disabled === false)
  const chatImage = await sharp({ create: { width: 240, height: 160, channels: 3, background: '#008080' } }).png().toBuffer()
  await p.locator('.pair-chat__composer input[type=file]').setInputFiles({ name: 'chat-image.png', mimeType: 'image/png', buffer: chatImage })
  async function checkChatImage(page, name) {
    await page.locator('.chat-attachment img').waitFor()
    await page.waitForFunction(() => document.querySelector('.chat-attachment img')?.naturalWidth === 240)
    for (const width of [1366, 390]) {
      await page.setViewportSize({ width, height: 900 })
      const fits = await page.locator('.chat-attachment img').evaluate(img => {
        const rect = img.getBoundingClientRect()
        return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth
      })
      assert.ok(fits, 'Chat image must fit the viewport')
      await page.screenshot({ path: join(artifacts, name + '-' + width + '.png') })
      results.push(name + ': ' + width + 'px')
    }
    await page.setViewportSize({ width: 1366, height: 900 })
  }
  await checkChatImage(p, 'parent-chat-image')
  await p.goto(origin + '/support')
  await p.getByRole('heading', { name: 'Phiếu hỗ trợ đã gửi', exact: true }).waitFor()
  await audit(p, 'parent-support-empty')
  assert.equal(await p.getByRole('button', { name: 'Gửi yêu cầu hỗ trợ', exact: true }).count(), 1)
  await p.getByLabel('Tiêu đề *', { exact: true }).fill('Phiếu hỗ trợ kiểm thử UC10')
  await p.getByLabel('Nội dung *', { exact: true }).fill('Cần hỗ trợ kiểm tra luồng phản ánh trong cơ sở dữ liệu kiểm thử.')
  await p.getByRole('button', { name: 'Gửi yêu cầu hỗ trợ', exact: true }).click()
  await p.getByText(/Đã gửi yêu cầu HT-/).waitFor()
  await p.goto(origin + '/connections?tab=classes')
  await p.getByRole('button', { name: 'Đánh giá định kỳ', exact: true }).click()
  await p.getByRole('dialog').waitFor()
  assert.equal(await p.locator('.criteria-row').count(), 5)
  for (let n = 0; n < 5; n++) assert.equal(await p.locator('.criteria-row').nth(n).getByRole('button').count(), 6)
  await audit(p, 'parent-five-criteria', true)
  for (let n = 0; n < 5; n++) await p.locator('.criteria-row').nth(n).getByRole('button', { name: /4 sao/ }).click()
  await p.getByRole('button', { name: 'Lưu đánh giá định kỳ', exact: true }).click()
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal((await collection('reviews').findOne({ tutorId: tutor.id })).scoreUnits, 240)
  // Use the existing authorized recalculation explicitly inside the isolated test DB.
  await recalculateTutorStats(tutor.id, { trigger: 'uc10_ui_test' })
  await p.goto(origin + '/tutors/' + tutor.id)
  await p.getByRole('heading', { name: 'Đánh giá từ phụ huynh', exact: true }).waitFor()
  await audit(p, 'parent-public-profile')
  assert.equal(await p.getByRole('heading', { name: 'Điểm ưu tiên', exact: true }).count(), 0)
  async function report(page, role) {
    await page.goto(origin + '/connections?id=' + connId)
    await page.getByLabel('Tùy chọn hội thoại', { exact: true }).click()
    await page.getByRole('button', { name: 'Báo cáo', exact: true }).click()
    await page.getByRole('button', { name: 'Tiếp tục báo cáo', exact: true }).click()
    await page.getByRole('dialog').waitFor()
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    await page.getByText('Nhập ngày giờ theo dd/mm/yyyy hh:mm.', { exact: true }).waitFor()
    const yesterday = new Date(Date.now() - 86400000)
    const date = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(yesterday)
    await page.getByLabel('Thời điểm xảy ra *', { exact: true }).fill(date + ' 10:00')
    await page.getByLabel('Hành vi *', { exact: true }).selectOption(role === 'parent' ? 'T02' : 'P01')
    await page.getByLabel('Mô tả sự việc *', { exact: true }).fill('Nội dung phản ánh kiểm thử có bằng chứng và thời điểm cụ thể.')
    await audit(page, role + '-report-reason', true)
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    if (role === 'parent') {
      await page.getByText('Chọn tin nhắn trong cuộc trao đổi', { exact: true }).click()
      await page.locator('.uc10-message-picker input[type=checkbox]').first().check()
    } else {
      await page.locator('.uc10-dropzone').evaluate(el => {
        const dt = new DataTransfer(); dt.items.add(new File(['test'], 'sai-loai.txt', { type: 'text/plain' }))
        el.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }))
      })
      await page.getByText('Chỉ nhận ảnh JPG, PNG hoặc tệp PDF.', { exact: true }).waitFor()
      await page.locator('.uc10-dropzone input[type=file]').setInputFiles({ name: 'bang-chung.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64') })
      await page.getByRole('button', { name: 'Bỏ tệp bang-chung.png', exact: true }).waitFor()
    }
    await audit(page, role + '-report-evidence', true)
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    await audit(page, role + '-report-review', true)
    const response = page.waitForResponse(r => r.url().endsWith('/api/reports') && r.request().method() === 'POST')
    await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click()
    const created = await response
    assert.equal(created.status(), 201, JSON.stringify(await created.json()))
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    return (await created.json()).report.id
  }
  const parentReport = await report(p, 'parent')
  const t = await session(tutor); activePage = t
  await t.goto(origin + '/connections?id=' + connId)
  await checkChatImage(t, 'tutor-chat-image')
  await t.goto(origin + '/support?case=' + parentReport)
  await t.getByLabel('Nội dung giải trình', { exact: true }).fill('Giải trình kiểm thử của gia sư về cáo buộc T02.')
  await audit(t, 'tutor-explanation')
  await t.getByRole('button', { name: 'Gửi giải trình', exact: true }).click()
  await t.getByText('Đã gửi giải trình cho Admin.', { exact: true }).waitFor()
  assert.equal((await collection('moderationCases').findOne({ _id: parentReport })).replies.length, 1)
  await t.goto(origin + '/tutors/' + tutor.id)
  await t.getByRole('heading', { name: 'Điểm ưu tiên', exact: true }).waitFor()
  await audit(t, 'tutor-own-profile')
  await report(t, 'tutor')
  const a = await session(admin); activePage = a
  await a.goto(origin + '/admin/cases')
  await a.getByRole('heading', { name: 'Phản ánh và đánh giá', exact: true }).waitFor()
  await audit(a, 'admin-cases')
  await a.locator('.notification-bell__trigger').click()
  await a.locator('.notification-bell__panel li button').first().click()
  await a.waitForURL(/\/admin\/cases\//)
  const path = new URL(a.url()).pathname
  const noticeCase = path.split('/').at(-1)
  assert.ok(await collection('moderationCases').findOne({ _id: noticeCase }))
  await a.getByRole('button', { name: 'Nhận xử lý', exact: true }).click()
  await a.getByLabel('Kết luận mục 1').waitFor()
  await a.getByRole('button', { name: /Xem tại chỗ/ }).first().click()
  await a.locator('.uc10-evidence img').waitFor()
  await audit(a, 'admin-file-evidence')
  await a.goto(origin + '/admin/cases/' + parentReport)
  await a.getByRole('button', { name: 'Nhận xử lý', exact: true }).click()
  await a.getByLabel('Kết luận mục 1').waitFor()
  await a.getByText('0 → 10 điểm', { exact: true }).waitFor()
  await audit(a, 'admin-detail')
  await a.getByLabel('Kết luận gửi người dùng *', { exact: true }).fill('Xác nhận T02 theo bằng chứng kiểm thử đã đối chiếu.')
  await a.getByLabel('Ghi chú nội bộ', { exact: true }).fill('Ghi chú riêng kiểm thử.')
  await a.getByLabel('Căn cứ quyết định *', { exact: true }).fill('Đã đối chiếu tin nhắn và giải trình.')
  await a.getByRole('button', { name: 'Ban hành quyết định', exact: true }).click()
  await audit(a, 'admin-confirm-decision', true)
  assert.equal((await collection('moderationCases').findOne({ _id: parentReport })).decision, null)
  await a.getByRole('button', { name: 'Xác nhận ban hành', exact: true }).click()
  await a.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal((await collection('moderationCases').findOne({ _id: parentReport })).penaltyPoints, 10)
  await a.goto(origin + '/admin/cases')
  await a.getByRole('button', { name: 'Tạo vụ việc', exact: true }).click()
  await a.getByRole('searchbox').last().fill('nguyen')
  // The reporter picker searches parents; use the first picker for tutor subject.
  await a.getByRole('dialog').getByRole('searchbox').first().fill('nguyen')
  await a.locator('.uc10-account-results button').first().click()
  await audit(a, 'admin-create-by-name', true)
  assert.equal(await a.getByText(/ObjectId/).count(), 0)
  await a.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click()
  await a.goto(origin + '/admin/report-policies')
  await a.getByRole('button', { name: 'Tạo nháp từ mẫu UC10.7', exact: true }).click()
  await a.getByRole('heading', { name: 'Chỉnh sửa lý do T01', exact: true }).waitFor()
  await a.locator('.uc10-policy-summary').last().getByRole('button', { name: 'T07', exact: true }).click()
  await a.getByRole('heading', { name: 'Chỉnh sửa lý do T07', exact: true }).waitFor()
  await audit(a, 'admin-policy-editor')
  assert.match(await a.getByLabel('Nội dung hành vi').inputValue(), /Thao túng đánh giá/)
  await p.goto(origin + '/support')
  await p.getByRole('button', { name: 'Cập nhật vụ việc', exact: true }).waitFor()
  await p.context().setOffline(true)
  await p.getByRole('button', { name: 'Cập nhật vụ việc', exact: true }).click()
  await p.getByText('Mất kết nối với máy chủ.', { exact: false }).first().waitFor()
  await audit(p, 'parent-network-error')
  await p.context().setOffline(false)
  await p.getByRole('button', { name: 'Thử lại', exact: true }).first().click()
  // Changing the incident date must refresh reasons without losing the form.
  const changedAt = new Date(Date.now() - 86400000)
  await collection('reportPolicies').updateOne({ _id: 'policy-ui-tutor' }, { $set: { status: 'retired', retiredAt: changedAt } })
  await collection('reportPolicies').insertOne({ _id: 'policy-ui-new-tutor', subjectRole: 'tutor', status: 'published',
    version: 2, effectiveFrom: changedAt, retiredAt: null,
    reasons: [{ ...DEFAULT_POLICY_REASONS.tutor[0], code: 'T_NEW' }] })
  activePage = p
  await p.goto(origin + '/tutors/' + tutor.id)
  await p.getByRole('button', { name: 'Báo cáo hồ sơ', exact: true }).click()
  await p.getByLabel('Hành vi *', { exact: true }).selectOption('T_NEW')
  const description = 'Nội dung phản ánh xảy ra trước khi chính sách thay đổi.'
  await p.getByLabel('Mô tả sự việc *', { exact: true }).fill(description)
  await p.getByLabel('Thời điểm xảy ra *', { exact: true }).fill('01/01/2025 10:00')
  await p.locator('select[aria-label="Hành vi *"] option[value="T02"]').waitFor({ state: 'attached' })
  assert.equal(await p.getByLabel('Hành vi *', { exact: true }).inputValue(), '')
  assert.equal(await p.getByLabel('Mô tả sự việc *', { exact: true }).inputValue(), description)
  await p.getByLabel('Hành vi *', { exact: true }).selectOption('T02')
  await audit(p, 'historical-report-reasons', true)
  await p.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
  await p.getByLabel('Tham chiếu chứng cứ khác (nếu có)', { exact: true }).fill('Lịch hẹn và trao đổi được lưu trong hồ sơ kiểm thử.')
  await p.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
  const historicalResponse = p.waitForResponse(r => r.url().endsWith('/api/reports') && r.request().method() === 'POST')
  await p.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click()
  const historical = await historicalResponse
  assert.equal(historical.status(), 201, JSON.stringify(await historical.json()))
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal((await collection('moderationCases').findOne({ _id: (await historical.json()).report.id })).policyId, 'policy-ui-tutor')
  assert.deepEqual(errors, [])
  await writeFile(join(artifacts, 'results.json'), JSON.stringify({ results, errors, checks: 'Real API + isolated MongoDB, no interception or production data' }, null, 2))
  console.log('UC10 UI PASS: ' + results.length + ' viewport checks; parent/tutor/admin; inline chat images, historical policy report, review, reports, reply, notification link, 10-point decision, name search, policy editing')
} catch (e) {
  if (activePage) { await activePage.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {}); console.log((await activePage.locator('body').innerText().catch(() => '')).slice(-10000)) }
  throw e
} finally {
  await browser?.close()
  if (realtime) await new Promise(resolve => realtime.close(resolve))
  server.closeAllConnections(); if (server.listening) await new Promise(resolve => server.close(resolve))
  await disconnectDatabase(); await repl.stop()
}
