import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { chromium } from 'playwright-core'

// Exercise the built client with isolated API fixtures; no database is accessed.
const server = await preview({
  configFile: false,
  root: fileURLToPath(new URL('../../client/', import.meta.url)),
  preview: { host: '127.0.0.1', port: 0, open: false },
})
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const allPermissions = ['dashboard', 'accounts', 'verification', 'posts', 'connections', 'tokens', 'refunds', 'cases', 'policies', 'support', 'audit']
  let user = { id: 'admin-routing-test', name: 'Admin Test', email: 'admin@example.test', role: 'admin', permissions: allPermissions }
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    const status = path === '/api/auth/me' ? (user ? 200 : 401)
      : ['/api/admin/badges', '/api/notifications'].includes(path) ? 200 : 503
    const payload = path === '/api/auth/me' ? { user }
      : path === '/api/admin/badges' ? { badges: {} }
        : path === '/api/notifications' ? { items: [], unreadCount: 0 }
          : { error: { message: 'Isolated routing check' } }
    return route.fulfill({ status, json: payload })
  })
  async function visit(path, expected = path) {
    await page.goto(origin + path)
    await page.waitForURL(origin + expected)
    await page.locator('.admin-shell').waitFor()
    assert.equal(await page.locator('.operations-shell').count(), 0)
  }

  await visit('/admin')
  assert.equal(await page.locator('.admin-topbar h1').innerText(), 'Tổng quan')
  const links = await page.locator('.admin-nav a').evaluateAll(items => items.map(item => item.getAttribute('href')))
  assert.equal(links.length, 12)
  assert(links.every(link => !link.includes('/console')))
  for (const link of links) await visit(link)
  await visit('/admin/console', '/admin')
  await visit('/admin/console/posts?status=pending#queue', '/admin/posts?status=pending#queue')
  await page.reload()
  await page.locator('.admin-shell').waitFor()
  await visit('/admin/payments?q=PAY-123', '/admin/tokens?q=PAY-123')
  await visit('/admin/ledger?type=refund&q=CON-123#entry', '/admin/tokens?type=refund&q=CON-123&tab=ledger#entry')
  assert.equal(await page.getByRole('tab', { name: 'Sổ bút toán' }).getAttribute('aria-selected'), 'true')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Mở menu quản trị', exact: true }).click()
  await page.locator('.admin-nav').getByRole('link', { name: 'Bài đăng', exact: true }).click()
  await page.waitForURL(origin + '/admin/posts')
  assert.equal(await page.locator('.admin-menu-toggle').getAttribute('aria-expanded'), 'false')

  user = { ...user, permissions: ['support'] }
  await visit('/admin', '/admin/support')
  assert.equal(await page.locator('.admin-nav a').count(), 1)
  await visit('/admin/tokens')
  await page.getByRole('heading', { name: 'Bạn chưa được cấp quyền mở mục Thanh toán và Token' }).waitFor()

  user = { ...user, permissions: [] }
  await page.goto(origin + '/admin')
  await page.getByRole('heading', { name: 'Bạn không có quyền mở trang này' }).waitFor()
  user = { ...user, role: 'parent' }
  await page.goto(origin + '/admin/posts')
  await page.getByRole('heading', { name: 'Bạn không có quyền mở trang này' }).waitFor()
  user = null
  await page.goto(origin + '/admin/console/posts?status=pending')
  await page.waitForURL(url => url.pathname === '/admin/login')
  assert.equal(new URL(page.url()).searchParams.get('next'), '/admin/posts?status=pending')
  assert.deepEqual(errors, [])
  console.log('Admin routing UI passed: 12 sections, legacy redirects, filters/hash, reload, mobile navigation and role guards.')
} finally {
  await browser?.close()
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()))
}
