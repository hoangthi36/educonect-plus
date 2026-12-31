import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { collection } from '../src/services/domain.js'
import { applyReportPolicy, createDraftPolicy, DEFAULT_POLICY_REASONS } from '../src/services/reportPolicies.js'
import { getTeachingReviewForm, submitPeriodicReview, moderateAdminReview, updateOwnReviewComment, reportPublicReview, listPublicTutorReviews, listMyReviews, listAdminReviews } from '../src/services/reviews.js'
import { finalResponse } from '../src/services/teaching.js'
import { uploadReportEvidence, readReportEvidence } from '../src/services/reports.js'
import { toPublicTutorDetail } from '../src/services/tutors.js'
import { createApp } from '../src/app.js'

let repl
const admin = { id: 'admin-test', name: 'Quản trị kiểm thử' }
const parent = { id: '507f1f77bcf86cd799439011' }
const tutorId = '507f1f77bcf86cd799439012'
before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connectDatabase(repl.getUri('ui_refinement_isolated'))
})
after(async () => { await disconnectDatabase(); await repl?.stop() })

test('khởi tạo đồng thời chỉ công bố một chính sách, giữ các nháp cũ và replay', async () => {
  const draft = await createDraftPolicy({ subjectRole: 'tutor', useDefaultTemplate: true }, admin)
  const input = { subjectRole: 'tutor', initialize: true, requestId: randomUUID(), reason: 'Áp dụng mẫu đã xem trước' }
  const [first, second] = await Promise.all([applyReportPolicy(input, admin), applyReportPolicy({ ...input, requestId: randomUUID() }, admin)])
  assert.equal(first._id, second._id)
  assert.equal(await collection('reportPolicies').countDocuments({ status: 'published', subjectRole: 'tutor' }), 1)
  assert.equal((await collection('reportPolicies').findOne({ _id: draft._id })).status, 'draft')
  assert.equal((await applyReportPolicy(input, admin))._id, first._id)
})

test('áp dụng bản mới nguyên tử, chặn sửa lỗi và stale version, giữ snapshot quyết định', async () => {
  const current = await collection('reportPolicies').findOne({ status: 'published', subjectRole: 'tutor' })
  await collection('moderationCases').insertOne({ _id: 'historic-case', policyId: current._id, penaltyPoints: 5, status: 'resolved' })
  const bad = { subjectRole: 'tutor', sourcePolicyId: current._id, editVersion: current.editVersion, requestId: randomUUID(), reasons: [], reason: 'Kiểm tra rollback dữ liệu lỗi' }
  const before = await collection('reportPolicies').countDocuments()
  await assert.rejects(applyReportPolicy(bad, admin))
  assert.equal(await collection('reportPolicies').countDocuments(), before)
  assert.equal((await collection('reportPolicies').findOne({ _id: current._id })).status, 'published')
  const reasons = structuredClone(DEFAULT_POLICY_REASONS.tutor)
  reasons[0].label += ' cập nhật'
  const input = { ...bad, reasons, requestId: randomUUID() }
  const next = await applyReportPolicy(input, admin)
  assert.equal(next.version, current.version + 1)
  assert.equal((await collection('reportPolicies').findOne({ _id: current._id })).status, 'retired')
  assert.equal((await collection('moderationCases').findOne({ _id: 'historic-case' })).policyId, current._id)
  assert.equal((await applyReportPolicy(input, admin))._id, next._id)
  await assert.rejects(applyReportPolicy({ ...input, requestId: randomUUID() }, admin), /đã thay đổi/)
  assert.equal((await collection('reportPolicies').findOne({ _id: next._id })).changeSummary.before.length, reasons.length)
})

test('chỉ chấm sao cập nhật Rating; nhận xét tiêu cực hợp lệ tự công khai', async () => {
  const record = { _id: 'class-ui-refinement', parentId: parent.id, tutorId, connectionId: 'connection-ui-refinement', status: 'active', confirmedAt: new Date(Date.now() - 35 * 86400000) }
  await collection('teachingRecords').insertOne(record)
  const form = await getTeachingReviewForm(record._id, parent)
  const input = { formVersion: 'criteria-v2', answers: Object.fromEntries(['clarity', 'preparation', 'commitment', 'support', 'progress'].map(key => [key, 3])) }
  const result = await submitPeriodicReview(record._id, form.eligiblePeriodKey, input, parent)
  assert.equal(result.review.commentModerationStatus, 'private')
  let stats = await collection('tutorStats').findOne({ _id: tutorId })
  assert.equal(stats.ratingAvg, 3)
  assert.equal(stats.N, 1)
  assert.equal(stats.priorityScore, undefined)
  await updateOwnReviewComment(result.review.id, { comment: 'Giải thích khó hiểu và con chưa tiến bộ.', shareComment: true, commentVersion: 0 }, parent)
  const review = await collection('reviews').findOne({ _id: result.review.id })
  assert.equal(review.commentModerationStatus, 'approved')
  assert.equal(await collection('reviews').countDocuments({ teachingId: record._id }), 1)
  stats = await collection('tutorStats').findOne({ _id: tutorId })
  assert.equal(stats.ratingAvg, 3)
})

