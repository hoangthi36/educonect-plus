import { createHash } from 'node:crypto'
import { classifyPublicComment } from './commentModeration.js'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { recordAdminAudit } from './adminAudit.js'
import { afterCommit, collection, ensure, notify, scheduleRankRefresh, transaction } from './domain.js'
import {
  CRITERIA_KEYS,
  ingestFinalReviewInputs,
  recalculateTutorStats,
  refreshTutorRating,
  scoreReviewPayload,
} from './ranking.js'
import { decodeCursor, encodeCursor, normalizeText } from './tutors.js'

export const REVIEW_FORM_VERSION = 'criteria-v2'
export const PERIOD_DAYS = 30
const PERIOD_MS = PERIOD_DAYS * 24 * 60 * 60 * 1000
const PERIOD_KEY_PATTERN = /^P[1-9]\d*$/
const ADMIN_MODERATION_STATUSES = new Set(['pending', 'approved', 'rejected', 'hidden', 'reported', 'all'])

export const CRITERIA_META = Object.freeze([
  {
    key: 'clarity',
    label: 'Khả năng truyền đạt',
    question: 'Khi học sinh chưa hiểu, gia sư có giải thích lại theo cách dễ hiểu hơn không?',
  },
  {
    key: 'preparation',
    label: 'Chuẩn bị và tổ chức',
    question: 'Buổi học có mục tiêu, nội dung và tài liệu phù hợp không?',
  },
  {
    key: 'commitment',
    label: 'Trách nhiệm và giao tiếp',
    question: 'Gia sư có giữ đúng cam kết và chủ động báo khi có thay đổi không?',
  },
  {
    key: 'support',
    label: 'Hỗ trợ học sinh',
    question: 'Gia sư có kiên nhẫn, tôn trọng và khuyến khích học sinh đặt câu hỏi không?',
  },
  {
    key: 'progress',
    label: 'Tiến độ học tập',
    question: 'So với mục tiêu ban đầu, học sinh đã tiến bộ đến mức nào?',
  },
])

function toValidDate(value) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function toTimeMs(value) {
  const date = toValidDate(value)
  return date ? date.getTime() : 0
}

function displayNameForUser(user, targetRole, fallback = '') {
  if (!user) return fallback
  const profile = user.role === targetRole ? user.profile : user.otherProfile
  return (profile?.displayName || user.name || fallback).trim()
}

export function computeCurrentPeriod(teachingRecord, now = new Date()) {
  const anchor = toValidDate(teachingRecord?.confirmedAt)
    ?? toValidDate(teachingRecord?.createdAt)
    ?? toValidDate(now)
    ?? new Date()
  const nowDate = toValidDate(now) ?? new Date()
  const elapsedMs = Math.max(0, nowDate.getTime() - anchor.getTime())
  const cycleNumber = Math.floor(elapsedMs / PERIOD_MS) + 1
  const periodStart = new Date(anchor.getTime() + (cycleNumber - 1) * PERIOD_MS)
  const periodEnd = new Date(anchor.getTime() + cycleNumber * PERIOD_MS)
  return {
    periodKey: `P${cycleNumber}`,
    cycleNumber,
    periodStart,
    periodEnd,
  }
}

export function validatePeriodicReviewInput(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu phiếu đánh giá không hợp lệ.' })
  }

  ensure(body.formVersion === REVIEW_FORM_VERSION, 409, 'Biểu mẫu đã thay đổi.')

  const fields = {}
  const answersInput = body.answers
  const cleanAnswers = {}

  if (!answersInput || typeof answersInput !== 'object' || Array.isArray(answersInput)) {
    fields.answers = 'Cần trả lời đủ 5 tiêu chí bằng sao (1–5) hoặc chọn Chưa đủ cơ sở.'
  } else {
    const keys = Object.keys(answersInput)
    const hasExactKeys = keys.length === CRITERIA_KEYS.length
      && CRITERIA_KEYS.every((key) => Object.prototype.hasOwnProperty.call(answersInput, key))

    if (!hasExactKeys) {
      fields.answers = 'Cần trả lời đủ 5 tiêu chí bằng sao (1–5) hoặc chọn Chưa đủ cơ sở.'
    } else {
      for (const key of CRITERIA_KEYS) {
        const value = answersInput[key]
        if (value !== null && (!Number.isInteger(value) || value < 1 || value > 5)) {
          fields.answers = 'Giá trị mỗi tiêu chí phải từ 1 đến 5 sao hoặc Chưa đủ cơ sở.'
          break
        }
        cleanAnswers[key] = value
      }
    }
  }

  const noLesson = body.noLesson === true
  if (!fields.answers && noLesson && CRITERIA_KEYS.some((key) => cleanAnswers[key] !== null)) {
    fields.answers = 'Chưa diễn ra buổi học thì tất cả tiêu chí phải ở trạng thái Chưa đủ cơ sở.'
  }

  let comment = ''
  if (body.comment !== undefined && body.comment !== null) {
    if (typeof body.comment !== 'string') {
      fields.comment = 'Nhận xét phải là chuỗi.'
    } else if (body.comment.trim().length > 1000) {
      fields.comment = 'Nhận xét tối đa 1000 ký tự.'
    } else {
      comment = body.comment.trim()
    }
  }

  let explanation = ''
  if (body.explanation !== undefined && body.explanation !== null) {
    if (typeof body.explanation !== 'string') {
      fields.explanation = 'Lý do phải là chuỗi.'
    } else if (body.explanation.trim().length > 1000) {
      fields.explanation = 'Lý do tối đa 1000 ký tự.'
    } else {
      explanation = body.explanation.trim()
    }
  }

  let otherFeedback = ''
  if (body.otherFeedback !== undefined && body.otherFeedback !== null) {
    if (typeof body.otherFeedback !== 'string') {
      fields.otherFeedback = 'Góp ý thêm phải là chuỗi.'
    } else if (body.otherFeedback.trim().length > 500) {
      fields.otherFeedback = 'Góp ý thêm tối đa 500 ký tự.'
    } else {
      otherFeedback = body.otherFeedback.trim()
    }
  }

  if (Object.keys(fields).length) throw validationError(fields)

  return {
    formVersion: REVIEW_FORM_VERSION,
    answers: cleanAnswers,
    noLesson,
    comment,
    explanation,
    otherFeedback,
    shareComment: Boolean(comment && body.shareComment === true),
  }
}

