import { randomUUID } from 'node:crypto'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { rolesOf } from '../utils/safeUser.js'
import { recordAdminAudit } from './adminAudit.js'
import { hasContact } from './connections.js'
import { collection, ensure, requiredText, transaction } from './domain.js'
import { countPendingImages, runPostImageOcr } from './postOcr.js'
import { decodeCursor, encodeCursor, normalizeText } from './tutors.js'
import { verifiedTutor } from './verification.js'

export const POST_KINDS = new Set(['parent_need', 'tutor_promo'])
export const POST_STATUSES = new Set(['draft', 'pending', 'published', 'needs_edit', 'hidden', 'closed'])
const REASON_REQUIRED_STATUSES = new Set(['hidden', 'needs_edit'])
const CONTACT_REJECT_MESSAGE = 'Không được chứa số điện thoại, email, liên kết hoặc tài khoản mạng xã hội.'
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function parseVnDateStart(raw, key, fields, endExclusive = false) {
  if (raw === undefined || raw === '') return null
  if (typeof raw !== 'string') {
    fields[key] = 'Ngày phải có định dạng YYYY-MM-DD.'
    return null
  }
  const match = raw.trim().match(DATE_PATTERN)
  if (!match) {
    fields[key] = 'Ngày phải có định dạng YYYY-MM-DD.'
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (
    probe.getUTCFullYear() !== year
    || probe.getUTCMonth() !== month - 1
    || probe.getUTCDate() !== day
  ) {
    fields[key] = 'Ngày không hợp lệ.'
    return null
  }
  return new Date(Date.UTC(year, month - 1, day + (endExclusive ? 1 : 0), -7, 0, 0, 0))
}

function readTextField(body, key, { required, min = 1, max }, fields, values) {
  if (!(key in body)) {
    if (required) fields[key] = 'Trường này là bắt buộc.'
    return
  }
  if (typeof body[key] !== 'string') {
    fields[key] = 'Giá trị phải là chuỗi.'
    return
  }
  const value = body[key].trim()
  if (!value) {
    if (required) fields[key] = 'Trường này không được để trống.'
    else values[key] = ''
    return
  }
  if (value.length < min || value.length > max) {
    fields[key] = `Độ dài phải từ ${min} đến ${max} ký tự.`
    return
  }
  const contactValue = key === 'schedule'
    ? value.replace(/(?<!\d)(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)/g, '')
    : value
  if (hasContact(contactValue)) {
    fields[key] = CONTACT_REJECT_MESSAGE
    return
  }
  values[key] = value
}

export function validatePostFields(body = {}, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu bài đăng không hợp lệ.' })
  }

  const fields = {}
  const values = {}

  readTextField(body, 'title', { required: !partial, min: 5, max: 160 }, fields, values)
  readTextField(body, 'content', { required: !partial, min: 10, max: 2000 }, fields, values)
  readTextField(body, 'subject', { required: !partial, min: 1, max: 100 }, fields, values)
  readTextField(body, 'level', { required: !partial, min: 1, max: 100 }, fields, values)
  readTextField(body, 'location', { required: !partial, min: 1, max: 100 }, fields, values)
  readTextField(body, 'schedule', { required: false, min: 1, max: 200 }, fields, values)

  if ('fee' in body) {
    if (body.fee === null || body.fee === '') {
      values.fee = null
    } else if (!Number.isSafeInteger(body.fee) || body.fee <= 0) {
      fields.fee = 'Mức phí phải là số nguyên dương hoặc để trống.'
    } else {
      values.fee = body.fee
    }
  } else if (!partial) {
    values.fee = null
  }

  if ('status' in body && body.status !== undefined) {
    if (typeof body.status !== 'string' || !POST_STATUSES.has(body.status)) {
      fields.status = 'Trạng thái bài đăng không hợp lệ.'
    } else {
      values.status = body.status
    }
  }

  if (!partial && !('schedule' in values)) {
    values.schedule = ''
  }

  if (Object.keys(fields).length) throw validationError(fields)
  return values
}

export async function assertAuthorEligible(authorId, kind, session) {
  if (typeof authorId !== 'string' || !isObjectIdOrHexString(authorId.trim())) {
    throw validationError({ authorId: 'Mã tài khoản tác giả không hợp lệ.' })
  }
  const id = authorId.trim()

  if (kind === 'tutor_promo') {
    const user = await verifiedTutor(id, session)
    ensure(user, 400, 'Tác giả phải là gia sư đã xác minh, đang hoạt động và chưa bị khóa.')
    return {
      authorId: user.id,
      authorName: hasContact(user.name) ? 'Gia sư' : user.name,
    }
  }

  const user = await User.findById(id).session(session ?? null)
  ensure(
    user
      && user.accountStatus === 'active'
      && rolesOf(user).includes('parent')
      && !user.deletedRoles?.includes('parent'),
    400,
    'Tác giả phải là tài khoản phụ huynh đang hoạt động.',
  )
  return {
    authorId: user.id,
    authorName: hasContact(user.name) ? 'Phụ huynh' : user.name,
  }
}