test('chặn liên hệ, sửa lại không tăng Rating; báo cáo không tự ẩn; ẩn giữ điểm', async () => {
  const review = await collection('reviews').findOne({ tutorId })
  await updateOwnReviewComment(review._id, { comment: 'Liên hệ 0912345678', shareComment: true, commentVersion: 1 }, parent)
  assert.equal((await collection('reviews').findOne({ _id: review._id })).commentModerationStatus, 'rejected')
  assert.equal((await collection('tutorStats').findOne({ _id: tutorId })).N, 1)
  await updateOwnReviewComment(review._id, { comment: 'Tôi chưa hài lòng với cách giảng dạy.', shareComment: true, commentVersion: 2 }, parent)
  const publicReview = (await listPublicTutorReviews(tutorId)).items[0]
  assert.ok(publicReview.publicId)
  const actor = { id: tutorId }
  await reportPublicReview(tutorId, publicReview.publicId, { reason: 'Cần kiểm tra tính chính xác của nội dung' }, actor, 'tutor')
  await reportPublicReview(tutorId, publicReview.publicId, { reason: 'Cần kiểm tra tính chính xác của nội dung' }, actor, 'tutor')
  let changed = await collection('reviews').findOne({ _id: review._id })
  assert.equal(changed.reportCount, 1)
  assert.equal(changed.commentModerationStatus, 'approved')
  await moderateAdminReview(review._id, { decision: 'hidden', reason: 'Tạm ẩn để kiểm tra thông tin' }, admin)
  changed = await collection('reviews').findOne({ _id: review._id })
  assert.equal(changed.removed, false)
  assert.equal((await collection('tutorStats').findOne({ _id: tutorId })).ratingAvg, 3)
  await updateOwnReviewComment(review._id, { comment: changed.comment, shareComment: true, commentVersion: 3 }, parent)
  assert.equal((await collection('reviews').findOne({ _id: review._id })).commentModerationStatus, 'hidden')
  await assert.rejects(moderateAdminReview(review._id, { decision: 'rejected', removeFromScore: true, reason: 'Vô hiệu' }, admin))
  await moderateAdminReview(review._id, { decision: 'rejected', removeFromScore: true, invalidityReason: 'ineligible', reason: 'Xác minh không đủ điều kiện' }, admin)
  assert.equal((await collection('tutorStats').findOne({ _id: tutorId })).N, 0)
  await assert.rejects(updateOwnReviewComment(review._id, { comment: 'Nội dung khác', commentVersion: 3 }, { id: 'outsider' }))
})

test('API quản trị và sửa nhận xét yêu cầu phiên; hồ sơ công khai không lộ dữ liệu riêng', async () => {
  const app = createApp({ config: { nodeEnv: 'test', appOrigin: 'http://127.0.0.1:5173', sessionSecret: randomUUID(), sessionTtlHours: 1, sessionCookieName: 'refinement.test' }, serveClient: false })
  await request(app).post('/api/admin/report-policies/apply').send({}).expect(401)
  await request(app).patch('/api/reviews/example/comment').send({}).expect(401)
  const detail = toPublicTutorDetail({ _id: tutorId, profile: { displayName: 'Gia sư', phone: '0912345678', email: 'private@example.test', address: 'Số nhà 12 ngõ 5', headline: 'Liên hệ 0912345678', experience: 'Địa chỉ: số nhà 12', offers: [{ subject: 'Toán', level: 'Lớp 9', fee: 150000, minutes: 90, phone: '0912345678' }] }, documents: [{ bytes: 'private' }], connectionsCount: 5, transactions: ['private'] })
  const json = JSON.stringify(detail)
  for (const secret of ['0912345678', 'private@example.test', 'Số nhà', 'private', 'transactions', 'connectionsCount']) assert.equal(json.includes(secret), false, secret)
})

test('phiếu cuối chỉ chấm sao hợp lệ, chưa đủ cơ sở vẫn cần lý do', () => {
  const answers = { clarity: 1, preparation: 1, commitment: 1, support: 1, progress: 1 }
  assert.equal(finalResponse({ formVersion: 'criteria-v2', answers }).comment, '')
  assert.throws(() => finalResponse({ formVersion: 'criteria-v2', answers: Object.fromEntries(Object.keys(answers).map(key => [key, null])), noLesson: true }))
  assert.equal(finalResponse({ formVersion: 'criteria-v2', answers: { ...answers, support: null, progress: null } }).shareComment, false)
})