export async function ingestAllFinalReviewInputs() {
  const tutorIds = await collection('finalReviewInputs').distinct('tutorId')
  for (const tutorId of tutorIds) {
    if (tutorId) {
      await ingestFinalReviewInputs(String(tutorId))
    }
  }
}

async function loadUserDisplayNames(ids, targetRole, fallback = '') {
  const validIds = Array.from(new Set(
    ids.map((id) => String(id || '').trim()).filter((id) => isObjectIdOrHexString(id)),
  ))
  if (!validIds.length) return new Map()
  const users = await User.find({ _id: { $in: validIds } })
    .select('name role profile.displayName otherProfile.displayName')
    .lean()
  return new Map(users.map((user) => [String(user._id), displayNameForUser(user, targetRole, fallback)]))
}

export async function getTeachingReviewForm(teachingId, authUser, { now = new Date() } = {}) {
  const id = String(teachingId || '').trim()
  ensure(id, 404, 'Không tìm thấy lớp học.')

  const record = await collection('teachingRecords').findOne({ _id: id })
  ensure(record, 404, 'Không tìm thấy lớp học.')
  ensure(String(record.parentId) === String(authUser.id), 403, 'Chỉ phụ huynh của lớp học mới được đánh giá.')

  const tutorId = String(record.tutorId)
  const tutorUser = isObjectIdOrHexString(tutorId)
    ? await User.findById(tutorId).select('name role profile.displayName otherProfile.displayName').lean()
    : null
  const tutorName = displayNameForUser(tutorUser, 'tutor', 'Gia sư')

  const nowDate = toValidDate(now) ?? new Date()
  const currentPeriod = computeCurrentPeriod(record, nowDate)
  const existingDocs = await collection('reviews')
    .find({ teachingId: record._id, parentId: String(authUser.id) })
    .sort({ submittedAt: -1, _id: -1 })
    .toArray()

  return {
    teachingId: String(record._id),
    teachingStatus: record.status,
    tutorId,
    tutorName,
    subject: record.proposal?.content || '',
    formVersion: REVIEW_FORM_VERSION,
    minScored: 3,
    criteria: CRITERIA_META,
    eligiblePeriodKey: record.status === 'active' ? currentPeriod.periodKey : null,
    periodEnd: record.status === 'active' ? currentPeriod.periodEnd : null,
    existingReviews: existingDocs.map((doc) => ({
      id: String(doc._id),
      periodKey: doc.periodKey,
      status: doc.status,
      rating: Number.isSafeInteger(doc.scoreUnits) ? doc.scoreUnits / 60 : null,
      shareComment: Boolean(doc.shareComment),
      commentModerationStatus: doc.commentModerationStatus || 'private',
      submittedAt: doc.submittedAt ?? doc.createdAt ?? null,
    })),
  }
}

