import { computeParentStatsFromData } from './ranking.js'
import { randomUUID } from 'node:crypto'
import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { activeRolesOf } from '../utils/safeUser.js'
import { POST_KINDS, POST_STATUSES, assertAuthorEligible, validatePostFields } from './adminPosts.js'
import { hasContact, sendRequest } from './connections.js'
import { collection, ensure, transaction } from './domain.js'
import {
  MAX_IMAGES_PER_POST,
  countPendingImages,
  runPostImageOcr,
  validatePostImageBuffer,
} from './postOcr.js'
import { decodeCursor, encodeCursor, normalizeText } from './tutors.js'

export const DEFAULT_PRIORITY_SCORE = 68
const HOUR_MS = 1000 * 60 * 60
const FEED_AGE_HOURS = 168

export function computePostFeedScoreF(post, stats = null, nowMs = Date.now()) {
  const P = Number.isFinite(stats?.priorityScore)
    ? stats.priorityScore
    : (Number.isFinite(stats?.P) ? stats.P : DEFAULT_PRIORITY_SCORE)
  const rawOrigin = new Date(post?.firstPublishedAt || post?.createdAt || nowMs).getTime()
  const originMs = Number.isNaN(rawOrigin) ? nowMs : rawOrigin
  const ageHours = Math.max(0, (nowMs - originMs) / HOUR_MS)
  const L = 100 * Math.max(0, 1 - ageHours / FEED_AGE_HOURS)
  const F = 0.6 * P + 0.4 * L
  return { P, L, F, ageHours, originMs }
}

export function rankTutorPromoPosts(posts, statsByTutorId = new Map(), nowMs = Date.now()) {
  const scored = posts.map((post) => {
    const stats = statsByTutorId.get(String(post.authorId)) || null
    const metrics = computePostFeedScoreF(post, stats, nowMs)
    return { post, ...metrics }
  })

  scored.sort((a, b) => {
    if (b.F !== a.F) return b.F - a.F
    if (b.originMs !== a.originMs) return b.originMs - a.originMs
    return String(a.post._id).localeCompare(String(b.post._id))
  })

  const head = []
  const seenHeadAuthors = new Set()
  for (const item of scored) {
    if (head.length >= 10) break
    const authorId = String(item.post.authorId)
    if (!seenHeadAuthors.has(authorId)) {
      seenHeadAuthors.add(authorId)
      head.push(item.post)
    }
  }

  const headIds = new Set(head.map((item) => item._id))
  const tail = scored.filter((item) => !headIds.has(item.post._id)).map((item) => item.post)
  return [...head, ...tail]
}

export function interleaveFeed(parentPosts = [], tutorPosts = []) {
  const result = []
  const max = Math.max(parentPosts.length, tutorPosts.length)
  for (let idx = 0; idx < max; idx += 1) {
    if (idx < parentPosts.length) result.push(parentPosts[idx])
    if (idx < tutorPosts.length) result.push(tutorPosts[idx])
  }
  return result
}

export async function computeParentComplianceC(parentId, session = undefined) {
  const moderationCases = await collection('moderationCases').find(
    { subjectAccountId: String(parentId), subjectRole: 'parent', $or: [{ decision: 'confirmed' }, { upheld: true }] },
    { session }).toArray()
  return computeParentStatsFromData({ parentId, moderationCases }).C
}

function formatBudgetLabel(fee) {
  if (!Number.isFinite(fee)) return 'Thỏa thuận'
  return `${Math.round(fee).toLocaleString('vi-VN')} đ/buổi`
}

function sanitizePublicImages(images) {
  if (!Array.isArray(images)) return []
  return images
    .filter((img) => img && img.ocrStatus === 'clean')
    .map((img) => ({
      imageId: img.imageId,
      mime: img.mime,
      caption: img.caption || '',
      ocrStatus: img.ocrStatus,
    }))
}