async function appealReview(comment = 'Gia sư chuẩn bị bài chưa tốt và thường đến muộn.') {
  const teachingId = randomUUID()
  await collection('teachingRecords').insertOne({ _id: teachingId, parentId: parent.id, tutorId, status: 'active', confirmedAt: new Date() })
  const input = { formVersion: 'criteria-v2', answers: { clarity: 1, preparation: 1, commitment: 1, support: 1, progress: 1 }, comment, shareComment: true }
  const result = await submitPeriodicReview(teachingId, 'P1', input, parent)
  const row = (await listMyReviews({ id: tutorId }, 'tutor')).items.find(item => item.id === result.review.id)
  return { row, input }
}

test('kháng nghị của đúng gia sư cần bằng chứng; không tự ẩn, không đổi sao, chống gửi trùng', async () => {
  const { row } = await appealReview()
  const input = { kind: 'appeal', reason: 'Cần đối chiếu lại thời gian đến lớp.', commentVersion: row.commentVersion }
  const actor = { id: tutorId }
  await assert.rejects(reportPublicReview(tutorId, row.publicId, input, actor, 'tutor'), /bằng chứng/)
  await assert.rejects(reportPublicReview(tutorId, row.publicId, { ...input, evidenceRef: 'Lịch học của lớp' }, { id: 'other-tutor' }, 'tutor'), /Chỉ gia sư/)
  const before = await collection('tutorStats').findOne({ _id: tutorId })
  await Promise.all([1, 2].map(() => reportPublicReview(tutorId, row.publicId, { ...input, evidenceRef: 'Tin nhắn thống nhất đổi lịch của lớp ngày 30/12.' }, actor, 'tutor')))
  const review = await collection('reviews').findOne({ _id: row.id })
  assert.equal(review.commentModerationStatus, 'approved')
  assert.equal(review.reportCount, 1)
  const after = await collection('tutorStats').findOne({ _id: tutorId })
  assert.deepEqual([after.ratingAvg, after.N], [before.ratingAvg, before.N])
  const mine = (await listMyReviews(actor, 'tutor')).items.find(item => item.id === row.id)
  assert.equal(mine.appeal[0].status, 'open')
  const pub = (await listPublicTutorReviews(tutorId, { limit: 20 })).items.find(item => item.publicId === row.publicId)
  assert.ok(pub)
  for (const field of ['appeal', 'reports', 'evidenceIds', 'parentId', 'teachingId', 'reportReasons']) assert.equal(Object.hasOwn(pub, field), false)
})

test('bằng chứng kháng nghị kiểm tra chủ sở hữu/vai trò và không được gắn lại', async () => {
  const { row } = await appealReview()
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6uH0AAAAASUVORK5CYII=', 'base64')
  const file = await uploadReportEvidence(png, { filename: 'doi-chieu.png' }, { id: tutorId }, 'tutor')
  const other = await uploadReportEvidence(png, { filename: 'tep-khac.png' }, parent, 'parent')
  const body = { kind: 'appeal', reason: 'Đề nghị đối chiếu với lịch học đã thống nhất.', evidenceIds: [other.id] }
  await assert.rejects(reportPublicReview(tutorId, row.publicId, body, { id: tutorId }, 'tutor'), /không thuộc bạn/)
  assert.equal(await collection('reviewReports').countDocuments({ reviewId: row.id }), 0)
  await reportPublicReview(tutorId, row.publicId, { ...body, evidenceIds: [file.id] }, { id: tutorId }, 'tutor')
  assert.ok((await collection('reportEvidence').findOne({ _id: file.id })).reviewReportId)
  const next = await appealReview()
  await assert.rejects(reportPublicReview(tutorId, next.row.publicId, { ...body, evidenceIds: [file.id] }, { id: tutorId }, 'tutor'), /yêu cầu khác/)
  await assert.rejects(readReportEvidence(file.id, parent, 'parent'), /không có quyền/)
  await assert.rejects(readReportEvidence(file.id, { ...admin, adminPermissions: ['support'] }, 'admin'), /không có quyền/)
  assert.equal((await readReportEvidence(file.id, { ...admin, adminPermissions: ['cases'] }, 'admin')).mime, 'image/png')
})

