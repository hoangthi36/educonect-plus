import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyPublicComment } from '../src/services/commentModeration.js'

test('nhận xét tiêu cực hợp lệ được công khai, không có xét số sao', () => {
  assert.equal(classifyPublicComment('Gia sư giải thích khó hiểu, con chưa tiến bộ.').status, 'approved')
  assert.equal(classifyPublicComment('').status, 'private')
})
test('chặn liên hệ, địa chỉ và số điện thoại viết cách', () => {
  for (const text of ['Gọi 0912345678', 'a@example.com', 'z a l o', 'Số nhà 12 ngõ 5', 'không chín một hai ba bốn năm sáu bảy tám']) assert.equal(classifyPublicComment(text).status, 'rejected', text)
})
test('dấu hiệu nguy cơ chỉ chuyển chờ xét, không tự kết luận vi phạm', () => {
  assert.equal(classifyPublicComment('Đồ ngu').status, 'pending')
  assert.equal(classifyPublicComment('CCCD của người đó').status, 'pending')
  assert.deepEqual(classifyPublicComment('Gia sư này có dấu hiệu lừa đảo.'), { status: 'pending', reason: 'Cáo buộc cần xác minh.', contact: false })
  assert.equal(classifyPublicComment('Gia sư có lời nói xúc phạm học sinh trong buổi học.').status, 'pending')
  assert.equal(classifyPublicComment('Gia sư đến muộn và chuẩn bị bài chưa tốt.').status, 'approved')
})