export function serializePublicPost(post, stats = null) {
  const isTutor = post.kind === 'tutor_promo'
  const ratingCount = isTutor && Number.isInteger(stats?.ratingCount) && stats.ratingCount >= 0
    ? stats.ratingCount
    : (isTutor && Number.isInteger(stats?.N) && stats.N >= 0 ? stats.N : 0)
  const ratingAvg = isTutor && ratingCount > 0 && Number.isFinite(stats?.ratingAvg) ? stats.ratingAvg : null

  const publicImages = sanitizePublicImages(post.images)

  return {
    _id: post._id,
    id: post._id,
    kind: post.kind,
    type: isTutor ? 'Giới thiệu gia sư' : 'Nhu cầu phụ huynh',
    authorId: post.authorId,
    authorRole: post.authorRole,
    authorName: post.authorName,
    author: post.authorName,
    title: post.title,
    content: post.content,
    description: post.content,
    subject: post.subject,
    level: post.level,
    location: post.location,
    area: post.location,
    schedule: post.schedule || '',
    fee: post.fee ?? null,
    budget: formatBudgetLabel(post.fee),
    status: post.status,
    version: post.version,
    firstPublishedAt: post.firstPublishedAt ?? null,
    createdAt: post.createdAt ?? null,
    updatedAt: post.updatedAt ?? null,
    images: publicImages,
    cleanImageCount: publicImages.length,
    ...(isTutor ? { ratingAvg, ratingCount } : {}),
  }
}

export function serializeOwnerPost(post, stats = null) {
  const base = serializePublicPost(post, stats)
  const ownerImages = Array.isArray(post.images) ? post.images : []
  return {
    ...base,
    moderationReason: post.moderationReason || '',
    images: ownerImages,
    pendingImageCount: countPendingImages(ownerImages),
  }
}

function parseFeeFilter(raw, key, fields) {
  if (raw === undefined || raw === '') return null
  const text = String(raw).trim()
  if (!/^\d+$/.test(text)) {
    fields[key] = 'Mức phí lọc phải là số nguyên không âm.'
    return null
  }
  return Number(text)
}

async function loadEligibleAuthorIds(rows) {
  const parentIds = Array.from(new Set(rows.filter((p) => p.kind === 'parent_need').map((p) => String(p.authorId))))
  const tutorIds = Array.from(new Set(rows.filter((p) => p.kind === 'tutor_promo').map((p) => String(p.authorId))))
  const allIds = Array.from(new Set([...parentIds, ...tutorIds]))
  if (allIds.length === 0) return { eligibleParents: new Set(), eligibleTutors: new Set(), statsByTutorId: new Map() }

  const [users, verifiedDocs, statsDocs] = await Promise.all([
    User.find({ _id: { $in: allIds }, accountStatus: 'active' })
      .select('name role otherProfile accountStatus tutorIncidents deletedRoles')
      .lean(),
    tutorIds.length
      ? collection('verification').find({ _id: { $in: tutorIds }, status: 'verified' }, { projection: { _id: 1 } }).toArray()
      : [],
    tutorIds.length
      ? collection('tutorStats').find({ _id: { $in: tutorIds } }).toArray()
      : [],
  ])

  const verifiedSet = new Set(verifiedDocs.map((doc) => String(doc._id)))
  const eligibleParents = new Set()
  const eligibleTutors = new Set()

  for (const user of users) {
    const uid = String(user._id)
    for (const post of rows) if(String(post.authorId)===uid && !hasContact(user.name))post.authorName=user.name
    const userRoles = activeRolesOf(user)
    if (userRoles.includes('parent')) {
      eligibleParents.add(uid)
    }
    const incidents = Array.isArray(user.tutorIncidents) ? user.tutorIncidents : []
    if (userRoles.includes('tutor') && incidents.length < 4 && verifiedSet.has(uid)) {
      eligibleTutors.add(uid)
    }
  }

  const statsByTutorId = new Map(statsDocs.map((doc) => [String(doc._id), doc]))
  return { eligibleParents, eligibleTutors, statsByTutorId }
}