test('Admin giữ/ẩn nhận xét cần lý do, lưu kết quả kháng nghị và audit, giữ nguyên Rating', async () => {
  const { row } = await appealReview()
  await reportPublicReview(tutorId, row.publicId, { kind: 'appeal', reason: 'Đề nghị kiểm tra lại thời gian buổi học.', evidenceRef: 'Lịch học trong tin nhắn ngày 30/12.' }, { id: tutorId }, 'tutor')
  const pending = (await listAdminReviews({ moderationStatus: 'reported' })).items.find(item => item.id === row.id)
  assert.equal(pending.reports[0].snapshot.comment, row.comment)
  const version = { commentVersion: pending.commentVersion, reportRevision: pending.reportRevision, moderationVersion: pending.moderationVersion }
  await assert.rejects(moderateAdminReview(row.id, { decision: 'approved', ...version }, admin), issue => Boolean(issue.fields?.reason))
  const before = await collection('tutorStats').findOne({ _id: tutorId })
  await moderateAdminReview(row.id, { decision: 'approved', reason: 'Nhận xét thể hiện trải nghiệm cá nhân hợp lệ.', ...version }, admin)
  await assert.rejects(moderateAdminReview(row.id, { decision: 'hidden', reason: 'Lần xử lý cũ.', ...version }, admin), /đã thay đổi/)
  const resolved = (await listMyReviews({ id: tutorId }, 'tutor')).items.find(item => item.id === row.id).appeal[0]
  assert.equal(resolved.status, 'resolved')
  assert.equal(resolved.resolution.decision, 'approved')
  await moderateAdminReview(row.id, { decision: 'hidden', reason: 'Đã xác minh nội dung văn bản không phù hợp.', ...version, moderationVersion: 1 }, admin)
  const changed = await collection('reviews').findOne({ _id: row.id })
  assert.equal(changed.moderationHistory.length, 2)
  assert.equal(changed.reviewReported, false)
  assert.equal(changed.removed, false)
  const after = await collection('tutorStats').findOne({ _id: tutorId })
  assert.deepEqual([after.ratingAvg, after.N], [before.ratingAvg, before.N])
  assert.equal(await collection('adminAudit').countDocuments({ targetId: row.id }), 2)
})

test('đổi văn bản hoặc có báo cáo mới chặn quyết định trên phiên bản cũ', async () => {
  const { row, input } = await appealReview()
  const adminRow = (await listAdminReviews({ moderationStatus: 'approved' })).items.find(item => item.id === row.id)
  await reportPublicReview(tutorId, row.publicId, { reason: 'Cần đối chiếu thời gian học.' }, { id: 'review-reader' }, 'parent')
  await assert.rejects(moderateAdminReview(row.id, { decision: 'hidden', reason: 'Xử lý trên dữ liệu cũ.', commentVersion: 0, reportRevision: adminRow.reportRevision }, admin), /đã thay đổi/)
  await submitPeriodicReview(row.teachingId, 'P1', { ...input, comment: 'Gia sư giảng nhanh, học sinh chưa theo kịp.' }, parent)
  const changed = await collection('reviews').findOne({ _id: row.id })
  assert.equal(changed.commentVersion, 1)
  await assert.rejects(moderateAdminReview(row.id, { decision: 'hidden', reason: 'Xử lý nhận xét cũ.', commentVersion: 0 }, admin), /đã thay đổi/)
  await assert.rejects(reportPublicReview(tutorId, row.publicId, { kind: 'appeal', reason: 'Nội dung lúc trước không đúng.', evidenceRef: 'Lịch học đã thống nhất.', commentVersion: 0 }, { id: tutorId }, 'tutor'), /đã thay đổi/)
  const report = await collection('reviewReports').findOne({ reviewId: row.id })
  assert.equal(report.snapshot.comment, row.comment)
  assert.equal(changed.reviewReported, true)
})

test('nhận xét cũ chưa từng xử lý được phân loại, giữ quyết định thủ công và dữ liệu riêng', async () => {
  const base = { schemaVersion: 2, formVersion: 'criteria-v2', parentId: parent.id, tutorId, status: 'SCORED', scoreUnits: 60, shareComment: true, commentModerationStatus: 'pending', comment: 'Giải thích khó hiểu, chưa phù hợp với con.' }
  await collection('reviews').insertMany([
    { ...base, _id: 'legacy-untouched' },
    { ...base, _id: 'legacy-human', commentModeratedBy: admin.id },
    { ...base, _id: 'legacy-reported', reviewReported: true },
    { ...base, _id: 'legacy-private', shareComment: false, comment: 'Liên hệ 0912345678' },
    { ...base, _id: 'legacy-contact', comment: 'Liên hệ 0912345678' },
  ])
  await listPublicTutorReviews(tutorId)
  assert.equal((await collection('reviews').findOne({ _id: 'legacy-untouched' })).commentModerationStatus, 'approved')
  assert.equal((await collection('reviews').findOne({ _id: 'legacy-human' })).commentModerationStatus, 'pending')
  assert.equal((await collection('reviews').findOne({ _id: 'legacy-reported' })).commentModerationStatus, 'pending')
  const mine = await listMyReviews({ id: tutorId }, 'tutor')
  for (const id of ['legacy-private', 'legacy-contact']) assert.equal(mine.items.find(item => item.id === id).comment, '')
})
