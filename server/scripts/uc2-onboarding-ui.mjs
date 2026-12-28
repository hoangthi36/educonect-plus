import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { createApp } from '../src/app.js'
import { attachRealtime } from '../src/realtime.js'
import { collection } from '../src/services/domain.js'
import User from '../src/models/User.js'
import { hashPassword } from '../src/utils/password.js'

const artifacts = await mkdtemp(join(tmpdir(), 'uc2-onboarding-ui-'))
console.log('Screenshots:', artifacts)
let repl, server, io, browser
const pageErrors = []
try {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connectDatabase(repl.getUri('uc2_onboarding_ui'))
  server = createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const config = { nodeEnv: 'test', production: false, paymentSandbox: true, appOrigin: origin, sessionSecret: randomUUID(),
    sessionTtlHours: 1, sessionCookieName: 'uc2.sid', loginRateLimitMax: 100 }
  const app = createApp({ config, serveClient: true })
  server.on('request', app)
  io = await attachRealtime(server, app, config)
  browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
  const password = randomUUID(), passwordHash = await hashPassword(password)
  const image = await sharp({ create: { width: 240, height: 320, channels: 3, background: '#dcebe8' } }).png().toBuffer()
  const document = await PDFDocument.create(); document.addPage(); const pdf = Buffer.from(await document.save())
  async function account(role, width) {
    return User.create({ emailVerifiedAt: new Date(), role, name: `Kiểm thử ${role} ${width}`, emailNormalized: randomUUID() + '@example.test', passwordHash,
      adminPermissions: role === 'admin' ? ['verification'] : [], profile: role === 'parent' ? { location: 'Quận 3' } : {} })
  }
  async function open(user, width) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, permissions: ['camera'] })
    const csrf = (await (await context.request.get(origin + '/api/auth/csrf')).json()).csrfToken
    const response = await context.request.post(origin + '/api/auth/login', { headers: { Origin: origin, 'x-csrf-token': csrf }, data: { email: user.emailNormalized, password } })
    assert.equal(response.status(), 200)
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror', error => pageErrors.push(error.message))
    return page
  }
  async function check(page, label) {
    await page.evaluate(() => { globalThis.document.activeElement?.blur(); globalThis.scrollTo({ top: 0, behavior: 'instant' }) })
    const result = await page.evaluate(() => {
      const root = globalThis.document.documentElement
      const content = globalThis.document.querySelector('.onboarding-page .account-page__inner, .onboarding-admin')
      const images = [...globalThis.document.querySelectorAll('.verification-preview:is(img), .admin-document-preview:is(img)')]
      return { overflow: root.scrollWidth - globalThis.innerWidth, content: content?.getBoundingClientRect().width,
        broken: images.filter(image => image.complete && !image.naturalWidth).length }
    })
    await page.screenshot({ path: join(artifacts, label + '.png'), fullPage: true })
    assert.ok(result.overflow <= 1, label + ' horizontal overflow: ' + JSON.stringify(result))
    assert.ok(!result.content || result.content <= 961, label + ' content wider than 960px')
    assert.equal(result.broken, 0, label + ' broken preview')
    console.log('OK', page.viewportSize().width, label)
  }
  for (const width of [1366, 390]) {
    const tutor = await account('tutor', width), admin = await account('admin', width), parent = await account('parent', width)
    const tutorPage = await open(tutor, width), adminPage = await open(admin, width), parentPage = await open(parent, width)
    await tutorPage.goto(origin + '/tutor/credits')
    await tutorPage.getByText('Cần được duyệt bộ tài liệu bắt buộc.', { exact: false }).waitFor()
    assert.equal(await tutorPage.getByRole('button', { name: 'Mua gói Token', exact: true }).isDisabled(), true)
    await check(tutorPage, width + '-token-ineligible')
    await tutorPage.goto(origin + '/tutor/dashboard')
    await tutorPage.locator('.verification-upload').first().waitFor()
    assert.equal(await tutorPage.getByRole('button', { name: 'Nộp duyệt', exact: true }).isDisabled(), true)
    assert.equal(await tutorPage.locator('.verification-upload').count(), 4)
    const slots = await tutorPage.locator('.verification-upload').evaluateAll(items => items.map(item => ({ x: item.getBoundingClientRect().x, y: item.getBoundingClientRect().y })))
    assert.equal(slots[0].y, slots[1].y)
    assert.ok(slots[2].y > slots[0].y)
    await check(tutorPage, width + '-verification-empty')
    for (const [kind, label] of [['portrait', 'Ảnh chân dung'], ['identity', 'CCCD mặt trước'], ['identityBack', 'CCCD mặt sau'], ['cv', 'CV (PDF)']]) {
      const response = tutorPage.waitForResponse(response => new URL(response.url()).pathname.endsWith('/api/verification/files/' + kind) && response.request().method() === 'POST')
      if (kind === 'identity') {
        const transfer = await tutorPage.evaluateHandle(({ base64 }) => {
          const bytes = Uint8Array.from(globalThis.atob(base64), character => character.charCodeAt(0))
          const transfer = new globalThis.DataTransfer()
          transfer.items.add(new globalThis.File([bytes], 'identity.png', { type: 'image/png' }))
          return transfer
        }, { base64: image.toString('base64') })
        await tutorPage.locator('.verification-upload').filter({ has: tutorPage.getByText(label, { exact: true }) }).dispatchEvent('drop', { dataTransfer: transfer })
      } else await tutorPage.getByLabel(label, { exact: true }).setInputFiles({ name: kind + (kind === 'cv' ? '.pdf' : '.png'), mimeType: kind === 'cv' ? 'application/pdf' : 'image/png', buffer: kind === 'cv' ? pdf : image })
      assert.equal((await response).status(), 201)
      await tutorPage.waitForFunction(() => [...globalThis.document.querySelectorAll('.verification-upload input')].every(input => !input.disabled))
    }
    await tutorPage.reload()
    await tutorPage.getByText('cv.pdf', { exact: true }).waitFor()
    const portrait = tutorPage.locator('.verification-upload').filter({ has: tutorPage.getByText('Ảnh chân dung', { exact: true }) })
    const removed = tutorPage.waitForResponse(response => new URL(response.url()).pathname.endsWith('/api/verification/files/portrait') && response.request().method() === 'DELETE')
    await portrait.getByRole('button', { name: 'Xóa', exact: true }).click()
    assert.equal((await removed).status(), 200)
    await tutorPage.reload()
    await portrait.getByRole('button', { name: 'Chọn tệp', exact: true }).waitFor()
    assert.equal(await tutorPage.getByRole('button', { name: 'Nộp duyệt', exact: true }).isDisabled(), true)
    await portrait.getByRole('button', { name: 'Camera', exact: true }).click()
    await tutorPage.waitForFunction(() => globalThis.document.querySelector('.verification-camera video')?.readyState >= 2)
    await portrait.getByRole('button', { name: 'Chụp', exact: true }).click()
    await portrait.getByText('chan-dung.jpg', { exact: true }).waitFor()
    await check(tutorPage, width + '-verification-ready')
    await tutorPage.getByRole('button', { name: 'Nộp duyệt', exact: true }).click()
    await tutorPage.locator('.verification-approved').getByText('Chờ duyệt', { exact: true }).waitFor()
    assert.equal(await tutorPage.locator('.verification-upload').count(), 0)

    await adminPage.goto(origin + '/admin/verifications')
    await adminPage.locator('.admin-verification-list button').filter({ hasText: tutor.name }).click()
    await adminPage.getByRole('button', { name: 'Nhận xử lý', exact: true }).click()
    await adminPage.waitForURL('**/admin/verifications?status=in_review&mine=true')
    await adminPage.getByRole('button', { name: 'Lưu quyết định', exact: true }).waitFor()
    assert.equal(await adminPage.locator('.admin-document-preview').count(), 4)
    await check(adminPage, width + '-admin-review')
    const choices = adminPage.getByRole('combobox', { name: /^Kết quả / })
    assert.equal(await choices.count(), 4)
    await choices.nth(0).selectOption('rejected')
    assert.equal(await adminPage.getByLabel('Lý do *', { exact: true }).getAttribute('required'), '')
    await choices.nth(0).selectOption('verified')
    for (let index = 1; index < 4; index++) await choices.nth(index).selectOption('verified')
    await adminPage.getByLabel('Đã kiểm tra ảnh chân dung không chứa thông tin liên hệ').check()
    await adminPage.getByLabel('Kết luận hồ sơ', { exact: true }).selectOption('verified')
    await adminPage.getByRole('button', { name: 'Lưu quyết định', exact: true }).click()
    assert.equal((await collection('verification').findOne({ _id: tutor.id })).status, 'processing')
    await adminPage.getByRole('dialog').waitFor()
    await check(adminPage, width + '-admin-confirm')
    await adminPage.getByRole('button', { name: 'Xác nhận lưu', exact: true }).click()
    await adminPage.getByRole('dialog').waitFor({ state: 'hidden' })
    await tutorPage.locator('.verification-approved').getByText('✓ Đã xác minh', { exact: true }).waitFor()
    assert.equal(await tutorPage.locator('.verification-upload').count(), 0)
    await check(tutorPage, width + '-verification-approved')

    assert.equal((await User.findById(tutor.id)).profile.location, '')
    await tutorPage.goto(origin + '/tutor/credits')
    await tutorPage.getByRole('button', { name: 'Mua gói Token', exact: true }).click()
    await tutorPage.getByAltText('VietQR chuyển khoản mua Token').waitFor()
    await check(tutorPage, width + '-token-order')
    let confirmations = 0
    await tutorPage.route('**/api/tokens/orders/*/sandbox-confirm', async route => {
      confirmations++
      await new Promise(resolve => setTimeout(resolve, 250))
      await route.continue()
    })
    await tutorPage.getByRole('button', { name: 'Đã thanh toán', exact: true }).evaluate(button => { button.click(); button.click() })
    await tutorPage.getByText('Đã cộng 2 Token vào ví.', { exact: true }).waitFor()
    assert.equal(confirmations, 1)
    await tutorPage.locator('.credit-balances dd').first().getByText('2', { exact: true }).waitFor()
    assert.equal(await tutorPage.locator('.credit-history tbody tr').count(), 1)
    await check(tutorPage, width + '-token-paid')

    await tutorPage.goto(origin + '/account/profile')
    await tutorPage.locator('.profile-editor-card').first().waitFor()
    assert.equal(await tutorPage.locator('.profile-editor-card').count(), 4)
    const expectedColumns = width === 390 ? 1 : 2
    assert.equal((await tutorPage.locator('.profile-editor-grid').evaluate(element => globalThis.getComputedStyle(element).gridTemplateColumns)).split(' ').length, expectedColumns)
    for (const label of ['Kinh nghiệm', 'Phương pháp dạy', 'Thành tích']) assert.equal(await tutorPage.getByLabel(label, { exact: true }).evaluate(element => element.tagName), 'TEXTAREA')
    await tutorPage.getByLabel('Tỉnh / thành', { exact: true }).fill('x'.repeat(101))
    await tutorPage.getByRole('button', { name: 'Lưu hồ sơ', exact: true }).click()
    await tutorPage.getByText('Tối đa 100 ký tự.', { exact: true }).waitFor()
    await tutorPage.getByLabel('Tỉnh / thành', { exact: true }).fill('Quận 3')
    await tutorPage.getByRole('button', { name: 'Thêm môn', exact: true }).click()
    for (const [label, value] of [['Môn dòng 1', 'Toán'], ['Trình độ dòng 1', '10'], ['Phí/buổi dòng 1', '300000'], ['Thời lượng (phút) dòng 1', '90']]) await tutorPage.getByLabel(label, { exact: true }).fill(value)
    await check(tutorPage, width + '-profile')
    await tutorPage.getByRole('button', { name: 'Lưu hồ sơ', exact: true }).click()
    await tutorPage.getByText('Đã lưu hồ sơ.', { exact: true }).waitFor()

    await parentPage.goto(origin + '/tutors/' + tutor.id)
    await parentPage.getByRole('button', { name: 'Gửi yêu cầu trao đổi', exact: true }).click()
    await parentPage.waitForURL('**/connections?id=*')
    const connectionId = new URL(parentPage.url()).searchParams.get('id')
    await parentPage.goto(origin + '/tutors/' + tutor.id)
    await parentPage.getByRole('button', { name: 'Đang chờ', exact: true }).waitFor()
    await check(parentPage, width + '-request-pending')
    const postId = randomUUID()
    await collection('posts').insertOne({ _id: postId, authorId: parent.id, authorRole: 'parent', authorName: parent.name,
      kind: 'parent_need', status: 'published', version: 1, title: 'Nhu cầu Toán UC2', content: 'Cần tìm gia sư Toán lớp 10',
      subject: 'Toán', level: '10', location: 'Quận 3', schedule: 'Thứ hai', fee: 300000, images: [], deletedAt: null, createdAt: new Date() })
    await tutorPage.goto(origin + '/posts')
    await tutorPage.locator('.post-card').filter({ hasText: 'Nhu cầu Toán UC2' }).getByRole('button', { name: 'Đang chờ', exact: true }).click()
    await tutorPage.waitForURL('**/connections?id=' + connectionId)
    assert.equal(await collection('connections').countDocuments({ parentId: parent.id, tutorId: tutor.id }), 1)
    await tutorPage.getByRole('button', { name: 'Đồng ý trao đổi', exact: true }).click()
    await parentPage.getByRole('button', { name: 'Mở trò chuyện', exact: true }).waitFor()
    await check(parentPage, width + '-request-chat')
    await tutorPage.context().close(); await adminPage.context().close(); await parentPage.context().close()
  }
  assert.deepEqual(pageErrors, [])
  console.log('UC2 onboarding UI passed: 1366px / 390px.')
} finally {
  await browser?.close()
  await new Promise(resolve => io ? io.close(resolve) : resolve())
  if (server?.listening) await new Promise(resolve => server.close(resolve))
  await disconnectDatabase(); await repl?.stop()
}