function auditSnapshot(post) {
  return {
    kind: post.kind,
    status: post.status,
    title: post.title,
    version: post.version,
    firstPublishedAt: post.firstPublishedAt ?? null,
    deletedAt: post.deletedAt ?? null,
  }
}

function parseVersion(value) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw validationError({ version: 'Thiếu hoặc sai phiên bản bài đăng.' })
  }
  return value
}

export async function listAdminPosts(query = {}) {
  const fields = {}
  const filter = { authorId: { $exists: true } }

  if (query.kind !== undefined && query.kind !== '') {
    if (typeof query.kind !== 'string' || !POST_KINDS.has(query.kind)) {
      fields.kind = 'Loại bài không hợp lệ.'
    } else {
      filter.kind = query.kind
    }
  }

  const rawStatus = query.status === undefined || query.status === '' ? 'all' : query.status
  if (rawStatus === 'deleted') {
    filter.deletedAt = { $ne: null }
  } else if (rawStatus === 'all') {
    filter.deletedAt = null
  } else if (rawStatus === 'pending_images') {
    filter.deletedAt = null
    filter['images.ocrStatus'] = { $in: ['pending_ocr', 'flagged', 'failed'] }
  } else if (typeof rawStatus !== 'string' || !POST_STATUSES.has(rawStatus)) {
    fields.status = 'Trạng thái lọc không hợp lệ.'
  } else {
    filter.deletedAt = null
    filter.status = rawStatus
  }

  if (query.authorId !== undefined && query.authorId !== '') {
    if (typeof query.authorId !== 'string' || !query.authorId.trim()) {
      fields.authorId = 'Mã tác giả không hợp lệ.'
    } else {
      filter.authorId = query.authorId.trim()
    }
  }

  const fromDate = parseVnDateStart(query.from, 'from', fields, false)
  const toDate = parseVnDateStart(query.to, 'to', fields, true)
  if (fromDate && toDate && fromDate >= toDate) {
    fields.to = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.'
  }
  if (fromDate || toDate) {
    filter.createdAt = {}
    if (fromDate) filter.createdAt.$gte = fromDate
    if (toDate) filter.createdAt.$lt = toDate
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

  const qNorm = normalizeText(typeof query.q === 'string' ? query.q : '')
  const subjectNorm = normalizeText(typeof query.subject === 'string' ? query.subject : '')
  const locationNorm = normalizeText(typeof query.location === 'string' ? query.location : '')

  const rows = await collection('posts').find(filter).sort({ createdAt: -1, _id: 1 }).toArray()
  const matched = rows.filter((post) => {
    if (subjectNorm && !normalizeText(post.subject).includes(subjectNorm)) return false
    if (locationNorm && !normalizeText(post.location).includes(locationNorm)) return false
    if (qNorm) {
      const hay = normalizeText(`${post.title || ''} ${post.content || ''} ${post.authorName || ''} ${post._id}`)
      if (!hay.includes(qNorm)) return false
    }
    return true
  })

  const page = matched.slice(offset, offset + limit)
  const nextOffset = offset + limit
  const nextCursor = nextOffset < matched.length ? encodeCursor({ offset: nextOffset }) : null

  return {
    items: page,
    total: matched.length,
    nextCursor,
  }
}

export async function getAdminPost(id) {
  const postId = typeof id === 'string' ? id.trim() : ''
  ensure(postId, 404, 'Không tìm thấy bài đăng.')
  const post = await collection('posts').findOne({ authorId: { $exists: true }, _id: postId })
  ensure(post, 404, 'Không tìm thấy bài đăng.')
  return post
}

export async function createAdminPost(body, adminUser) {
  if (typeof body?.kind !== 'string' || !POST_KINDS.has(body.kind)) {
    throw validationError({ kind: 'Loại bài phải là parent_need hoặc tutor_promo.' })
  }
  const validated = validatePostFields(body, { partial: false })
  const status = validated.status ?? 'published'
  const reason = REASON_REQUIRED_STATUSES.has(status)
    ? requiredText(body?.reason, 'reason', 500)
    : (typeof body?.reason === 'string' ? body.reason.trim() : 'Admin tạo bài')

  return transaction(async (session) => {
    const { authorId, authorName } = await assertAuthorEligible(body.authorId, body.kind, session)
    const now = new Date()
    const post = {
      _id: randomUUID(),
      kind: body.kind,
      authorId,
      authorRole: body.kind === 'tutor_promo' ? 'tutor' : 'parent',
      authorName,
      title: validated.title,
      content: validated.content,
      subject: validated.subject,
      level: validated.level,
      location: validated.location,
      schedule: validated.schedule,
      fee: validated.fee,
      status,
      deletedAt: null,
      deletedBy: null,
      statusBeforeDelete: null,
      firstPublishedAt: status === 'published' ? now : null,
      moderationReason: REASON_REQUIRED_STATUSES.has(status) ? reason : '',
      version: 1,
      createdByAdminId: adminUser.id,
      updatedByAdminId: adminUser.id,
      createdAt: now,
      updatedAt: now,
    }

    await collection('posts').insertOne(post, { session })
    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'post',
      targetId: post._id,
      action: 'create',
      reason,
      before: null,
      after: auditSnapshot(post),
    }, session)

    return post
  })
}

