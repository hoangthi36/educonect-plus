/* global document, window, innerWidth, getComputedStyle */
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { chromium } from 'playwright-core'

// These fixtures are isolated from the database; sample revenue is labelled Giả lập.
const artifacts = await mkdtemp(join(tmpdir(), 'educonect-admin-layout-'))
console.log('Screenshots:', artifacts)
const server = await preview({ configFile: false,
  root: fileURLToPath(new URL('../../client/', import.meta.url)),
  preview: { host: '127.0.0.1', port: 0, open: false },
})
const origin = `http://127.0.0.1:${server.httpServer.address().port}`
const permissions = ['dashboard', 'accounts', 'verification', 'posts', 'connections', 'tokens', 'refunds', 'cases', 'policies', 'support', 'audit']
const series = Array.from({ length: 12 }, (_, index) => ({
  month: `2026-${String(index + 1).padStart(2, '0')}`, label: `${index + 1}/2026`,
  amount: (index % 5 + 1) * 180000, orderCount: (index % 5 + 1) * 3,
}))
const overview = {
  snapshotAt: '2026-12-27T07:30:00Z', range: { from: '2026-01', to: '2026-12', timezone: 'Asia/Ho_Chi_Minh' },
  users: { uniqueClients: 1482, parent: { total: 1048, active: 1029, disabled: 19 }, tutor: { total: 512, active: 489, locked: 4, disabled: 19 } },
  counters: { pendingVerifications: 12, openCases: 7 },
  revenue: { simulated: true, series, totalAmount: series.reduce((sum, item) => sum + item.amount, 0), totalOrders: 99 },
  queues: [
    { id: 'sample-verification', type: 'verification', typeLabel: 'Hồ sơ gia sư', title: 'Xét duyệt hồ sơ gia sư Nguyễn Minh Anh', status: 'Chờ duyệt', createdAt: '2026-12-27T01:15:00Z', to: '/admin/verifications' },
    { id: 'sample-post', type: 'post', typeLabel: 'Bài đăng', title: 'Tìm gia sư Toán lớp 12 tại quận Bình Thạnh, học hai buổi mỗi tuần', status: 'Chờ duyệt', createdAt: '2026-12-27T02:20:00Z', to: '/admin/posts' },
    { id: 'sample-case', type: 'moderation_case', typeLabel: 'Vụ việc', title: 'Kiểm tra phản ánh về lịch học và nội dung trao đổi giữa hai bên', status: 'Đang xử lý', createdAt: '2026-12-27T03:45:00Z', to: '/admin/cases' },
  ],
  quality: { confirmedInPeriod: 128, activeClasses: 86, endedInPeriod: 24, confirmedCasesInPeriod: 3, refundedTokensInPeriod: 6 },
}
const records = Array.from({ length: 45 }, (_, index) => ({
  _id: `audit:${index}`, source: 'adminAudit', actorId: 'internal-admin-identifier',
  targetId: 'internal-target-identifier', referenceId: 'internal-reference-identifier',
  actorName: ['Nguyễn Minh Anh', 'Trần Thanh Bình', 'Lê Phương Thảo'][index % 3],
  targetType: ['post', 'account', 'verification'][index % 3],
  action: ['create', 'disable_account', 'verification_approved'][index % 3],
  reason: ['Kiểm tra nội dung và công bố bài đăng hợp lệ.', 'Xác minh phản ánh, đối chiếu thông tin và ghi nhận kết quả xử lý theo quy định.', 'Hồ sơ đã đầy đủ giấy tờ cần thiết.'][index % 3],
  createdAt: '2026-12-27T07:30:00Z', before: { status: 'pending' }, after: { status: 'approved' },
}))
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage()
  const errors = []
  const requests = []
  let failNextPage = false
  let emptyAudit = false
  let revenueScenario = 'normal'
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url())
    let payload
    let status = 200
    if (url.pathname === '/api/auth/me') payload = { user: { id: 'layout-test', role: 'admin', name: 'Quản trị viên thử nghiệm', email: 'admin@example.test', permissions } }
    else if (url.pathname === '/api/admin/badges') payload = { badges: { verifications: 12, posts: 4, cases: 7 } }
    else if (url.pathname === '/api/notifications') payload = { items: [], unreadCount: 0 }
    else if (url.pathname === '/api/admin/overview') {
      payload = structuredClone(overview)
      if (url.searchParams.get('months') === '24') payload.revenue.series = [...series.map(item => ({ ...item, month: item.month.replace('2026', '2025') })), ...series]
      if (revenueScenario !== 'normal') {
        payload.revenue.series = series.map((item, index) => ({ ...item,
          amount: revenueScenario === 'sparse' && index === 2 ? 900000
            : revenueScenario === 'sparse' && index === 4 ? 180000
              : revenueScenario === 'single' && index === 11 ? 900000 : 0,
          orderCount: revenueScenario === 'sparse' && [2, 4].includes(index) ? 3
            : revenueScenario === 'single' && index === 11 ? 3 : 0,
        })).reverse()
        payload.revenue.totalAmount = payload.revenue.series.reduce((sum, item) => sum + item.amount, 0)
        payload.revenue.totalOrders = payload.revenue.series.reduce((sum, item) => sum + item.orderCount, 0)
      }
    } else if (url.pathname === '/api/admin/audit') {
      requests.push(url)
      const start = Number(url.searchParams.get('cursor') || 0)
      const items = emptyAudit ? [] : records.slice(start, start + 20)
      payload = { items, total: emptyAudit ? 0 : records.length, nextCursor: !emptyAudit && start + 20 < records.length ? String(start + 20) : null }
      if (start && failNextPage) { status = 503; payload = { error: { message: 'Không thể tải trang tiếp theo.' } } }
    } else { status = 503; payload = { error: { message: 'Trang thử bố cục, không kết nối dữ liệu thật.' } } }
    return route.fulfill({ status, json: payload })
  })
  async function visit(path) {
    await page.goto(origin + path)
    await page.locator('.admin-content').waitFor()
  }
  async function checkFrame(width) {
    const box = await page.evaluate(() => {
      const rect = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { x: r.x, width: r.width } }
      return { sidebar: rect('.admin-sidebar'), main: rect('.admin-main'), content: rect('.admin-content'), scroll: document.documentElement.scrollWidth, viewport: innerWidth }
    })
    assert.equal(Math.round(box.sidebar.width), 220)
    assert.equal(Math.round(box.main.x), 220)
    assert.equal(Math.round(box.main.width), width - 220)
    assert.equal(Math.round(box.content.width), Math.min(1280, width - 220))
    assert.equal(Math.round(box.content.x), 220 + (width - 220 - box.content.width) / 2)
    assert(box.scroll <= width, JSON.stringify(box))
    assert.equal(await page.locator('.admin-content').evaluate(el => getComputedStyle(el).paddingLeft), '24px')
    const smallText = await page.locator('.admin-shell :is(p,span,small,label,input,select,textarea,button,a,td,th,dt,dd,summary,code,time,pre)').evaluateAll(items => items
      .filter(item => item.getClientRects().length && getComputedStyle(item).visibility !== 'hidden' && parseFloat(getComputedStyle(item).fontSize) < 14)
      .map(item => item.outerHTML.slice(0, 100)))
    assert.deepEqual(smallText, [])
  }
  for (const width of [1366, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    await visit('/admin')
    await page.locator('.admin-stat-card').first().waitFor()
    await checkFrame(width)
    const kpis = await page.locator('.admin-stat-card').evaluateAll(items => items.map(item => item.getBoundingClientRect().y))
    assert.equal(new Set(kpis).size, 1)
    assert.equal(kpis.length, 4)
    assert.deepEqual(await page.locator('.admin-stat-card').evaluateAll(items => items.map(item => item.getAttribute('href'))),
      ['/admin/parents', '/admin/tutors', '/admin/verifications', '/admin/cases'])
    const metrics = await page.locator('.admin-quality-grid > div').evaluateAll(items => items.map(item => item.getBoundingClientRect().y))
    assert.equal(new Set(metrics).size, 1)
    assert.equal(metrics.length, 5)
    assert.equal(await page.locator('.revenue-bars').evaluate(el => el.getBoundingClientRect().height), 240)
    assert.equal(await page.getByText('Giả lập', { exact: true }).count(), 1)
    const order = await page.locator('.admin-stats, .admin-queue, .revenue-chart, .admin-quality-grid').evaluateAll(items => items.map(item => item.getBoundingClientRect().y))
    assert(order.every((y, index) => !index || y > order[index - 1]))
    await page.locator('.revenue-bar').nth(2).hover()
    assert((await page.locator('.revenue-tooltip').innerText()).includes('03/2026'))
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await page.screenshot({ path: join(artifacts, `overview-${width}.png`), fullPage: true })
    await visit('/admin/audit')
    await page.locator('.admin-audit-table tbody tr').first().waitFor()
    await checkFrame(width)
    assert.equal(await page.locator('.admin-audit-table tbody tr').count(), 20)
    const filters = await page.locator('.admin-audit-filters input, .admin-audit-filters select').evaluateAll(items => items.map(item => item.getBoundingClientRect().y))
    assert.equal(new Set(filters).size, 1)
    const tableText = await page.locator('.admin-audit-table').innerText()
    assert(!/internal-|adminAudit|audit:|disable_account/.test(tableText))
    assert(tableText.includes('27/12/2026 14:30'))
    assert.equal(await page.locator('.admin-audit-table time').first().evaluate(el => getComputedStyle(el).whiteSpace), 'nowrap')
    await page.screenshot({ path: join(artifacts, `audit-${width}.png`), fullPage: true })
    await page.locator('.admin-audit-table button').first().click()
    await page.getByRole('dialog').waitFor()
    assert((await page.getByRole('dialog').innerText()).includes('adminAudit'))
    assert.equal(await page.getByRole('dialog').evaluate(el => Math.round(el.getBoundingClientRect().right)), width)
    await page.screenshot({ path: join(artifacts, `audit-detail-${width}.png`) })
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
  }
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click()
  await page.getByText('Trang 2 / 3', { exact: true }).waitFor()
  assert.equal(await page.locator('.admin-audit-table tbody tr').count(), 20)
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click()
  await page.getByText('Trang 3 / 3', { exact: true }).waitFor()
  assert.equal(await page.locator('.admin-audit-table tbody tr').count(), 5)
  assert(await page.getByRole('button', { name: 'Trang sau', exact: true }).isDisabled())
  const loadedRequests = requests.length
  await page.getByRole('button', { name: 'Trang trước', exact: true }).click()
  await page.getByText('Trang 2 / 3', { exact: true }).waitFor()
  assert.equal(requests.length, loadedRequests)
  await page.getByLabel('Từ ngày', { exact: true }).fill('01/12/2026')
  await page.getByLabel('Từ ngày', { exact: true }).press('Tab')
  await page.waitForResponse(response => response.url().includes('/api/admin/audit?') && response.url().includes('from=2026-12-01'))
  await page.getByText('Trang 1 / 3', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('Từ ngày', { exact: true }).inputValue(), '01/12/2026')
  await page.locator('.admin-audit-advanced summary').click()
  await page.getByLabel('Thao tác', { exact: true }).selectOption('create')
  await page.waitForResponse(response => response.url().includes('action=create'))
  assert(requests.every(url => url.searchParams.get('limit') === '20'))
  failNextPage = true
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click()
  await page.getByRole('alert').waitFor()
  assert.equal(await page.locator('.admin-audit-table tbody tr').count(), 20)
  assert.equal(await page.getByText('Trang 1 / 3', { exact: true }).count(), 1)
  failNextPage = false
  await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click()
  await page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/audit' && new URL(response.url()).search === '?limit=20')
  await page.getByText('Trang 1 / 3', { exact: true }).waitFor()
  assert.equal(await page.locator('.admin-audit-table tbody tr').count(), 20)
  emptyAudit = true
  await page.getByLabel('Tìm kiếm', { exact: true }).fill('Không có kết quả')
  await page.getByText('Không có nhật ký khớp bộ lọc hiện tại.', { exact: true }).waitFor()

  for (const width of [1024, 820, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    await visit('/admin')
    await page.locator('.admin-stat-card').first().waitFor()
    const columns = await page.locator('.admin-stats').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)
    assert.equal(columns, width > 640 ? 2 : 1)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await page.setViewportSize({ width: 1366, height: 1000 })
  await visit('/admin?months=24')
  await page.locator('.revenue-bars').waitFor()
  assert.equal(await page.locator('.revenue-bar').count(), 12)
  assert.equal(await page.locator('.revenue-bar__label-full').first().innerText(), '01/2025')
  assert.equal(await page.locator('.revenue-bar__label-full').last().innerText(), '12/2025')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('link', { name: /Phụ huynh/ }).last().click()
  await page.waitForURL(origin + '/admin/parents')
  for (const path of ['/admin/parents', '/admin/tutors', '/admin/verifications', '/admin/posts', '/admin/connections', '/admin/tokens', '/admin/refunds', '/admin/cases', '/admin/report-policies', '/admin/support']) {
    for (const width of [1366, 1920]) {
      await page.setViewportSize({ width, height: 1000 })
      await visit(path)
      await page.locator('.admin-content').getByText('Trang thử bố cục, không kết nối dữ liệu thật.', { exact: false }).first().waitFor({ state: 'attached' })
      await checkFrame(width)
    }
  }
  for (const width of [1366, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    revenueScenario = 'sparse'
    await visit('/admin')
    await page.locator('.revenue-bars').waitFor()
    assert.equal(await page.locator('.revenue-bar').count(), 10)
    assert.equal(await page.locator('.revenue-bar__label-full').first().innerText(), '03/2026')
    const emptyMonth = page.locator('.revenue-bar--empty').filter({ hasText: '04/2026' })
    assert.equal(await emptyMonth.count(), 1)
    assert.equal(await emptyMonth.locator('.revenue-bar__track, .revenue-bar__fill, .revenue-bar__value').count(), 0)
    assert.equal(await emptyMonth.evaluate(el => getComputedStyle(el).borderWidth), '0px')
    assert.equal(await emptyMonth.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)')
    assert.equal(await page.locator('.revenue-bar__value').first().innerText(), '900k')
    await page.getByText('Chỉ tính đơn đã xác nhận (đang giả lập)', { exact: true }).waitFor()
    await page.locator('.revenue-table-details summary').click()
    assert.equal(await page.locator('.revenue-table-details tbody tr').count(), 2)
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await page.screenshot({ path: join(artifacts, `revenue-sparse-${width}.png`), fullPage: true })
    revenueScenario = 'single'
    await visit('/admin')
    await page.locator('.revenue-single-month').waitFor()
    assert.equal(await page.locator('.revenue-bars, .revenue-tooltip').count(), 0)
    assert.equal(await page.locator('.revenue-chart__header h2').innerText(), '900.000 VNĐ')
    assert.equal(await page.locator('.revenue-chart__header p').innerText(), '3 đơn đã xác nhận trong kỳ')
    await page.locator('.revenue-table-details summary').click()
    assert.equal(await page.locator('.revenue-table-details tbody tr').count(), 1)
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await page.screenshot({ path: join(artifacts, `revenue-single-${width}.png`), fullPage: true })
    await page.locator('.revenue-single-month').getByRole('button', { name: 'Mở giao dịch', exact: true }).click()
    await page.waitForURL(origin + '/admin/tokens?month=2026-12')
    revenueScenario = 'empty'
    await visit('/admin')
    await page.getByText('Chưa có giao dịch', { exact: true }).waitFor()
    assert.equal(await page.locator('.revenue-bars, .revenue-table-details table, .revenue-single-month').count(), 0)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  assert.deepEqual(errors, [])
  console.log('PASS: admin layout/routing, audit pagination, revenue sparse/single/empty states, 12-month axis limit, 900k labels and transaction links at 1366/1920.')
  console.log('Screenshots:', artifacts)
} finally {
  await browser?.close()
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()))
}