export async function listPublicPosts(query = {}) {
  const fields = {}
  const filter = { status: 'published', deletedAt: null }

  const rawKind = query.kind === undefined || query.kind === '' ? 'all' : String(query.kind).trim()
  if (rawKind !== 'all') {
    if (!POST_KINDS.has(rawKind)) {
      fields.kind = 'Loại bài phải là all, parent_need hoặc tutor_promo.'
    } else {
      filter.kind = rawKind
    }
  }

  const minFee = parseFeeFilter(query.minFee, 'minFee', fields)
  const maxFee = parseFeeFilter(query.maxFee, 'maxFee', fields)
  if (minFee !== null && maxFee !== null && minFee > maxFee) {
    fields.maxFee = 'Mức phí tối đa phải lớn hơn hoặc bằng mức phí tối thiểu.'
  }

  let limit = 12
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
  const levelNorm = normalizeText(typeof query.level === 'string' ? query.level : '')
  const locationNorm = normalizeText(typeof query.location === 'string' ? query.location : '')

  const rows = await collection('posts').find(filter).toArray()
  const { eligibleParents, eligibleTutors, statsByTutorId } = await loadEligibleAuthorIds(rows)

  const filtered = rows.filter((post) => {
    const authorId = String(post.authorId)
    if (post.kind === 'parent_need' && !eligibleParents.has(authorId)) return false
    if (post.kind === 'tutor_promo' && !eligibleTutors.has(authorId)) return false
    if (subjectNorm && !normalizeText(post.subject).includes(subjectNorm)) return false
    if (levelNorm && !normalizeText(post.level).includes(levelNorm)) return false
    if (locationNorm && !normalizeText(post.location).includes(locationNorm)) return false
    if (minFee !== null && (!Number.isFinite(post.fee) || post.fee < minFee)) return false
    if (maxFee !== null && (!Number.isFinite(post.fee) || post.fee > maxFee)) return false
    if (qNorm) {
      const hay = normalizeText(
        `${post.title || ''} ${post.content || ''} ${post.subject || ''} ${post.level || ''} ${post.location || ''} ${post.authorName || ''}`,
      )
      if (!hay.includes(qNorm)) return false
    }
    return true
  })

  const parentPosts = filtered
    .filter((post) => post.kind === 'parent_need')
    .sort((a, b) => {
      const aTime = new Date(a.firstPublishedAt || a.createdAt || 0).getTime()
      const bTime = new Date(b.firstPublishedAt || b.createdAt || 0).getTime()
      if (bTime !== aTime) return bTime - aTime
      return String(a._id).localeCompare(String(b._id))
    })

  const nowMs = Date.now()
  const tutorPosts = rankTutorPromoPosts(
    filtered.filter((post) => post.kind === 'tutor_promo'),
    statsByTutorId,
    nowMs,
  )

  let ordered = []
  if (rawKind === 'parent_need') ordered = parentPosts
  else if (rawKind === 'tutor_promo') ordered = tutorPosts
  else ordered = interleaveFeed(parentPosts, tutorPosts)

  const page = ordered.slice(offset, offset + limit).map((post) => (
    serializePublicPost(post, post.kind === 'tutor_promo' ? statsByTutorId.get(String(post.authorId)) : null)
  ))
  const nextOffset = offset + limit
  const nextCursor = nextOffset < ordered.length ? encodeCursor({ offset: nextOffset }) : null

  return {
    items: page,
    total: ordered.length,
    nextCursor,
  }
}

export async function listMyPosts(query = {}, authUser, activeRole) {
  const fields = {}
  const kind = activeRole === 'tutor' ? 'tutor_promo' : 'parent_need'
  const filter = { authorId: authUser.id, kind, deletedAt: null }

  const rawStatus = query.status === undefined || query.status === '' ? 'all' : String(query.status).trim()
  if (rawStatus !== 'all') {
    if (!POST_STATUSES.has(rawStatus)) {
      fields.status = 'Trạng thái lọc không hợp lệ.'
    } else {
      filter.status = rawStatus
    }
  }
  if (Object.keys(fields).length) throw validationError(fields)

  const [rows, statsDoc, complianceC] = await Promise.all([
    collection('posts').find(filter).sort({ updatedAt: -1, _id: 1 }).toArray(),
    activeRole === 'tutor' ? collection('tutorStats').findOne({ _id: authUser.id }) : null,
    activeRole === 'parent' ? computeParentComplianceC(authUser.id) : null,
  ])

  return {
    items: rows.map((post) => serializeOwnerPost({...post,authorName:hasContact(authUser.name)?post.authorName:authUser.name}, statsDoc)),
    total: rows.length,
    ...(activeRole === 'parent' ? { complianceC } : {}),
  }
}

