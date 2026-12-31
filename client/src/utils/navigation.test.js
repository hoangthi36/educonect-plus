import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canBrowseTutors,
  getFooterExploreLinks,
  getPrimaryNavItems,
} from './navigation.js'

test('canBrowseTutors cho phép gia sư xem danh mục công khai', () => {
  assert.equal(canBrowseTutors('tutor'), true)
  assert.equal(canBrowseTutors('parent'), true)
  assert.equal(canBrowseTutors('admin'), true)
  assert.equal(canBrowseTutors(undefined), true)
})

test('menu gia sư có danh mục công khai; footer giữ điều hướng nghiệp vụ', () => {
  const nav = getPrimaryNavItems('tutor')
  const footer = getFooterExploreLinks('tutor')

  assert.equal(nav.some((item) => item.to === '/tutors'), true)
  assert.equal(footer.some((item) => item.to === '/tutors'), false)
  assert.equal(nav.some((item) => item.to === '/posts'), true)
  assert.equal(nav.some((item) => item.to === '/connections'), true)
  assert.equal(nav.some((item) => item.to === '/tutor/credits'), true)
  assert.equal(footer.some((item) => item.to === '/tutor/credits'), true)
})

test('menu phụ huynh và khách giữ /tutors và /posts', () => {
  const parentNav = getPrimaryNavItems('parent')
  assert.equal(parentNav.some((item) => item.to === '/tutors'), true)
  assert.equal(parentNav.some((item) => item.to === '/connections'), true)

  const guestNav = getPrimaryNavItems(undefined)
  assert.equal(guestNav.some((item) => item.to === '/tutors'), true)
  assert.equal(guestNav.some((item) => item.to === '/posts'), true)
})
