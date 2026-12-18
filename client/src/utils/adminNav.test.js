import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ADMIN_SECTIONS,
  findAdminSection,
  getAdminSectionMeta,
  getVisibleAdminGroups,
  hasAdminPermission,
} from './adminNav.js'

test('admin với permissions rỗng chỉ thấy Tổng quan trong nhóm Vận hành', () => {
  const groups = getVisibleAdminGroups([])
  assert.equal(groups.length, 1)
  assert.equal(groups[0].label, 'Vận hành')
  assert.deepEqual(groups[0].items.map((item) => item.key), ['overview'])
})

test('getVisibleAdminGroups lọc đúng các mục theo permissions và giữ 12 mục tách biệt khỏi Client', () => {
  assert.equal(ADMIN_SECTIONS.length, 12)
  assert.equal(ADMIN_SECTIONS.some((item) => item.to === '/tutors' || item.to === '/login'), false)

  const groups = getVisibleAdminGroups(['accounts', 'verification'])
  const keys = groups.flatMap((group) => group.items.map((item) => item.key))
  assert.deepEqual(keys, ['overview', 'verifications', 'parents', 'tutors'])
  assert.equal(hasAdminPermission(['accounts'], 'posts'), false)
  assert.equal(hasAdminPermission(['accounts'], null), true)
})

test('findAdminSection và getAdminSectionMeta khớp đúng route admin', () => {
  assert.equal(findAdminSection('/admin').key, 'overview')
  assert.equal(findAdminSection('/admin/').key, 'overview')
  assert.equal(findAdminSection('/admin/parents').key, 'parents')
  assert.equal(findAdminSection('/admin/cases/123').key, 'cases')
  assert.equal(findAdminSection('/admin/unknown').key, 'not-found')
  assert.equal(getAdminSectionMeta('report-policies').permission, 'policies')
  assert.equal(getAdminSectionMeta('missing'), null)
})