export async function submitPeriodicReview(teachingId, periodKeyRaw, body, authUser, { now = new Date(), autoRefresh = false } = {}) {
  const id = String(teachingId || '').trim()
  ensure(id, 404, 'Không tìm thấy lớp học.')

  const periodKey = String(periodKeyRaw || '').trim().toUpperCase()
  ensure(PERIOD_KEY_PATTERN.test(periodKey), 409, 'Kỳ đánh giá không hợp lệ.')

  const input = validatePeriodicReviewInput(body)
  const scored = scoreReviewPayload(input)
  const nowDate = toValidDate(now) ?? new Date()
  const parentId = String(authUser.id)

  const txResult = await transaction(async (session) => {
    const record = await collection('teachingRecords').findOne({ _id: id }, { session })
    ensure(record, 404, 'Không tìm thấy lớp học.')
    ensure(String(record.parentId) === parentId, 403, 'Chỉ phụ huynh của lớp học mới được gửi đánh giá.')
    ensure(record.status === 'active', 409, 'Lớp học đã kết thúc. Vui lòng sử dụng phiếu đánh giá cuối.')

    const currentPeriod = computeCurrentPeriod(record, nowDate)
    ensure(periodKey === currentPeriod.periodKey, 409, `Kỳ đánh giá hiện tại của lớp là ${currentPeriod.periodKey}.`)

    const tutorId = String(record.tutorId)
    const reviewId = `${record._id}:${parentId}:${periodKey}`
    const existing = await collection('reviews').findOne({ _id: reviewId }, { session })
    const commentChanged = Boolean(existing && (existing.comment !== input.comment || existing.shareComment !== input.shareComment))

    let commentModerationStatus = 'private'
    if (input.shareComment) {
      if (
        existing
        && existing.shareComment
        && existing.comment === input.comment
        && existing.commentModerationStatus
      ) {
        commentModerationStatus = existing.commentModerationStatus
      } else {
        commentModerationStatus = classifyPublicComment(input.comment).status
      }
    }

    await collection('reviews').updateOne(
      { _id: reviewId },
      {
        $set: {
          schemaVersion: 2,
          formVersion: REVIEW_FORM_VERSION,
          teachingId: String(record._id),
          parentId,
          tutorId,
          periodKey,
          periodEnd: currentPeriod.periodEnd,
          answers: input.answers,
          comment: input.comment,
          explanation: input.explanation,
          otherFeedback: input.otherFeedback,
          noLesson: input.noLesson,
          shareComment: input.shareComment,
          commentModerationStatus,
          commentVersion: (existing?.commentVersion || 0) + (commentChanged ? 1 : 0),
          commentModerationReason: input.shareComment && existing?.shareComment && existing.comment === input.comment ? existing.commentModerationReason || '' : input.shareComment ? classifyPublicComment(input.comment).reason : '',
          moderationFlags: input.shareComment && existing?.shareComment && existing.comment === input.comment ? existing.moderationFlags || '' : input.shareComment ? classifyPublicComment(input.comment).reason : '',
          scoreUnits: scored.scoreUnits,
          status: scored.status,
          removed: Boolean(existing?.removed),
          updatedAt: nowDate,
        },
        $setOnInsert: {
          submittedAt: nowDate,
          createdAt: nowDate,
        },
      },
      { upsert: true, session },
    )

    // Serialize submission with reminders and closing the class.
    await collection('teachingRecords').updateOne(
      { _id: record._id, status: 'active' },
      { $max: { nextReminderAt: currentPeriod.periodEnd } },
      { session },
    )
    await scheduleRankRefresh(tutorId, 'review', session)
    await refreshTutorRating(tutorId, session)
    afterCommit(session, 'teaching:changed', record)

    return {
      reviewId,
      tutorId,
      commentModerationStatus,
      created: !existing,
    }
  })

  // The transaction already queued a refresh. Only apply the ranking policy when enabled.
  if (autoRefresh) await recalculateTutorStats(txResult.tutorId, { trigger: 'review', asOf: nowDate })

  return {
    review: {
      id: txResult.reviewId,
      teachingId: id,
      tutorId: txResult.tutorId,
      periodKey,
      status: scored.status,
      scoreUnits: scored.scoreUnits,
      rating: scored.rating,
      scoredCount: scored.scoredCount,
      shareComment: input.shareComment,
      commentModerationStatus: txResult.commentModerationStatus,
      created: txResult.created,
    },
  }
}

function unsafeComment(text) {
  return !text?.trim() || classifyPublicComment(text).contact
}

function maskedParent(name) {
  if (!name || name === 'Phụ huynh' || unsafeComment(name) || !/^[\p{L}\p{M} ]+$/u.test(name)) return 'Phụ huynh'
  const parts = name.normalize().split(/ +/)
  return (parts.length > 1 ? parts[0] + ' ' : '') + parts.at(-1)[0] + '***'
}

function publicRating(doc) {
  if (doc.status && doc.status !== 'SCORED') return null
  const rating = Number.isSafeInteger(doc.scoreUnits) ? doc.scoreUnits / 60 : doc.stars
  return Number.isFinite(rating) && rating >= 1 && rating <= 5 ? rating : null
}

