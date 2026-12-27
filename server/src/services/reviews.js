import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { recordAdminAudit } from './adminAudit.js'
import { hasContact } from './connections.js'
import { collection, ensure, scheduleRankRefresh, transaction } from './domain.js'
import {
  CRITERIA_KEYS,
  ingestFinalReviewInputs,
  recalculateTutorStats,
  scoreReviewPayload,
} from './ranking.js'
import { decodeCursor, encodeCursor, normalizeText } from './tutors.js'

export const REVIEW_FORM_VERSION = 'criteria-v2'
export const PERIOD_DAYS = 30
const PERIOD_MS = PERIOD_DAYS * 24 * 60 * 60 * 1000
const PERIOD_KEY_PATTERN = /^P[1-9]\d*$/
const ADMIN_MODERATION_STATUSES = new Set(['pending', 'approved', 'rejected', 'all'])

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
        commentModerationStatus = 'pending'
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

export async function listPublicTutorReviews(tutorId, query = {}) {
  const id = typeof tutorId === 'string' ? tutorId.trim() : ''
  ensure(isObjectIdOrHexString(id), 404, 'Không tìm thấy gia sư.')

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

  const page = docs.slice(offset, offset + limit)
  const nextOffset = offset + limit
  const nextCursor = nextOffset < docs.length ? encodeCursor({ offset: nextOffset }) : null
  const parentNames = await loadUserDisplayNames(
    page.map((doc) => doc.parentId),
    'parent',
    'Phụ huynh',
  )

  return {
    items: page.map((doc) => ({
      id: String(doc._id),
      parentName: parentNames.get(String(doc.parentId)) || 'Phụ huynh',
      periodKey: doc.periodKey || '',
      rating: Number.isSafeInteger(doc.scoreUnits) ? doc.scoreUnits / 60 : null,
      status: doc.status,
      comment: doc.comment,
      submittedAt: doc.submittedAt ?? doc.createdAt ?? null,
    })),
    total: docs.length,
    nextCursor,
  }
}

export async function listMyReviews(authUser, activeRole) {
  const userId = String(authUser.id)
  if (activeRole === 'parent') {
    await ingestAllFinalReviewInputs()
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
        removed: Boolean(doc.removed),
        submittedAt: doc.submittedAt ?? doc.createdAt ?? null,
      })),
    }
  }

  await ingestFinalReviewInputs(userId)
  const docs = await collection('reviews')
    .find({ tutorId: userId, removed: { $ne: true } })
    .sort({ submittedAt: -1, _id: -1 })
    .limit(50)
    .toArray()
  const parentNames = await loadUserDisplayNames(
    docs.map((doc) => doc.parentId),
    'parent',
    'Phụ huynh',
  )

  return {
    items: docs.map((doc) => ({
      id: String(doc._id),
      teachingId: String(doc.teachingId || ''),
      parentName: parentNames.get(String(doc.parentId)) || 'Phụ huynh',
      periodKey: doc.periodKey || '',
      status: doc.status,
      rating: Number.isSafeInteger(doc.scoreUnits) ? doc.scoreUnits / 60 : null,
      comment: doc.shareComment && doc.commentModerationStatus === 'approved' ? (doc.comment || '') : '',
      commentModerationStatus: doc.commentModerationStatus || 'private',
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

  const docs = await collection('reviews')
    .find({ shareComment: true, comment: { $type: 'string', $ne: '' } })
    .sort({ submittedAt: -1, _id: -1 })
    .toArray()

  const counts = {
    pending: 0,
    approved: 0,
    rejected: 0,
    all: docs.length,
  }
  for (const doc of docs) {
    const status = doc.commentModerationStatus || 'pending'
    if (status === 'pending' || status === 'approved' || status === 'rejected') {
      counts[status] += 1
    }
  }

  const [tutorNames, parentNames] = await Promise.all([
    loadUserDisplayNames(docs.map((doc) => doc.tutorId), 'tutor', 'Gia sư'),
    loadUserDisplayNames(docs.map((doc) => doc.parentId), 'parent', 'Phụ huynh'),
  ])

  const qNorm = normalizeText(q)
  const matched = docs.filter((doc) => {
    const modStatus = doc.commentModerationStatus || 'pending'
    if (rawStatus !== 'all' && modStatus !== rawStatus) return false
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
      commentModeratedBy: doc.commentModeratedBy || null,
      commentModeratedAt: doc.commentModeratedAt ?? null,
      removed: Boolean(doc.removed),
      hasContactWarning: hasContact(doc.comment || ''),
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
  if (decision !== 'approved' && decision !== 'rejected') {
    fields.decision = 'Quyết định kiểm duyệt phải là approved hoặc rejected.'
  }

  const removeFromScore = body?.removeFromScore === true
  const restoreToScore = body?.restoreToScore === true
  if (removeFromScore && restoreToScore) {
    fields.removeFromScore = 'Không thể vừa gỡ vừa khôi phục điểm cùng lúc.'
  }

  let reason = ''
  const reasonRequired = decision === 'rejected' || removeFromScore
  if (body?.reason !== undefined && body.reason !== null) {
    if (typeof body.reason !== 'string') {
      fields.reason = 'Lý do kiểm duyệt phải là chuỗi.'
    } else {
      reason = body.reason.trim()
      if (reasonRequired && !reason) {
        fields.reason = 'Vui lòng nhập lý do khi từ chối hoặc gỡ phiếu khỏi điểm.'
      } else if (reason.length > 500) {
        fields.reason = 'Lý do kiểm duyệt tối đa 500 ký tự.'
      }
    }
  } else if (reasonRequired) {
    fields.reason = 'Vui lòng nhập lý do khi từ chối hoặc gỡ phiếu khỏi điểm.'
  }

  if (Object.keys(fields).length) throw validationError(fields)

  const txResult = await transaction(async (session) => {
    const review = await collection('reviews').findOne({ _id: id }, { session })
    ensure(review, 404, 'Không tìm thấy phiếu đánh giá.')

    if (decision === 'approved') {
      ensure(review.shareComment && review.comment, 409, 'Phiếu này không có nhận xét công khai để duyệt.')
    }

    const prevStatus = review.commentModerationStatus || 'private'
    const prevRemoved = Boolean(review.removed)
    const nextRemoved = removeFromScore ? true : restoreToScore ? false : prevRemoved
    const now = new Date()

    await collection('reviews').updateOne(
      { _id: id },
      {
        $set: {
          commentModerationStatus: decision,
          commentModerationReason: reason,
          commentModeratedBy: String(authUser.id),
          commentModeratedAt: now,
          removed: nextRemoved,
          updatedAt: now,
        },
      },
      { session },
    )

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
        before: { commentModerationStatus: prevStatus, removed: prevRemoved },
        after: { commentModerationStatus: decision, removed: nextRemoved },
        referenceId: String(review.tutorId || ''),
      },
      session,
    )

    const scoreAffected = nextRemoved !== prevRemoved
    if (scoreAffected) {
      await scheduleRankRefresh(String(review.tutorId), 'review_moderation', session)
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