export async function getPostById(id, authUser = null, activeRole = null) {
  const postId = typeof id === 'string' ? id.trim() : ''
  ensure(postId, 404, 'Không tìm thấy bài đăng.')
  const post = await collection('posts').findOne({ _id: postId })
  ensure(post && !post.deletedAt, 404, 'Không tìm thấy bài đăng.')

  const isOwner = Boolean(authUser && post.authorId === authUser.id && post.authorRole === activeRole)
  const isPostsAdmin = Boolean(authUser && activeRole === 'admin' && authUser.adminPermissions?.includes('posts'))

  if (post.status !== 'published') {
    ensure(isOwner || isPostsAdmin, 404, 'Không tìm thấy bài đăng.')
  } else if (!isOwner && !isPostsAdmin) {
    const { eligibleParents, eligibleTutors } = await loadEligibleAuthorIds([post])
    const authorId = String(post.authorId)
    const eligible = post.kind === 'tutor_promo' ? eligibleTutors.has(authorId) : eligibleParents.has(authorId)
    ensure(eligible, 404, 'Không tìm thấy bài đăng.')
  }

  const statsDoc = post.kind === 'tutor_promo'
    ? await collection('tutorStats').findOne({ _id: String(post.authorId) })
    : null

  return {
    post: (isOwner || isPostsAdmin)
      ? serializeOwnerPost(post, statsDoc)
      : serializePublicPost(post, statsDoc),
  }
}

export async function createClientPost(body = {}, authUser, activeRole) {
  ensure(activeRole === 'parent' || activeRole === 'tutor', 403, 'Chỉ tài khoản Phụ huynh hoặc Gia sư mới có thể đăng bài.')
  const expectedKind = activeRole === 'tutor' ? 'tutor_promo' : 'parent_need'
  if (body?.kind !== undefined && body.kind !== expectedKind) {
    ensure(false, 403, 'Vai trò hiện tại không khớp với loại bài đăng đã chọn.')
  }

  const { status: _ignoredStatus, ...validated } = validatePostFields(body, { partial: false })
  const saveAsDraft = Boolean(body?.saveAsDraft)

  return transaction(async (session) => {
    const { authorId, authorName } = await assertAuthorEligible(authUser.id, expectedKind, session)

    let status = 'published'
    let moderationReason = ''
    if (saveAsDraft) {
      status = 'draft'
    } else if (activeRole === 'parent') {
      const complianceC = await computeParentComplianceC(authUser.id, session)
      if (complianceC < 80) {
        status = 'pending'
        moderationReason = `Bài chờ duyệt vì chỉ số tuân thủ C hiện tại (${complianceC}/100) dưới 80.`
      }
    }

    const now = new Date()
    const post = {
      _id: randomUUID(),
      kind: expectedKind,
      authorId,
      authorRole: activeRole,
      authorName,
      title: validated.title,
      content: validated.content,
      subject: validated.subject,
      level: validated.level,
      location: validated.location,
      schedule: validated.schedule,
      fee: validated.fee,
      status,
      images: [],
      deletedAt: null,
      deletedBy: null,
      statusBeforeDelete: null,
      firstPublishedAt: status === 'published' ? now : null,
      moderationReason,
      version: 1,
      createdByAdminId: null,
      updatedByAdminId: null,
      createdAt: now,
      updatedAt: now,
    }

    await collection('posts').insertOne(post, { session })
    return {
      post: serializeOwnerPost(post),
      requiresReview: status === 'pending',
    }
  })
}