// Upgrade only untouched legacy queue entries. Human decisions and reports stay in the queue.
async function reconcileUnmoderatedComments(scope = {}) {
  const filter = { ...scope, schemaVersion: 2, formVersion: REVIEW_FORM_VERSION, shareComment: true, commentModerationStatus: 'pending', reviewReported: { $ne: true },
    removed: { $ne: true }, commentModeratedAt: null, commentModeratedBy: null,
    commentModerationReason: { $in: [null, ''] }, moderationFlags: { $in: [null, ''] }, 'moderationHistory.0': { $exists: false } }
  const docs = await collection('reviews').find(filter).toArray()
  for (const doc of docs) {
    const result = classifyPublicComment(doc.comment)
    await collection('reviews').updateOne({ ...filter, _id: doc._id, comment: doc.comment }, { $set: {
      commentModerationStatus: result.status, commentModerationReason: result.reason, moderationFlags: result.reason,
    } })
  }
}

export async function listPublicTutorReviews(tutorId, query = {}) {
  const id = typeof tutorId === 'string' ? tutorId.trim() : ''
  ensure(isObjectIdOrHexString(id), 404, 'Không tìm thấy gia sư.')
  await reconcileUnmoderatedComments({ tutorId: id })

  const fields = {}
  let limit = 10
  if (query.limit !== undefined && query.limit !== '') {
    const text = String(query.limit).trim()
    if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 20) {
      fields.limit = 'Số lượng mỗi trang phải từ 1 đến 20.'
    } else {
      limit = Number(text)
    }
  }

  let offset = 0
  if (query.cursor !== undefined && query.cursor !== '') {
    try {
      offset = decodeCursor(query.cursor).offset
    } catch (error) {
      fields.cursor = error.fields?.cursor || 'Con trỏ phân trang không hợp lệ.'
    }
  }

  if (Object.keys(fields).length) throw validationError(fields)

  const docs = await collection('reviews')
    .find({
      tutorId: id,
      shareComment: true,
      commentModerationStatus: 'approved',
      removed: { $ne: true },
      comment: { $type: 'string', $ne: '' },
    })
    .sort({ submittedAt: -1, _id: -1 })
    .toArray()

  const visible = docs.filter(doc => publicRating(doc) !== null && !unsafeComment(doc.comment))
    .sort((a, b) => new Date(b.submittedAt ?? b.createdAt) - new Date(a.submittedAt ?? a.createdAt))
  const page = visible.slice(offset, offset + limit)
  const nextOffset = offset + limit
  const nextCursor = nextOffset < visible.length ? encodeCursor({ offset: nextOffset }) : null
  const parentNames = await loadUserDisplayNames(
    page.map((doc) => doc.parentId),
    'parent',
    'Phụ huynh',
  )

  return {
    items: page.map((doc) => ({
      publicId: createHash('sha256').update(String(doc._id)).digest('hex'),
      commentVersion: doc.commentVersion || 0,
      parentName: maskedParent(parentNames.get(String(doc.parentId))),
      rating: publicRating(doc),
      comment: doc.comment.trim(),
      submittedAt: doc.submittedAt ?? doc.createdAt ?? null,
    })),
    total: visible.length,
    nextCursor,
  }
}

