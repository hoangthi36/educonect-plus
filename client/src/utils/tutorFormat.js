export const documentKindLabels = Object.freeze({
  student: 'Thẻ sinh viên',
  degree: 'Bằng cấp',
  certificate: 'Chứng chỉ',
})

export const criteriaLabels = Object.freeze({
  clarity: 'Khả năng truyền đạt',
  preparation: 'Chuẩn bị và tổ chức',
  commitment: 'Trách nhiệm và giao tiếp',
  support: 'Hỗ trợ học sinh',
  progress: 'Tiến độ học tập',
})

export const sortOptions = Object.freeze([
  { value: 'relevance', label: 'Phù hợp & uy tín' },
  { value: 'price_asc', label: 'Học phí: thấp đến cao' },
  { value: 'price_desc', label: 'Học phí: cao đến thấp' },
  { value: 'distance', label: 'Gần nhất' },
])

export const levelSuggestions = Object.freeze([
  'Tiểu học',
  'Lớp 6',
  'Lớp 7',
  'Lớp 8',
  'Lớp 9',
  'Lớp 10',
  'Lớp 11',
  'Lớp 12',
  'Luyện thi 10',
  'Luyện thi THPT',
  'IELTS',
  'TOEIC',
  'Giao tiếp',
  'JLPT N5',
])

export function formatVnd(value) {
  if (!Number.isFinite(value)) return ''
  return `${new Intl.NumberFormat('vi-VN').format(value)} VNĐ`
}

export function formatRating(ratingAvg, ratingCount) {
  if (!ratingCount || !Number.isFinite(ratingAvg)) return 'Chưa có đánh giá'
  return `${ratingAvg.toFixed(1)} ★ (${ratingCount} phụ huynh)`
}

export function formatDistance(distanceKm) {
  if (!Number.isFinite(distanceKm)) return ''
  return distanceKm < 1 ? '< 1 km' : `${distanceKm.toFixed(1)} km`
}

export function buildActiveFilterChips(filters = {}) {
  const chips = []
  const text = (key) => (typeof filters[key] === 'string' ? filters[key].trim() : '')

  if (text('q')) chips.push({ key: 'q', label: `Từ khóa: ${text('q')}`, removeKeys: ['q'] })
  if (text('subject')) chips.push({ key: 'subject', label: `Môn: ${text('subject')}`, removeKeys: ['subject'] })
  if (text('level')) chips.push({ key: 'level', label: `Trình độ: ${text('level')}`, removeKeys: ['level'] })
  if (text('location')) chips.push({ key: 'location', label: `Khu vực: ${text('location')}`, removeKeys: ['location'] })

  if (text('minPrice')) {
    const minVal = Number(text('minPrice'))
    chips.push({
      key: 'minPrice',
      label: Number.isFinite(minVal) && minVal > 0 ? `Từ ${formatVnd(minVal)}` : `Giá từ: ${text('minPrice')}`,
      removeKeys: ['minPrice'],
    })
  }

  if (text('maxPrice')) {
    const maxVal = Number(text('maxPrice'))
    chips.push({
      key: 'maxPrice',
      label: Number.isFinite(maxVal) && maxVal > 0 ? `Đến ${formatVnd(maxVal)}` : `Giá đến: ${text('maxPrice')}`,
      removeKeys: ['maxPrice'],
    })
  }

  const hasCoords = Boolean(text('lat') && text('lng'))
  if (hasCoords) {
    chips.push({
      key: 'coords',
      label: 'Đã bật vị trí',
      removeKeys: ['lat', 'lng', 'near', 'radius'],
    })
    if (text('near') === 'true' || text('near') === '1') {
      chips.push({ key: 'near', label: 'Ưu tiên gần', removeKeys: ['near'] })
    }
    if (text('radius')) {
      chips.push({ key: 'radius', label: `Trong ${text('radius')} km`, removeKeys: ['radius'] })
    }
  }

  return chips
}
