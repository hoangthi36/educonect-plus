import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ root: 'client', server: { host: '127.0.0.1', port: 0 } })
await server.listen()
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage()
  page.setDefaultTimeout(30000)
  let count = 0
  const items = Array.from({ length: 4 }, (_, i) => ({
    parentName: 'Nguyễn T***', rating: 4.5, comment: 'Nhận xét ' + i, submittedAt: '2026-12-20',
  }))
  await page.route('**/api/**', route => {
    const { pathname, searchParams } = new URL(route.request().url())
    if (pathname === '/api/tutors/demo') return route.fulfill({ json: {
      id: 'demo', name: 'Gia sư', ratingAvg: count ? 4.78 : 0, ratingCount: count,
      criteriaSummary: [{ code: 'clarity', avg: 4, count: 1 }],
    } })
    if (pathname === '/api/reviews/tutor/demo') {
      const next = searchParams.get('cursor')
      return route.fulfill({ json: {
        items: count === 1 ? [] : next ? items.slice(3) : items.slice(0, 3),
        nextCursor: count > 1 && !next ? 'more' : null,
      } })
    }
    return route.fulfill({ status: 401, json: {} })
  })
  for (count of [0, 1, 24]) {
    await page.goto(server.resolvedUrls.local[0] + 'tutors/demo', { waitUntil: 'domcontentloaded' })
    const card = page.locator('article').filter({ hasText: 'Đánh giá từ phụ huynh' })
    await card.waitFor()
    assert.equal(await card.locator('.criteria-list').count(), 0)
    if (!count) {
      assert.match(await card.innerText(), /Gia sư chưa có đánh giá/)
      assert.equal(await card.locator('.review-stars').count(), 0)
      continue
    }
    assert.match(await card.innerText(), /4\.8/)
    assert.ok((await card.innerText()).includes(count + ' lượt đánh giá'))
    await card.getByRole('status').waitFor({ state: 'hidden' })
    const reviews = card.locator('li')
    assert.equal(await reviews.count(), count === 1 ? 0 : 3)
    if (count === 24) {
      await card.getByText('Xem thêm').click()
      await card.getByText('Nhận xét 3').waitFor()
      assert.equal(await reviews.count(), 4)
      assert.equal(await card.getByText('Xem thêm').count(), 0)
    }
  }
  console.log('Public review UI passed')
} finally {
  await browser?.close()
  await server.close()
}