export async function listMyReviews(authUser, activeRole) {
  const userId = String(authUser.id)
  if (activeRole === 'parent') {
    await ingestAllFinalReviewInputs()
    await reconcileUnmoderatedComments({ parentId: userId })
    const docs = await collection('reviews')
      .find({ parentId: userId })
      .sort({ submittedAt: -1, _id: -1 })
      .limit(50)
      .toArray()
    const tutorNames = await loadUserDisplayNames(
      docs.map((doc) => doc.tutorId),
      'tutor',
      'Gia sư',
    )
    return {
      items: docs.map((doc) => ({
        id: String(doc._id),
        teachingId: String(doc.teachingId || ''),
        tutorId: String(doc.tutorId || ''),
        tutorName: tutorNames.get(String(doc.tutorId)) || 'Gia sư',
        periodKey: doc.periodKey || '',
        status: doc.status,
        rating: Number.isSafeInteger(doc.scoreUnits) ? doc.scoreUnits / 60 : null,
        comment: doc.comment || '',
        explanation: doc.explanation || '',
        shareComment: Boolean(doc.shareComment),
        commentModerationStatus: doc.commentModerationStatus || 'private',
        commentVersion: doc.commentVersion || 0,
        commentModerationReason: doc.commentModerationReason || '',
        removed: Boolean(doc.removed),
        submittedAt: doc.submittedAt ?? doc.createdAt ?? null,
      })),
    }
  }

  await ingestFinalReviewInputs(userId)
  await reconcileUnmoderatedComments({ tutorId: userId })
  const docs = await collection('reviews')
    .find({ tutorId: userId })
    .sort({ submittedAt: -1, _id: -1 })
    .limit(50)
    .toArray()
  const parentNames = await loadUserDisplayNames(
    docs.map((doc) => doc.parentId),
    'parent',
    'Phụ huynh',
  )

  const appeals = await collection('reviewReports').find({ actorId: userId, kind: 'appeal', reviewId: { $in: docs.map(doc => doc._id) } }).sort({ createdAt: -1 }).toArray()

  return {
    items: docs.map((doc) => ({
      id: String(doc._id),
      publicId: createHash('sha256').update(String(doc._id)).digest('hex'),
      tutorId: userId,
      commentVersion: doc.commentVersion || 0,
      removed: Boolean(doc.removed),
      teachingId: String(doc.teachingId || ''),
      parentName: parentNames.get(String(doc.parentId)) || 'Phụ huynh',
      periodKey: doc.periodKey || '',
      status: doc.status,
      rating: Number.isSafeInteger(doc.scoreUnits) ? doc.scoreUnits / 60 : null,
      comment: doc.shareComment && !unsafeComment(doc.comment) && !classifyPublicComment(doc.comment).reason.includes('nhạy cảm') ? (doc.comment || '') : '',
      commentModerationStatus: doc.commentModerationStatus || 'private',
      appeal: appeals.filter(item => String(item.reviewId) === String(doc._id)).map(item => ({
        id: item._id, reason: item.reason, evidenceIds: item.evidenceIds || [], evidenceRef: item.evidenceRef || '',
        status: item.status || 'open', resolution: item.resolution ? {
          decision: item.resolution.decision, reason: item.resolution.reason, decidedAt: item.resolution.decidedAt, removed: Boolean(item.resolution.removed),
        } : null, commentVersion: item.commentVersion || 0, createdAt: item.createdAt,
      })),
      submittedAt: doc.submittedAt ?? doc.createdAt ?? null,
    })),
  }
}

export async function listAdminReviews(query = {}) {
  const fields = {}

  const rawStatus = query.moderationStatus === undefined || query.moderationStatus === ''
    ? 'pending'
    : String(query.moderationStatus).trim()
  if (!ADMIN_MODERATION_STATUSES.has(rawStatus)) {
    fields.moderationStatus = 'Trạng thái kiểm duyệt không hợp lệ.'
  }

  let q = ''
  if (query.q !== undefined && query.q !== '') {
    if (typeof query.q !== 'string') fields.q = 'Từ khóa tìm kiếm phải là chuỗi.'
    else if (query.q.trim().length > 120) fields.q = 'Từ khóa tối đa 120 ký tự.'
    else q = query.q.trim()
  }

  let limit = 20
  if (query.limit !== undefined && query.limit !== '') {
    const text = String(query.limit).trim()
    if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 50) {
      fields.limit = 'Số lượng mỗi trang phải từ 1 đến 50.'
    } else {
      limit = Number(text)
    }
  }

  let offset = 0
  if (query.cursor !== undefined && query.cursor !== '') {
    try {
      offset = decodeCursor(query.cursor).offset
    } catch (error) {
      fields.cursor = error.fields?.cursor || 'Con trỏ phân trang không hợp lệ.'
    }
  }

  if (Object.keys(fields).length) throw validationError(fields)

  await ingestAllFinalReviewInputs()
  await reconcileUnmoderatedComments()

  const docs = await collection('reviews')
    .find({ $or: [{ shareComment: true, comment: { $type: 'string', $ne: '' } }, { reviewReported: true }] })
    .sort({ submittedAt: -1, _id: -1 })
    .toArray()

  const counts = {
    pending: 0,
    approved: 0,
    rejected: 0,
    hidden: 0,
    reported: 0,
    all: docs.length,
  }
  for (const doc of docs) {
    const status = doc.commentModerationStatus || 'pending'
    if (['pending', 'approved', 'rejected', 'hidden'].includes(status)) {
      counts[status] += 1
    }
    if (status === 'rejected') counts.hidden += 1
    if (doc.reviewReported) counts.reported += 1
  }

  const [tutorNames, parentNames] = await Promise.all([
    loadUserDisplayNames(docs.map((doc) => doc.tutorId), 'tutor', 'Gia sư'),
    loadUserDisplayNames(docs.map((doc) => doc.parentId), 'parent', 'Phụ huynh'),
  ])

  const qNorm = normalizeText(q)
  const matched = docs.filter((doc) => {
    const modStatus = doc.commentModerationStatus || 'pending'
    if (rawStatus === 'reported' ? !doc.reviewReported : rawStatus === 'hidden' ? !['hidden', 'rejected'].includes(modStatus) : rawStatus !== 'all' && modStatus !== rawStatus) return false
    if (!qNorm) return true
    const tutorName = tutorNames.get(String(doc.tutorId)) || ''
    const parentName = parentNames.get(String(doc.parentId)) || ''
    const hay = normalizeText(
      `${doc._id} ${doc.tutorId} ${tutorName} ${doc.parentId} ${parentName} ${doc.periodKey || ''} ${doc.comment || ''}`,
    )
    return hay.includes(qNorm)
  })

  matched.sort((a, b) => {
    const diff = toTimeMs(b.submittedAt ?? b.createdAt) - toTimeMs(a.submittedAt ?? a.createdAt)
    if (diff !== 0) return diff
    return String(a._id).localeCompare(String(b._id))
  })

  const page = matched.slice(offset, offset + limit)
  const nextOffset = offset + limit
  const nextCursor = nextOffset < matched.length ? encodeCursor({ offset: nextOffset }) : null
  const reports = await collection('reviewReports').find({ reviewId: { $in: page.map(doc => doc._id) } }).sort({ createdAt: -1 }).toArray()

  return {
    items: page.map((doc) => ({
      _id: String(doc._id),
      id: String(doc._id),
      teachingId: String(doc.teachingId || ''),
      tutorId: String(doc.tutorId || ''),
      tutorName: tutorNames.get(String(doc.tutorId)) || 'Gia sư',
      parentId: String(doc.parentId || ''),
      parentName: parentNames.get(String(doc.parentId)) || 'Phụ huynh',
      periodKey: doc.periodKey || '',
      status: doc.status,
      rating: Number.isSafeInteger(doc.scoreUnits) ? doc.scoreUnits / 60 : null,
      comment: doc.comment || '',
      shareComment: Boolean(doc.shareComment),
      commentModerationStatus: doc.commentModerationStatus || 'pending',
      commentModerationReason: doc.commentModerationReason || '',
      moderationFlags: doc.moderationFlags || '',
      reviewReported: Boolean(doc.reviewReported),
      reportReasons: doc.reportReasons || [],
      reports: reports.filter(item => String(item.reviewId) === String(doc._id)).map(item => ({
        id: item._id, kind: item.kind || 'report', actorRole: item.actorRole, reason: item.reason,
        evidenceIds: item.evidenceIds || [], evidenceRef: item.evidenceRef || '', status: item.status || 'open',
        snapshot: item.snapshot || null, commentVersion: item.commentVersion || 0, resolution: item.resolution || null, createdAt: item.createdAt,
      })),
      commentVersion: doc.commentVersion || 0,
      reportRevision: doc.reportRevision || 0,
      moderationVersion: doc.moderationVersion || 0,
      moderationHistory: doc.moderationHistory || [],
      commentModeratedBy: doc.commentModeratedBy || null,
      commentModeratedAt: doc.commentModeratedAt ?? null,
      removed: Boolean(doc.removed),
      hasContactWarning: Boolean(doc.comment) && unsafeComment(doc.comment),
      submittedAt: doc.submittedAt ?? doc.createdAt ?? null,
    })),
    counts,
    total: matched.length,
    nextCursor,
  }
}

