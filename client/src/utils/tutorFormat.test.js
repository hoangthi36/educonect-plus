import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildActiveFilterChips,
  formatDistance,
  formatRating,
  formatVnd,
} from './tutorFormat.js'

test('formatVnd định dạng số tiền hợp lệ và bỏ qua giá trị rỗng', () => {
  assert.match(formatVnd(200000), /^200[.,]000 VNĐ$/)
  assert.equal(formatVnd(null), '')
  assert.equal(formatVnd(undefined), '')
  assert.equal(formatVnd(Number.NaN), '')
})

test('formatRating hiển thị Chưa có đánh giá khi N = 0 hoặc thiếu điểm', () => {
  assert.equal(formatRating(null, 0), 'Chưa có đánh giá')
  assert.equal(formatRating(4.8, 0), 'Chưa có đánh giá')
  assert.equal(formatRating(null, 3), 'Chưa có đánh giá')
  assert.equal(formatRating(4.75, 10), '4.8 ★ (10 phụ huynh)')
})

test('formatDistance định dạng khoảng cách dưới 1 km và từ 1 km trở lên', () => {
  assert.equal(formatDistance(null), '')
  assert.equal(formatDistance(0.45), '< 1 km')
  assert.equal(formatDistance(3.26), '3.3 km')
})

test('buildActiveFilterChips tạo đúng chip và bỏ near/radius khi thiếu tọa độ', () => {
  const withoutCoords = buildActiveFilterChips({
    subject: 'Toán',
    near: 'true',
    radius: '10',
  })
  assert.deepEqual(withoutCoords, [
    { key: 'subject', label: 'Môn: Toán', removeKeys: ['subject'] },
  ])

  const withAll = buildActiveFilterChips({
    q: 'Minh',
    subject: 'Toán',
    level: 'Lớp 9',
    location: 'Hà Nội',
    minPrice: '150000',
    maxPrice: '250000',
    lat: '21.0150',
    lng: '105.8250',
    near: 'true',
    radius: '10',
  })
  assert.deepEqual(
    withAll.map((item) => item.key),
    ['q', 'subject', 'level', 'location', 'minPrice', 'maxPrice', 'coords', 'near', 'radius'],
  )
  assert.deepEqual(withAll.find((item) => item.key === 'coords').removeKeys, ['lat', 'lng', 'near', 'radius'])
})