export async function updateClientPost(id, body = {}, authUser, activeRole) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu cập nhật bài đăng không hợp lệ.' })
  }
  if (!Number.isSafeInteger(body.version) || body.version < 1) {
    throw validationError({ version: 'Thiếu hoặc sai phiên bản bài đăng.' })
  }
  const version = body.version

  const { status: _ignoredStatus, ...validated } = validatePostFields(body, { partial: true })
  const hasLifecycleIntent = 'saveAsDraft' in body || 'submitForPublish' in body
  if (!Object.keys(validated).length && !hasLifecycleIntent) {
    throw validationError({ form: 'Cần ít nhất một trường để cập nhật.' })
  }

  return transaction(async (session) => {
    const posts = collection('posts')
    const prior = await posts.findOne({ _id: id }, { session })
    ensure(prior && !prior.deletedAt, 404, 'Không tìm thấy bài đăng.')
    ensure(prior.authorId === authUser.id && prior.authorRole === activeRole, 403, 'Chỉ chủ bài đăng mới có quyền chỉnh sửa.')
    ensure(prior.status !== 'hidden', 409, 'Bài đăng đang bị quản trị viên ẩn, không thể tự chỉnh sửa.')
    ensure(prior.status !== 'closed', 409, 'Bài đăng đã đóng, không thể chỉnh sửa.')
    ensure(prior.version === version, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    await assertAuthorEligible(authUser.id, prior.kind, session)

    let nextStatus = prior.status
    let moderationReason = prior.moderationReason || ''
    if (body.saveAsDraft === true && prior.status === 'draft') {
      nextStatus = 'draft'
    } else if (prior.status === 'needs_edit' || prior.status === 'pending') {
      nextStatus = 'pending'
    } else if (prior.status === 'draft') {
      if (activeRole === 'parent' && (await computeParentComplianceC(authUser.id, session)) < 80) {
        nextStatus = 'pending'
        moderationReason = 'Bài chờ duyệt vì chỉ số tuân thủ C hiện tại dưới 80.'
      } else {
        nextStatus = 'published'
        moderationReason = ''
      }
    } else if (activeRole === 'parent' && (await computeParentComplianceC(authUser.id, session)) < 80) {
      nextStatus = 'pending'
      moderationReason = 'Bài chờ duyệt vì chỉ số tuân thủ C hiện tại dưới 80.'
    } else {
      nextStatus = 'published'
      moderationReason = ''
    }

    const now = new Date()
    const firstPublishedAt = prior.firstPublishedAt ?? (nextStatus === 'published' ? now : null)
    const nextDoc = {
      ...prior,
      ...validated,
      status: nextStatus,
      moderationReason,
      firstPublishedAt,
      version: prior.version + 1,
      updatedAt: now,
    }

    const result = await posts.updateOne(
      { _id: prior._id, version },
      {
        $set: {
          ...validated,
          status: nextStatus,
          moderationReason,
          firstPublishedAt,
          version: nextDoc.version,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    return {
      post: serializeOwnerPost(nextDoc),
      requiresReview: nextStatus === 'pending',
    }
  })
}

export async function closeClientPost(id, body = {}, authUser, activeRole) {
  if (!Number.isSafeInteger(body?.version) || body.version < 1) {
    throw validationError({ version: 'Thiếu hoặc sai phiên bản bài đăng.' })
  }
  const version = body.version

  return transaction(async (session) => {
    const posts = collection('posts')
    const prior = await posts.findOne({ _id: id }, { session })
    ensure(prior && !prior.deletedAt, 404, 'Không tìm thấy bài đăng.')
    ensure(prior.authorId === authUser.id && prior.authorRole === activeRole, 403, 'Chỉ chủ bài đăng mới có quyền đóng bài.')
    ensure(prior.status !== 'hidden', 409, 'Bài đăng đang bị quản trị viên ẩn.')
    ensure(prior.status !== 'closed', 409, 'Bài đăng này đã được đóng trước đó.')
    ensure(prior.version === version, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    const now = new Date()
    const nextDoc = {
      ...prior,
      status: 'closed',
      version: prior.version + 1,
      updatedAt: now,
    }

    const result = await posts.updateOne(
      { _id: prior._id, version },
      {
        $set: {
          status: 'closed',
          version: nextDoc.version,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    return { post: serializeOwnerPost(nextDoc) }
  })
}

export async function connectFromPost(req) {
  const postId = typeof req.params?.id === 'string' ? req.params.id.trim() : ''
  const post = await collection('posts').findOne({ _id: postId })
  ensure(post && !post.deletedAt, 404, 'Không tìm thấy bài đăng.')
  ensure(post.status === 'published', 409, 'Bài đăng đã đóng hoặc không còn công khai.')
  ensure(post.authorId !== req.authUser.id, 400, 'Không thể tự gửi yêu cầu kết nối với bài đăng của chính mình.')

  if (req.activeRole === 'parent') {
    ensure(post.kind === 'tutor_promo', 403, 'Phụ huynh chỉ gửi kết nối từ bài giới thiệu của gia sư.')
  } else if (req.activeRole === 'tutor') {
    ensure(post.kind === 'parent_need', 403, 'Gia sư chỉ gửi kết nối từ bài nhu cầu của phụ huynh.')
  } else {
    ensure(false, 403, 'Vai trò hiện tại không hỗ trợ gửi kết nối.')
  }

  return sendRequest({
    sourcePostId: postId,
    sourcePostVersion: req.body?.version ?? post.version,
    authUser: req.authUser,
    activeRole: req.activeRole,
    body: {
      targetId: post.authorId,
      requestId: req.body?.requestId,
    },
  })
}

export async function uploadPostImage(postId, buffer, { caption = '' } = {}, authUser, adapter = null, activeRole) {
  const mime = validatePostImageBuffer(buffer)
  const rawCaption = typeof caption === 'string' ? caption.trim() : ''
  if (rawCaption.length > 160) {
    throw validationError({ caption: 'Chú thích ảnh tối đa 160 ký tự.' })
  }
  if (rawCaption && hasContact(rawCaption)) {
    throw validationError({ caption: 'Chú thích ảnh không được chứa thông tin liên hệ.' })
  }

  const probe = await collection('posts').findOne({ _id: typeof postId === 'string' ? postId.trim() : '' })
  ensure(probe && !probe.deletedAt, 404, 'Không tìm thấy bài đăng.')
  ensure(probe.authorId === authUser.id && probe.authorRole === activeRole, 403, 'Chỉ chủ bài đăng mới có quyền tải ảnh.')
  ensure(probe.status !== 'hidden' && probe.status !== 'closed', 409, 'Không thể tải ảnh cho bài đã ẩn hoặc đã đóng.')
  ensure((probe.images || []).length < MAX_IMAGES_PER_POST, 400, `Mỗi bài đăng chỉ đính kèm tối đa ${MAX_IMAGES_PER_POST} ảnh.`)

  const ocr = await runPostImageOcr(buffer, mime, adapter)

  return transaction(async (session) => {
    const posts = collection('posts')
    const prior = await posts.findOne({ _id: probe._id }, { session })
    ensure(prior && !prior.deletedAt, 404, 'Không tìm thấy bài đăng.')
    ensure(prior.authorId === authUser.id && prior.authorRole === activeRole, 403, 'Chỉ chủ bài đăng mới có quyền tải ảnh.')
    ensure(prior.status !== 'hidden' && prior.status !== 'closed', 409, 'Không thể tải ảnh cho bài đã ẩn hoặc đã đóng.')
    const existingImages = Array.isArray(prior.images) ? prior.images : []
    ensure(existingImages.length < MAX_IMAGES_PER_POST, 400, `Mỗi bài đăng chỉ đính kèm tối đa ${MAX_IMAGES_PER_POST} ảnh.`)

    const now = new Date()
    const imageId = randomUUID()
    await collection('postImages').insertOne({
      _id: imageId,
      postId: prior._id,
      ownerId: authUser.id,
      mime,
      bytes: buffer,
      createdAt: now,
    }, { session })

    const imageMeta = {
      imageId,
      mime,
      sizeBytes: buffer.length,
      caption: rawCaption,
      ocrStatus: ocr.ocrStatus,
      ocrTextSnippet: ocr.ocrTextSnippet,
      ocrError: ocr.ocrError,
      engine: ocr.engine,
      checkedAt: ocr.checkedAt,
      reviewReason: '',
      reviewedBy: null,
      reviewedAt: null,
      uploadedAt: now,
    }
    const nextImages = [...existingImages, imageMeta]
    const pendingImageCount = countPendingImages(nextImages)

    const updated = await posts.findOneAndUpdate(
      { _id: prior._id, version: prior.version },
      {
        $set: {
          images: nextImages,
          pendingImageCount,
          updatedAt: now,
        },
        $inc: { version: 1 },
      },
      { session, returnDocument: 'after' },
    )
    ensure(updated, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    return {
      image: imageMeta,
      post: serializeOwnerPost(updated),
    }
  })
}

export async function readPostImage(postId, imageId, authUser = null, activeRole = null) {
  const cleanPostId = typeof postId === 'string' ? postId.trim() : ''
  const cleanImageId = typeof imageId === 'string' ? imageId.trim() : ''
  ensure(cleanPostId && cleanImageId, 404, 'Không tìm thấy ảnh bài đăng.')

  const post = await collection('posts').findOne({ _id: cleanPostId })
  ensure(post && !post.deletedAt, 404, 'Không tìm thấy ảnh bài đăng.')

  const imageMeta = Array.isArray(post.images)
    ? post.images.find((img) => img && img.imageId === cleanImageId)
    : null
  ensure(imageMeta, 404, 'Không tìm thấy ảnh bài đăng.')

  const isOwner = Boolean(authUser && post.authorId === authUser.id && post.authorRole === activeRole)
  const isPostsAdmin = Boolean(authUser && activeRole === 'admin' && authUser.adminPermissions?.includes('posts'))
  if (!(imageMeta.ocrStatus === 'clean' && post.status === 'published')) {
    ensure(isOwner || isPostsAdmin, 404, 'Không tìm thấy ảnh bài đăng.')
  }

  const file = await collection('postImages').findOne({ _id: cleanImageId, postId: post._id })
  ensure(file && file.bytes, 404, 'Không tìm thấy nội dung ảnh.')

  return {
    mime: file.mime,
    bytes: Buffer.isBuffer(file.bytes) ? file.bytes : Buffer.from(file.bytes.buffer),
    image: imageMeta,
  }
}

export async function deletePostImage(postId, imageId, authUser, activeRole) {
  const cleanPostId = typeof postId === 'string' ? postId.trim() : ''
  const cleanImageId = typeof imageId === 'string' ? imageId.trim() : ''

  return transaction(async (session) => {
    const posts = collection('posts')
    const prior = await posts.findOne({ _id: cleanPostId }, { session })
    ensure(prior && !prior.deletedAt, 404, 'Không tìm thấy bài đăng.')
    ensure(prior.authorId === authUser.id && prior.authorRole === activeRole, 403, 'Chỉ chủ bài đăng mới có quyền xóa ảnh.')
    ensure(prior.status !== 'hidden', 409, 'Bài đăng đang bị quản trị viên ẩn.')

    const existingImages = Array.isArray(prior.images) ? prior.images : []
    ensure(existingImages.some((img) => img && img.imageId === cleanImageId), 404, 'Không tìm thấy ảnh cần xóa.')

    await collection('postImages').deleteOne({ _id: cleanImageId, postId: prior._id }, { session })
    const nextImages = existingImages.filter((img) => img && img.imageId !== cleanImageId)
    const now = new Date()

    const updated = await posts.findOneAndUpdate(
      { _id: prior._id, version: prior.version },
      {
        $set: {
          images: nextImages,
          pendingImageCount: countPendingImages(nextImages),
          updatedAt: now,
        },
        $inc: { version: 1 },
      },
      { session, returnDocument: 'after' },
    )
    ensure(updated, 409, 'Bài đăng đã thay đổi. Vui lòng tải lại.')

    return { post: serializeOwnerPost(updated) }
  })
}