export async function moderateAdminReview(reviewId, body = {}, authUser, { autoRefresh = false } = {}) {
  const id = String(reviewId || '').trim()
  ensure(id, 404, 'Không tìm thấy phiếu đánh giá.')

  const fields = {}
  const decision = typeof body?.decision === 'string' ? body.decision.trim() : ''
  if (!['approved', 'rejected', 'hidden'].includes(decision)) {
    fields.decision = 'Quyết định kiểm duyệt phải là approved hoặc rejected.'
  }

  const removeFromScore = body?.removeFromScore === true
  const restoreToScore = body?.restoreToScore === true
  if (removeFromScore && restoreToScore) {
    fields.removeFromScore = 'Không thể vừa gỡ vừa khôi phục điểm cùng lúc.'
  }

  let reason = ''
  const reasonRequired = true
  if (body?.reason !== undefined && body.reason !== null) {
    if (typeof body.reason !== 'string') {
      fields.reason = 'Lý do kiểm duyệt phải là chuỗi.'
    } else {
      reason = body.reason.trim()
      if (reasonRequired && !reason) {
        fields.reason = 'Vui lòng nhập lý do quyết định.'
      } else if (reason.length > 500) {
        fields.reason = 'Lý do kiểm duyệt tối đa 500 ký tự.'
      }
    }
  } else if (reasonRequired) {
    fields.reason = 'Vui lòng nhập lý do quyết định.'
  }

  if (removeFromScore && !['fraud', 'wrong_subject', 'ineligible'].includes(body.invalidityReason)) fields.invalidityReason = "Chọn căn cứ vô hiệu hóa lượt đánh giá."
  if (Object.keys(fields).length) throw validationError(fields)

  const txResult = await transaction(async (session) => {
    const review = await collection('reviews').findOne({ _id: id }, { session })
    ensure(review, 404, 'Không tìm thấy phiếu đánh giá.')
    for (const key of ['commentVersion', 'reportRevision', 'moderationVersion']) {
      if (body[key] !== undefined) ensure(body[key] === (review[key] || 0), 409, 'Nhận xét hoặc báo cáo đã thay đổi. Hãy tải lại trước khi xử lý.')
    }

    if (decision === 'approved') {
      ensure(!unsafeComment(review.comment), 409, 'Nhận xét trống hoặc chứa thông tin liên hệ.')
      ensure(review.shareComment && review.comment, 409, 'Phiếu này không có nhận xét công khai để duyệt.')
    }

    const prevStatus = review.commentModerationStatus || 'private'
    const prevRemoved = Boolean(review.removed)
    const nextRemoved = removeFromScore ? true : restoreToScore ? false : prevRemoved
    const now = new Date()
    const resolution = { decision, reason, actorId: String(authUser.id), decidedAt: now, removed: nextRemoved,
      invalidityReason: removeFromScore ? body.invalidityReason : null, commentVersion: review.commentVersion || 0,
      snapshot: { comment: review.comment || '', rating: publicRating(review), shareComment: Boolean(review.shareComment) } }

    await collection('reviews').updateOne(
      { _id: id },
      {
        $set: {
          commentModerationStatus: decision,
          reviewReported: false,
          ...(removeFromScore ? { invalidityReason: body.invalidityReason } : restoreToScore ? { invalidityReason: null } : {}),
          commentModerationReason: reason,
          commentModeratedBy: String(authUser.id),
          commentModeratedAt: now,
          removed: nextRemoved,
          updatedAt: now,
        },
        $inc: { moderationVersion: 1 },
        $push: { moderationHistory: resolution },
      },
      { session },
    )
    await collection('reviewReports').updateMany({ reviewId: id, status: { $ne: 'resolved' } }, { $set: { status: 'resolved', resolution } }, { session })
    for (const [recipientId, recipientRole] of [[String(review.tutorId), 'tutor'], [String(review.parentId), 'parent']]) {
      await notify(`review:${id}:${(review.moderationVersion || 0) + 1}:${recipientRole}`, recipientId, 'reviewDecided', String(review.tutorId), session, recipientRole)
    }

    const action = removeFromScore
      ? 'review_reject_and_remove'
      : restoreToScore
        ? 'review_restore_score'
        : `review_${decision}`

    await recordAdminAudit(
      {
        actorId: authUser.id,
        targetType: 'review',
        targetId: id,
        action,
        reason,
        before: { commentModerationStatus: prevStatus, removed: prevRemoved, commentVersion: review.commentVersion || 0, comment: review.comment || '', reportRevision: review.reportRevision || 0 },
        after: { commentModerationStatus: decision, removed: nextRemoved, invalidityReason: resolution.invalidityReason, moderationVersion: (review.moderationVersion || 0) + 1 },
        referenceId: String(review.tutorId || ''),
      },
      session,
    )

    const scoreAffected = nextRemoved !== prevRemoved
    if (scoreAffected) {
      await scheduleRankRefresh(String(review.tutorId), 'review_moderation', session)
      await refreshTutorRating(String(review.tutorId), session)
    }

    return {
      tutorId: String(review.tutorId || ''),
      scoreAffected,
      commentModerationStatus: decision,
      commentModerationReason: reason,
      removed: nextRemoved,
      commentModeratedAt: now,
    }
  })

  if (autoRefresh && txResult.scoreAffected && txResult.tutorId) {
    await recalculateTutorStats(txResult.tutorId, { trigger: 'review_moderation' })
  }

  return {
    review: {
      id,
      tutorId: txResult.tutorId,
      commentModerationStatus: txResult.commentModerationStatus,
      commentModerationReason: txResult.commentModerationReason,
      removed: txResult.removed,
      commentModeratedAt: txResult.commentModeratedAt,
    },
    scoreRecalculated: autoRefresh && txResult.scoreAffected,
  }
}