export async function updateAdminPost(id, body, adminUser) {
  const version = parseVersion(body?.version)
  const validated = validatePostFields(body, { partial: true })
  if (!Object.keys(validated).length) {
    throw validationError({ form: 'Cần ít nhất một trường để cập nhật.' })
  }

  return transaction(async (session) => {
    const posts = collection('posts')
    const prior = await posts.findOne({ authorId: { $exists: true }, _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy bài đăng.')
    ensure(!prior.deletedAt, 409, 'Không thể sửa bài đã xóa mềm. Hãy khôi phục trước.')
    ensure(prior.version === version, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    const nextStatus = validated.status ?? prior.status
    const statusChanged = nextStatus !== prior.status
    const reason = statusChanged && REASON_REQUIRED_STATUSES.has(nextStatus)
      ? requiredText(body?.reason, 'reason', 500)
      : (typeof body?.reason === 'string' ? body.reason.trim() : '')

    const now = new Date()
    const firstPublishedAt = prior.firstPublishedAt ?? (nextStatus === 'published' ? now : null)
    const moderationReason = REASON_REQUIRED_STATUSES.has(nextStatus)
      ? (reason || prior.moderationReason || '')
      : (nextStatus === 'published' ? '' : prior.moderationReason || '')

    const patch = {
      ...validated,
      status: nextStatus,
      firstPublishedAt,
      moderationReason,
      version: prior.version + 1,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const updated = await posts.findOneAndUpdate(
      { _id: id, version, deletedAt: null },
      { $set: patch },
      { returnDocument: 'after', session },
    )
    ensure(updated, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'post',
      targetId: id,
      action: statusChanged ? `status:${nextStatus}` : 'update',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(updated),
    }, session)

    return updated
  })
}

export async function softDeleteAdminPost(id, body, adminUser) {
  const version = parseVersion(body?.version)
  const reason = requiredText(body?.reason, 'reason', 500)

  return transaction(async (session) => {
    const posts = collection('posts')
    const prior = await posts.findOne({ authorId: { $exists: true }, _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy bài đăng.')
    ensure(!prior.deletedAt, 409, 'Bài đăng đã ở trạng thái xóa mềm.')
    ensure(prior.version === version, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    const now = new Date()
    const updated = await posts.findOneAndUpdate(
      { _id: id, version, deletedAt: null },
      {
        $set: {
          deletedAt: now,
          deletedBy: adminUser.id,
          statusBeforeDelete: prior.status,
          moderationReason: reason,
          version: prior.version + 1,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { returnDocument: 'after', session },
    )
    ensure(updated, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'post',
      targetId: id,
      action: 'soft_delete',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(updated),
    }, session)

    return updated
  })
}

export async function restoreAdminPost(id, body, adminUser) {
  const version = parseVersion(body?.version)
  const reason = requiredText(body?.reason, 'reason', 500)

  return transaction(async (session) => {
    const posts = collection('posts')
    const prior = await posts.findOne({ authorId: { $exists: true }, _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy bài đăng.')
    ensure(prior.deletedAt != null, 409, 'Bài đăng chưa bị xóa mềm.')
    ensure(prior.version === version, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    const now = new Date()
    const restoredStatus = prior.statusBeforeDelete || 'pending'
    const updated = await posts.findOneAndUpdate(
      { _id: id, version, deletedAt: { $ne: null } },
      {
        $set: {
          status: restoredStatus,
          deletedAt: null,
          deletedBy: null,
          statusBeforeDelete: null,
          moderationReason: '',
          firstPublishedAt: prior.firstPublishedAt ?? (restoredStatus === 'published' ? now : null),
          version: prior.version + 1,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { returnDocument: 'after', session },
    )
    ensure(updated, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'post',
      targetId: id,
      action: 'restore',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(updated),
    }, session)

    return updated
  })
}

export async function reviewAdminPostImage(postId, imageId, body = {}, adminUser) {
  const decision = typeof body?.decision === 'string' ? body.decision.trim() : ''
  if (decision !== 'clean' && decision !== 'rejected') {
    throw validationError({ decision: 'Quyết định duyệt ảnh phải là clean hoặc rejected.' })
  }
  const reason = requiredText(body?.reason, 'reason', 500)

  return transaction(async (session) => {
    const posts = collection('posts')
    const prior = await posts.findOne({ authorId: { $exists: true }, _id: postId }, { session })
    ensure(prior, 404, 'Không tìm thấy bài đăng.')
    ensure(!prior.deletedAt, 409, 'Không thể duyệt ảnh của bài đã xóa mềm.')

    const existingImages = Array.isArray(prior.images) ? prior.images : []
    const prevImage = existingImages.find((img) => img && img.imageId === imageId)
    ensure(prevImage, 404, 'Không tìm thấy ảnh cần duyệt trong bài đăng.')

    const now = new Date()
    const nextImages = existingImages.map((img) => (
      img && img.imageId === imageId
        ? {
            ...img,
            ocrStatus: decision,
            reviewReason: reason,
            reviewedBy: adminUser.id,
            reviewedAt: now,
          }
        : img
    ))
    const updatedImage = nextImages.find((img) => img && img.imageId === imageId)

    const updated = await posts.findOneAndUpdate(
      { _id: prior._id, version: prior.version },
      {
        $set: {
          images: nextImages,
          pendingImageCount: countPendingImages(nextImages),
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
        $inc: { version: 1 },
      },
      { session, returnDocument: 'after' },
    )
    ensure(updated, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'post',
      targetId: prior._id,
      action: 'review_image',
      reason,
      before: { imageId, ocrStatus: prevImage.ocrStatus },
      after: { imageId, ocrStatus: decision },
      referenceId: imageId,
    }, session)

    return { post: updated, image: updatedImage }
  })
}

export async function retryAdminPostImageOcr(postId, imageId, adminUser, adapter = null) {
  const probe = await collection('posts').findOne({ authorId: { $exists: true }, _id: postId })
  ensure(probe && !probe.deletedAt, 404, 'Không tìm thấy bài đăng.')
  const probeImage = Array.isArray(probe.images)
    ? probe.images.find((img) => img && img.imageId === imageId)
    : null
  ensure(probeImage, 404, 'Không tìm thấy ảnh trong bài đăng.')

  const file = await collection('postImages').findOne({ _id: imageId, postId: probe._id })
  ensure(file && file.bytes, 404, 'Không tìm thấy nội dung ảnh để chạy OCR.')

  const buffer = Buffer.isBuffer(file.bytes) ? file.bytes : Buffer.from(file.bytes.buffer)
  const ocr = await runPostImageOcr(buffer, file.mime, adapter)

  return transaction(async (session) => {
    const posts = collection('posts')
    const prior = await posts.findOne({ authorId: { $exists: true }, _id: probe._id }, { session })
    ensure(prior && !prior.deletedAt, 404, 'Không tìm thấy bài đăng.')

    const existingImages = Array.isArray(prior.images) ? prior.images : []
    const prevImage = existingImages.find((img) => img && img.imageId === imageId)
    ensure(prevImage, 404, 'Không tìm thấy ảnh trong bài đăng.')

    const now = new Date()
    const nextImages = existingImages.map((img) => (
      img && img.imageId === imageId
        ? {
            ...img,
            ocrStatus: ocr.ocrStatus,
            ocrTextSnippet: ocr.ocrTextSnippet,
            ocrError: ocr.ocrError,
            engine: ocr.engine,
            checkedAt: ocr.checkedAt,
          }
        : img
    ))
    const updatedImage = nextImages.find((img) => img && img.imageId === imageId)

    const updated = await posts.findOneAndUpdate(
      { _id: prior._id, version: prior.version },
      {
        $set: {
          images: nextImages,
          pendingImageCount: countPendingImages(nextImages),
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
        $inc: { version: 1 },
      },
      { session, returnDocument: 'after' },
    )
    ensure(updated, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'post',
      targetId: prior._id,
      action: 'retry_ocr',
      reason: 'Chạy lại OCR ảnh bài đăng',
      before: { imageId, ocrStatus: prevImage.ocrStatus },
      after: { imageId, ocrStatus: ocr.ocrStatus },
      referenceId: imageId,
    }, session)

    return { post: updated, image: updatedImage }
  })
}
