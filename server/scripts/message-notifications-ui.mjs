import assert from 'node:assert/strict'
/* global document, innerWidth */
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { createApp } from '../src/app.js'
import { attachRealtime } from '../src/realtime.js'
import { collection, transaction } from '../src/services/domain.js'
import { postTokens, readWallet } from '../src/services/tokens.js'
import { hashPassword } from '../src/utils/password.js'
import User from '../src/models/User.js'

const artifacts = await mkdtemp(join(tmpdir(), 'message-notifications-ui-'))
const repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
const server = createServer()
const errors = [], checks = [], frames = []
let browser, realtime, currentPage
try {
  await connectDatabase(repl.getUri('message_notifications_ui_isolated'))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const config = { nodeEnv: 'test', appOrigin: origin, sessionSecret: randomUUID(), sessionTtlHours: 1, sessionCookieName: 'messages.ui', loginRateLimitMax: 100 }
  const app = createApp({ config, serveClient: true })
  server.on('request', app)
  realtime = await attachRealtime(server, app, config)
  const password = randomUUID(), passwordHash = await hashPassword(password)
  const parent = await User.create({ name: 'Phụ huynh kiểm thử', role: 'parent', emailNormalized: 'message-parent@example.test', passwordHash })
  const tutor = await User.create({ name: 'Gia sư kiểm thử', role: 'tutor', emailNormalized: 'message-tutor@example.test', passwordHash,
    profile: { location: 'Hà Nội', offers: [{ subject: 'Toán', level: 'Lớp 9', fee: 150000, minutes: 90 }] } })
  await collection('verification').insertOne({ _id: tutor.id, status: 'verified' })
  await transaction(session => postTokens({ tutorId: tutor.id, type: 'purchase', reference: 'message-ui-test-credit' }, session))
  browser = await chromium.launch({ channel: 'chrome', headless: true })

  async function login(user, width = 1366) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const csrf = (await (await context.request.get(origin + '/api/auth/csrf')).json()).csrfToken
    const response = await context.request.post(origin + '/api/auth/login', { headers: { Origin: origin, 'x-csrf-token': csrf }, data: { email: user.emailNormalized, password } })
    assert.equal(response.status(), 200)
    const actor = { page: await context.newPage(), user }
    actor.page.setDefaultTimeout(12000)
    actor.page.on('pageerror', error => errors.push(error.message))
    actor.page.on('websocket', ws => ws.on('framereceived', frame => frames.push({ role: user.role, payload: String(frame.payload) })))
    return actor
  }
  async function mutate(actor, path, data) {
    const api = actor.page.context().request
    const token = (await (await api.get(origin + '/api/auth/csrf')).json()).csrfToken
    const response = await api.post(origin + path, { headers: { Origin: origin, 'x-csrf-token': token, 'x-active-role': actor.user.role }, data })
    assert.ok(response.ok(), path + ': ' + response.status() + ' ' + await response.text())
    return response.json()
  }
  async function gotoLive(actor, path) {
    currentPage = actor.page
    const connected = actor.page.waitForEvent('websocket', { predicate: ws => ws.url().includes('/socket.io/') })
      .then(ws => ws.waitForEvent('framereceived', { predicate: frame => String(frame.payload).startsWith('40{') }))
    await Promise.all([connected, actor.page.goto(origin + path)])
  }
  async function clearNotices(actor) {
    const notices = await (await actor.page.context().request.get(origin + '/api/notifications')).json()
    if (notices.items.length) await mutate(actor, '/api/notifications/read', { ids: notices.items.map(item => item._id) })
  }
  async function send(actor, text) {
    currentPage = actor.page
    await actor.page.getByLabel('Tin nhắn', { exact: true }).fill(text)
    await actor.page.getByRole('button', { name: 'Gửi', exact: true }).click()
    await actor.page.getByText('Đã gửi', { exact: true }).waitFor()
  }
  async function capture(actor, name) {
    currentPage = actor.page
    assert.ok(await actor.page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1)
    await actor.page.screenshot({ path: join(artifacts, name + '.png'), fullPage: true })
  }
  async function openMessageNotice(actor, name) {
    await actor.page.locator('.notification-bell__count').filter({ hasText: /^1$/ }).waitFor()
    await actor.page.getByRole('button', { name: /^Thông báo/ }).click()
    await actor.page.locator('.notification-bell__panel li.is-unread').getByRole('button').filter({ hasText: 'Bạn có tin nhắn mới' }).waitFor()
    await capture(actor, name)
    await actor.page.locator('.notification-bell__panel li.is-unread').getByRole('button').filter({ hasText: 'Bạn có tin nhắn mới' }).click()
    await actor.page.waitForURL('**/connections?id=' + connection._id)
    await actor.page.locator('.notification-bell__count').waitFor({ state: 'hidden' })
  }

  let p = await login(parent)
  const t = await login(tutor)
  const connection = await mutate(p, '/api/connections', { targetId: tutor.id, requestId: randomUUID() })
  await mutate(t, '/api/connections/' + connection._id + '/actions', { action: 'accept', version: connection.version })
  await clearNotices(p); await clearNotices(t)
  const walletBefore = await readWallet(tutor.id)
  await gotoLive(p, '/connections?id=' + connection._id)
  await gotoLive(t, '/support')
  await send(p, 'Mình muốn trao đổi về lịch học của con.')
  await t.page.locator('.notification-bell__count').filter({ hasText: /^1$/ }).waitFor()
  assert.equal(await p.page.locator('.notification-bell__count').count(), 0)
  assert.ok(frames.some(frame => frame.role === 'tutor' && frame.payload.includes('notification:changed')))
  checks.push('receiver-on-another-page-gets-realtime-bell-sender-does-not')

  const first = await collection('messages').findOne({ connectionId: connection._id })
  const receipt = await collection('messageRequests').findOne({ messageId: first._id })
  const repeated = await mutate(p, '/api/connections/' + connection._id + '/messages', { requestId: receipt._id.split(':').at(-1), text: first.text })
  assert.equal(repeated._id, first._id)
  assert.equal(await collection('notifications').countDocuments({ type: 'messageReceived', reference: connection._id }), 1)
  checks.push('http-retry-of-socket-message-does-not-repeat-notification')
  await openMessageNotice(t, 'tutor-bell-desktop')
  await t.page.locator('.chat-message').getByText(first.text, { exact: true }).waitFor()
  checks.push('bell-opens-correct-conversation-and-marks-only-notice-read')

  await send(t, 'Mình đã nhận được yêu cầu trao đổi lịch học.')
  await openMessageNotice(p, 'parent-bell-desktop')
  await p.page.locator('.chat-message').getByText('Mình đã nhận được yêu cầu trao đổi lịch học.', { exact: true }).waitFor()
  checks.push('reverse-direction-and-receiver-in-open-chat-also-get-bell')
  await p.page.context().close()
  await send(t, 'Mình gửi lại lịch học để bạn xem khi trực tuyến.')
  const offline = await collection('notifications').find({ recipientId: parent.id, recipientRole: 'parent', type: 'messageReceived', readAt: null }).toArray()
  assert.equal(offline.length, 1)
  p = await login(parent, 375)
  await gotoLive(p, '/support')
  await openMessageNotice(p, 'parent-bell-mobile-after-offline')
  await p.page.locator('.chat-message').getByText('Mình gửi lại lịch học để bạn xem khi trực tuyến.', { exact: true }).waitFor()
  checks.push('offline-recipient-loads-persisted-notice-on-mobile-and-opens-chat')
  await capture(p, 'parent-mobile-conversation')
  assert.deepEqual(await readWallet(tutor.id), walletBefore)
  assert.equal(await collection('notifications').countDocuments({ type: 'messageReceived', reference: connection._id }), 3)
  checks.push('three-messages-three-notices-token-wallet-unchanged')
  assert.deepEqual(errors, [])
  await writeFile(join(artifacts, 'results.json'), JSON.stringify({ checks, errors }, null, 2))
  console.log(JSON.stringify({ artifacts, checks: checks.length, errors }))
} catch (error) {
  await currentPage?.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {})
  console.error('Artifacts:', artifacts)
  throw error
} finally {
  await browser?.close(); await realtime?.close()
  await new Promise(resolve => server.close(resolve))
  await disconnectDatabase(); await repl.stop()
}