export async function reportPublicReview(tutorId, publicId, body, actor, role) {
  ensure(['parent', 'tutor'].includes(role), 403, 'Vai trò không có quyền gửi báo cáo nhận xét.')
  ensure(/^[a-f0-9]{64}$/.test(publicId), 404, "Không tìm thấy nhận xét.")
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
  ensure(reason.length >= 5 && reason.length <= 500, 400, "Nhập lý do từ 5 đến 500 ký tự.")
  const isAppeal = body?.kind === 'appeal'
  const evidenceRef = typeof body?.evidenceRef === 'string' ? body.evidenceRef.trim() : ''
  ensure(evidenceRef.length <= 1000, 400, 'Tham chiếu bằng chứng tối đa 1000 ký tự.')
  const evidenceIds = body?.evidenceIds ?? []
  ensure(Array.isArray(evidenceIds) && evidenceIds.length <= 3 && evidenceIds.every(id => typeof id === 'string' && id.length <= 100) && new Set(evidenceIds).size === evidenceIds.length, 400, 'Chọn tối đa 3 tệp bằng chứng khác nhau.')
  if (isAppeal) ensure(evidenceIds.length || evidenceRef.length >= 5, 400, 'Kháng nghị cần tệp hoặc tham chiếu bằng chứng.')
  return transaction(async session => {
    const rows = await collection('reviews').find({ tutorId, shareComment: true }, { session }).toArray()
    const review = rows.find(row => createHash('sha256').update(String(row._id)).digest('hex') === publicId)
    const owner = role === 'tutor' && String(review?.tutorId) === String(actor.id)
    if (isAppeal) ensure(owner, 403, 'Chỉ gia sư được đánh giá mới có quyền kháng nghị.')
    ensure(review && (owner && isAppeal ? Boolean(review.comment?.trim()) : ['approved', 'hidden'].includes(review.commentModerationStatus)), 404, "Không tìm thấy nhận xét.")
    if (isAppeal) ensure(!unsafeComment(review.comment) && !classifyPublicComment(review.comment).reason.includes('nhạy cảm'), 409, 'Nhận xét này chứa thông tin riêng và chưa được công khai.')
    ensure(String(review.parentId) !== String(actor.id), 403, "Bạn không thể báo cáo nhận xét của chính mình.")
    if (body?.commentVersion !== undefined) ensure(body.commentVersion === (review.commentVersion || 0), 409, 'Nhận xét đã thay đổi. Hãy tải lại.')
    const reportId = createHash('sha256').update(`${review._id}:${actor.id}:${review.commentVersion || 0}`).digest('hex')
    const previous = await collection('reviewReports').findOne({ _id: reportId }, { session })
    if (previous) return { received: true, reportId, status: previous.status || 'open' }
    for (const id of evidenceIds) {
      const evidence = await collection('reportEvidence').findOne({ _id: id }, { session })
      ensure(evidence && String(evidence.uploaderId) === String(actor.id) && evidence.uploaderRole === role && evidence.caseId === null && !evidence.reviewReportId, 403, 'Tệp bằng chứng không thuộc bạn hoặc đã gắn với yêu cầu khác.')
    }
    await collection('reviewReports').insertOne({ _id: reportId, reviewId: review._id, actorId: String(actor.id), actorRole: role,
      kind: isAppeal ? 'appeal' : 'report', reason, evidenceIds, evidenceRef, status: 'open', commentVersion: review.commentVersion || 0,
      snapshot: { comment: review.comment || '', rating: publicRating(review), commentModerationStatus: review.commentModerationStatus }, createdAt: new Date() }, { session })
    if (evidenceIds.length) await collection('reportEvidence').updateMany({ _id: { $in: evidenceIds }, uploaderId: String(actor.id), caseId: null, reviewReportId: { $exists: false } }, { $set: { reviewReportId: reportId } }, { session })
    await collection('reviews').updateOne({ _id: review._id }, { $set: { reviewReported: true }, $addToSet: { reportReasons: reason }, $inc: { reportCount: 1, reportRevision: 1 } }, { session })
    const admins = await collection('users').find({ role: 'admin', accountStatus: 'active', adminPermissions: 'cases' }, { session, projection: { _id: 1 } }).toArray()
    for (const admin of admins) await notify(`review-report:${reportId}:${admin._id}`, String(admin._id), 'reviewReported', publicId, session, 'admin')
    return { received: true }
  })
}

