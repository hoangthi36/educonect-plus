import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canBrowseTutors,
  getFooterExploreLinks,
  getPrimaryNavItems,
} from './navigation.js'

test('canBrowseTutors chặn vai trò gia sư và cho phép khách hoặc phụ huynh', () => {
  assert.equal(canBrowseTutors('tutor'), false)
  assert.equal(canBrowseTutors('parent'), true)
  assert.equal(canBrowseTutors('admin'), true)
  assert.equal(canBrowseTutors(undefined), true)
})

test('menu và footer của gia sư ẩn /tutors và giữ Nhu cầu học, Kết nối, Token', () => {
  const nav = getPrimaryNavItems('tutor')
  const footer = getFooterExploreLinks('tutor')

  assert.equal(nav.some((item) => item.to === '/tutors'), false)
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
