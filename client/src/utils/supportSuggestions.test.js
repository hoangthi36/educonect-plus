import assert from 'node:assert/strict'
import test from 'node:test'
import { supportSuggestions, guideForQuestion } from './supportSuggestions.js'

test('không gợi ý từ dữ liệu chưa tải hoặc cho khách/tài khoản khóa', () => {
  assert.deepEqual(supportSuggestions({}), [])
  assert.deepEqual(supportSuggestions({ user: { id: 'a', role: 'tutor' } }), [])
  assert.deepEqual(supportSuggestions({ user: { role: 'tutor', tutorLocked: true }, availableTokens: 0 }), [])
})
test('gợi ý theo vai trò, số dư và đúng người nhận đề xuất', () => {
  const user = { id: 'a', role: 'tutor' }
  const rows = supportSuggestions({ user, verificationStatus: 'draft', availableTokens: 0, connections: [{ _id: 'c', status: 'chat', proposal: { author: 'b' } }] })
  assert.deepEqual(rows.map(row => row.key), ['VERIFY_PROFILE', 'TOKEN_GUIDE', 'CONFIRM_CLASS'])
  assert.equal(rows[2].to, '/connections?id=c')
  assert.equal(supportSuggestions({ user, verificationStatus: 'verified', availableTokens: 1, connections: [{ status: 'chat', proposal: { author: 'a' } }] }).length, 0)
})
test('không nhắc đánh giá trùng kỳ đã gửi, có đường dẫn hướng dẫn', () => {
  assert.equal(supportSuggestions({ user: { role: 'parent' }, reviewForm: { eligiblePeriodKey: 'P1', existingReviews: [{ periodKey: 'P1' }] } }).length, 0)
  assert.equal(guideForQuestion('Tôi cần làm gì để được xác minh?', 'tutor').to, '/tutor/dashboard#verification')
})
