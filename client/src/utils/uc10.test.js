import assert from 'node:assert/strict'
import { test } from 'node:test'
import { errorText, parseVnDate, shortCode, vnDate } from './uc10.js'
import { buildFinalReviewPayload, createEmptyReviewDraft } from './teachingForm.js'

test('UC10 Vietnamese dates reject rollover dates and retain Vietnam local day', () => {
  assert.equal(vnDate(parseVnDate('27/12/2026 00:05')), '27/12/2026')
  assert.equal(parseVnDate('31/02/2026 12:00'), null)
  assert.equal(parseVnDate('27/12/2026 24:00'), null)
  assert.equal(parseVnDate('12/27/2026 12:00'), null)
  assert.ok(parseVnDate('29/02/2028', false))
  assert.equal(parseVnDate('1/1/2025 9:05'), '2025-01-01T02:05:00.000Z')
  assert.equal(parseVnDate(' 1/1/2025 9:5 '), parseVnDate('01/01/2025 09:05'))
  assert.equal(parseVnDate('1/1/2025', false), parseVnDate('01/01/2025', false))
  assert.equal(parseVnDate('31/2/2025 9:05'), null)
  assert.equal(parseVnDate('1/1/2025 9:60'), null)
})
test('UC10 case labels use short codes without exposing UUID', () => {
  assert.equal(shortCode('5effbc55-1f7d-4f28-a732-662a8bb73319'), 'VV-8BB73319')
  assert.equal(shortCode(null), 'Chưa có mã')
})
test('UC10 network errors are Vietnamese and field errors remain actionable', () => {
  assert.equal(errorText(new TypeError('Failed to fetch')), 'Mất kết nối với máy chủ. Vui lòng thử lại.')
  assert.equal(errorText({ fields: { description: 'Cần mô tả sự việc' } }), 'Cần mô tả sự việc')
})

test('UC10 final review accepts score-only; insufficient observation still needs feedback', () => {
  const draft = { ...createEmptyReviewDraft(), answers: { clarity: 1, preparation: 1, commitment: 1, support: null, progress: null } }
  assert.equal(buildFinalReviewPayload(draft).payload.comment, '')
  assert.equal(buildFinalReviewPayload(draft).payload.shareComment, false)
  const incomplete = { ...draft, answers: { ...draft.answers, commitment: null } }
  assert.ok(buildFinalReviewPayload(incomplete).error)
  assert.ok(buildFinalReviewPayload({ ...incomplete, explanation: 'Chưa quan sát đủ buổi học.' }).payload)
  assert.ok(buildFinalReviewPayload({ ...draft, noLesson: true }).error)
})
