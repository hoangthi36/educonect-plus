import assert from 'node:assert/strict'
import test from 'node:test'
import { canConnectFromPost, formatPostDate } from './postFormat.js'

test('canConnectFromPost kiểm tra đúng quyền gửi yêu cầu từ bài đăng theo vai trò và trạng thái', () => {
  const parent = { id: 'p1', role: 'parent' }
  const tutor = { id: 't1', role: 'tutor' }
  const admin = { id: 'a1', role: 'admin' }

  const tutorPromo = { _id: 'post-t', kind: 'tutor_promo', status: 'published', authorId: 't1' }
  const parentNeed = { _id: 'post-p', kind: 'parent_need', status: 'published', authorId: 'p1' }

  assert.equal(canConnectFromPost(null, tutorPromo), false)
  assert.equal(canConnectFromPost(admin, tutorPromo), false)
  assert.equal(canConnectFromPost(parent, tutorPromo), true)
  assert.equal(canConnectFromPost(tutor, parentNeed), true)

  // Chặn tự kết nối & sai chiều vai trò
  assert.equal(canConnectFromPost(tutor, tutorPromo), false)
  assert.equal(canConnectFromPost(parent, parentNeed), false)
  assert.equal(canConnectFromPost({ id: 't2', role: 'tutor' }, tutorPromo), false)
  assert.equal(canConnectFromPost({ id: 'p2', role: 'parent' }, parentNeed), false)

  // Chặn bài chưa công khai hoặc đã đóng
  assert.equal(canConnectFromPost(parent, { ...tutorPromo, status: 'closed' }), false)
  assert.equal(canConnectFromPost(parent, { ...tutorPromo, status: 'pending' }), false)
})

test('formatPostDate định dạng mốc thời gian hoặc trả gạch ngang khi rỗng', () => {
  assert.equal(formatPostDate(null), '—')
  assert.equal(formatPostDate('not-a-date'), '—')
  const formatted = formatPostDate('2026-12-18T10:00:00.000Z')
  assert.ok(formatted.includes('18'))
  assert.ok(formatted.includes('2026'))
})
