import assert from 'node:assert/strict'
import { test } from 'node:test'
import { errorText, parseVnDate, shortCode, vnDate } from './uc10.js'

test('UC10 Vietnamese dates reject rollover dates and retain Vietnam local day', () => {
  assert.equal(vnDate(parseVnDate('27/12/2026 00:05')), '27/12/2026')
  assert.equal(parseVnDate('31/02/2026 12:00'), null)
  assert.equal(parseVnDate('27/12/2026 24:00'), null)
  assert.equal(parseVnDate('12/27/2026 12:00'), null)
  assert.ok(parseVnDate('29/02/2028', false))
})
test('UC10 case labels use short codes without exposing UUID', () => {
  assert.equal(shortCode('5effbc55-1f7d-4f28-a732-662a8bb73319'), 'VV-8BB73319')
  assert.equal(shortCode(null), 'Chưa có mã')
})
test('UC10 network errors are Vietnamese and field errors remain actionable', () => {
  assert.equal(errorText(new TypeError('Failed to fetch')), 'Mất kết nối với máy chủ. Vui lòng thử lại.')
  assert.equal(errorText({ fields: { description: 'Cần mô tả sự việc' } }), 'Cần mô tả sự việc')
})