export async function updateOwnReviewComment(id, body, actor) {
  ensure(typeof body?.comment === 'string' && body.comment.length <= 1000, 400, 'Nhận xét tối đa 1000 ký tự.')
  return transaction(async session => {
    const review = await collection('reviews').findOne({ _id: id, parentId: actor.id }, { session })
    ensure(review, 404, 'Không tìm thấy đánh giá của bạn.')
    const comment = body.comment.trim()
    const shareComment = Boolean(comment && body.shareComment === true)
    // Replaying unchanged text must not undo a moderator's decision or flags.
    if (comment === review.comment && shareComment === review.shareComment) return { commentModerationStatus: review.commentModerationStatus, reason: review.commentModerationReason || '' }
    ensure(body.commentVersion === (review.commentVersion || 0), 409, 'Nhận xét đã thay đổi. Hãy tải lại.')
    const result = shareComment ? classifyPublicComment(comment) : { status: 'private', reason: '' }
    await collection('reviews').updateOne({ _id: review._id }, { $set: { comment, shareComment, commentModerationStatus: result.status, commentModerationReason: result.reason, moderationFlags: result.reason, commentVersion: (review.commentVersion || 0) + 1, updatedAt: new Date() } }, { session })
    afterCommit(session, 'teaching:changed', { parentId: review.parentId, tutorId: review.tutorId })
    return { commentModerationStatus: result.status, reason: result.reason }
  })
}
