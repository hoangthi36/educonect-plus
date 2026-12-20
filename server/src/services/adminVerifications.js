import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { HttpError, validationError } from '../utils/httpError.js'
import { collection, ensure, notify, requiredText, scheduleRankRefresh, transaction } from './domain.js'
import { decodeCursor, encodeCursor, normalizeText } from './tutors.js'
import { canApproveDocuments, REQUIRED_DOC_KINDS } from './verification.js'

export { REQUIRED_DOC_KINDS, OPTIONAL_DOC_KINDS } from './verification.js'
export const VERIFICATION_TABS = new Set(['pending', 'in_review', 'supplement', 'verified', 'rejected', 'all'])
const DECISION_STATUSES = new Set(['verified', 'supplement', 'rejected'])

function parseVersion(raw) {
  if (!Number.isSafeInteger(raw) || raw < 1) {
    throw validationError({ version: 'Thiếu hoặc sai phiên bản hồ sơ.' })
  }
  return raw
}

export function resolveTabStatus(record) {
  if (!record) return 'pending'
  if (record.status === 'pending') {
    return record.assigneeId ? 'in_review' : 'pending'
  }
  return record.status
}

function toTimestampMs(value) {
  if (!value) return 0
  const ms = new Date(value).getTime()
  return Number.isNaN(ms) ? 0 : ms
}

function sanitizeProfileSummary(profile = {}) {
  const plain = typeof profile?.toObject === 'function' ? profile.toObject() : (profile ?? {})
  return {
    location: plain.location || '',
    ward: plain.ward || '',
    occupation: plain.occupation || '',
    institution: plain.institution || '',
    degree: plain.degree || '',
    major: plain.major || '',
    experience: plain.experience || '',
    headline: plain.headline || '',
    subjects: Array.isArray(plain.subjects) ? plain.subjects : [],
    offers: Array.isArray(plain.offers) ? plain.offers : [],
    sessionFee: plain.sessionFee ?? null,
    sessionDurationMinutes: plain.sessionDurationMinutes ?? null,
  }
}

function serializeVerificationRow(doc, nameMap) {
  const docs = Array.isArray(doc.documents) ? doc.documents : []
  const passedDocs = docs.filter((item) => item.status === 'verified').length
  const requiredCount = docs.filter((item) => REQUIRED_DOC_KINDS.has(item.kind)).length
  const optionalCount = docs.length - requiredCount
  const profile = doc.profile ?? {}
  const assigneeId = doc.assigneeId ? String(doc.assigneeId) : null
  const reviewerId = doc.reviewer ? String(doc.reviewer) : null

  return {
    id: String(doc._id),
    name: doc.name || '',
    status: doc.status,
    tabStatus: resolveTabStatus(doc),
    version: doc.version ?? 1,
    submittedAt: doc.submittedAt ?? null,
    assignedAt: doc.assignedAt ?? null,
    decidedAt: doc.decidedAt ?? null,
    assigneeId,
    assigneeName: assigneeId ? (nameMap.get(assigneeId) || '') : '',
    reviewerId,
    reviewerName: reviewerId ? (nameMap.get(reviewerId) || '') : '',
    reason: doc.reason || '',
    totalDocs: docs.length,
    passedDocs,
    requiredCount,
    optionalCount,
    location: profile.location || '',
    institution: profile.institution || '',
    headline: profile.headline || '',
  }
}

async function loadUserNameMap(ids, session = null) {
  const validIds = Array.from(new Set(ids.filter((id) => typeof id === 'string' && isObjectIdOrHexString(id))))
  if (!validIds.length) return new Map()
  const users = await User.find({ _id: { $in: validIds } })
    .select('name')
    .session(session ?? null)
    .lean()
  return new Map(users.map((u) => [String(u._id), u.name]))
}

export async function listAdminVerifications(query = {}, adminUser = {}) {
  const fields = {}
  const status = query.status === undefined || query.status === '' ? 'pending' : String(query.status).trim()
  if (!VERIFICATION_TABS.has(status)) {
    fields.status = 'Trạng thái lọc hồ sơ không hợp lệ.'
  }

  const mineOnly = query.mine === 'true'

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

  const records = await collection('verification').find({}).toArray()
  const counts = {
    pending: 0,
    in_review: 0,
    supplement: 0,
    verified: 0,
    rejected: 0,
    total: records.length,
  }

  for (const doc of records) {
    const tab = resolveTabStatus(doc)
    if (Object.hasOwn(counts, tab)) {
      counts[tab] += 1
    }
  }

  const qRaw = typeof query.q === 'string' ? query.q.trim() : ''
  const qNorm = normalizeText(qRaw)
  const qLower = qRaw.toLowerCase()
  const adminId = String(adminUser?.id || '')

  const filtered = records.filter((doc) => {
    const tab = resolveTabStatus(doc)
    if (status !== 'all' && tab !== status) return false
    if (mineOnly && String(doc.assigneeId || '') !== adminId) return false
    if (qNorm) {
      const idText = String(doc._id).toLowerCase()
      const profile = doc.profile ?? {}
      const haystack = normalizeText(
        `${doc.name || ''} ${profile.location || ''} ${profile.institution || ''} ${profile.major || ''}`,
      )
      if (!idText.includes(qLower) && !haystack.includes(qNorm)) {
        return false
      }
    }
    return true
  })

  const queueMode = status === 'pending' || status === 'in_review'
  filtered.sort((a, b) => {
    if (queueMode) {
      const diff = toTimestampMs(a.submittedAt) - toTimestampMs(b.submittedAt)
      if (diff !== 0) return diff
    } else {
      const aTime = toTimestampMs(a.decidedAt ?? a.submittedAt)
      const bTime = toTimestampMs(b.decidedAt ?? b.submittedAt)
      if (bTime !== aTime) return bTime - aTime
    }
    return String(a._id).localeCompare(String(b._id))
  })

  const pageDocs = filtered.slice(offset, offset + limit)
  const nextOffset = offset + limit
  const nextCursor = nextOffset < filtered.length ? encodeCursor({ offset: nextOffset }) : null

  const actorIds = pageDocs.flatMap((doc) => [doc.assigneeId, doc.reviewer].filter(Boolean).map(String))
  const nameMap = await loadUserNameMap(actorIds)

  return {
    items: pageDocs.map((doc) => serializeVerificationRow(doc, nameMap)),
    total: filtered.length,
    nextCursor,
    counts,
  }
}

export async function getAdminVerification(id, session = null) {
  const targetId = typeof id === 'string' ? id.trim() : ''
  ensure(targetId.length > 0, 404, 'Không tìm thấy hồ sơ xác minh.')
  const opts = session ? { session } : undefined

  const record = await collection('verification').findOne({ _id: targetId }, opts)
  ensure(record, 404, 'Không tìm thấy hồ sơ xác minh.')

  const historyDocs = await collection('verificationHistory')
    .find({ owner: targetId }, opts)
    .sort({ version: -1 })
    .toArray()

  const actorIds = [
    record.assigneeId,
    record.reviewer,
    ...historyDocs.map((item) => item.reviewer),
  ]
    .filter(Boolean)
    .map(String)
  const nameMap = await loadUserNameMap(actorIds, session)

  const documents = (Array.isArray(record.documents) ? record.documents : []).map((doc) => ({
    id: String(doc.id),
    kind: doc.kind,
    group: REQUIRED_DOC_KINDS.has(doc.kind) ? 'required' : 'optional',
    status: doc.status || 'pending',
    reason: doc.reason || '',
    downloadUrl: record.status === 'pending' ? `/api/verification/files/${encodeURIComponent(doc.id)}` : null,
  }))

  const assigneeId = record.assigneeId ? String(record.assigneeId) : null
  const reviewerId = record.reviewer ? String(record.reviewer) : null

  const serializedRecord = {
    id: String(record._id),
    name: record.name || '',
    status: record.status,
    tabStatus: resolveTabStatus(record),
    version: record.version ?? 1,
    submittedAt: record.submittedAt ?? null,
    assignedAt: record.assignedAt ?? null,
    decidedAt: record.decidedAt ?? null,
    assigneeId,
    assigneeName: assigneeId ? (nameMap.get(assigneeId) || '') : '',
    reviewerId,
    reviewerName: reviewerId ? (nameMap.get(reviewerId) || '') : '',
    reason: record.reason || '',
    profile: sanitizeProfileSummary(record.profile),
    documents,
  }

  const history = historyDocs.map((entry) => {
    const revId = entry.reviewer ? String(entry.reviewer) : null
    return {
      id: String(entry._id),
      version: entry.version ?? 1,
      status: entry.status,
      reason: entry.reason || '',
      reviewerId: revId,
      reviewerName: revId ? (nameMap.get(revId) || '') : '',
      decidedAt: entry.decidedAt ?? null,
      documents: (Array.isArray(entry.documents) ? entry.documents : []).map((d) => ({
        id: String(d.id),
        kind: d.kind,
        status: d.status || '',
        reason: d.reason || '',
      })),
    }
  })

  return { record: serializedRecord, history }
}

export async function claimAdminVerification(id, body = {}, adminUser = {}) {
  const version = parseVersion(body?.version)
  const targetId = typeof id === 'string' ? id.trim() : ''
  ensure(targetId.length > 0, 404, 'Không tìm thấy hồ sơ xác minh.')

  return transaction(async (session) => {
    const record = await collection('verification').findOne({ _id: targetId }, { session })
    ensure(record, 404, 'Không tìm thấy hồ sơ xác minh.')

    if (record.status !== 'pending' || record.version !== version) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Hồ sơ đã thay đổi trạng thái hoặc phiên bản.')
    }
    if (record.assigneeId && String(record.assigneeId) !== adminUser.id) {
      throw new HttpError(409, 'ALREADY_ASSIGNED', 'Hồ sơ đang được quản trị viên khác nhận xử lý.')
    }

    const updated = await collection('verification').findOneAndUpdate(
      {
        _id: targetId,
        status: 'pending',
        version,
        $or: [
          { assigneeId: null },
          { assigneeId: { $exists: false } },
          { assigneeId: adminUser.id },
        ],
      },
      { $set: { assigneeId: adminUser.id, assignedAt: new Date() } },
      { session, returnDocument: 'after' },
    )
    if (!updated) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Hồ sơ đã thay đổi đồng thời. Hãy tải lại.')
    }

    return getAdminVerification(targetId, session)
  })
}

export async function unclaimAdminVerification(id, body = {}, adminUser = {}) {
  const version = parseVersion(body?.version)
  const targetId = typeof id === 'string' ? id.trim() : ''
  ensure(targetId.length > 0, 404, 'Không tìm thấy hồ sơ xác minh.')

  return transaction(async (session) => {
    const record = await collection('verification').findOne({ _id: targetId }, { session })
    ensure(record, 404, 'Không tìm thấy hồ sơ xác minh.')

    if (record.status !== 'pending' || record.version !== version) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Hồ sơ đã thay đổi trạng thái hoặc phiên bản.')
    }
    if (record.assigneeId && String(record.assigneeId) !== adminUser.id) {
      throw new HttpError(403, 'FORBIDDEN', 'Chỉ người đang nhận xử lý mới có thể trả lại hàng chờ.')
    }

    await collection('verification').updateOne(
      { _id: targetId, status: 'pending', version },
      { $unset: { assigneeId: '', assignedAt: '' } },
      { session },
    )

    return getAdminVerification(targetId, session)
  })
}

export async function decideAdminVerification(id, body = {}, adminUser = {}) {
  const targetId = typeof id === 'string' ? id.trim() : ''
  ensure(targetId.length > 0, 404, 'Không tìm thấy hồ sơ xác minh.')

  const version = parseVersion(body?.version)
  const status = body?.status
  const documentsInput = body?.documents

  if (!DECISION_STATUSES.has(status) || !Array.isArray(documentsInput)) {
    const fields = {}
    if (!DECISION_STATUSES.has(status)) fields.status = 'Kết luận toàn hồ sơ không hợp lệ.'
    if (!Array.isArray(documentsInput)) fields.documents = 'Cần đánh giá từng tài liệu.'
    throw validationError(fields)
  }

  return transaction(async (session) => {
    const record = await collection('verification').findOne({ _id: targetId }, { session })
    ensure(record, 404, 'Không tìm thấy hồ sơ xác minh.')

    if (record.status !== 'pending' || record.version !== version) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Hồ sơ đã được xét hoặc đã có phiên bản mới.')
    }
    if (record.assigneeId && String(record.assigneeId) !== adminUser.id) {
      throw new HttpError(409, 'ALREADY_ASSIGNED', 'Hồ sơ đang được quản trị viên khác nhận xử lý.')
    }

    const sourceDocs = Array.isArray(record.documents) ? record.documents : []
    ensure(documentsInput.length === sourceDocs.length, 400, 'Cần xét đủ tất cả tài liệu trong hồ sơ.')

    const inputById = new Map()
    for (const item of documentsInput) {
      if (item && typeof item.id === 'string') {
        inputById.set(item.id, item)
      }
    }

    const checkedDocs = sourceDocs.map((doc) => {
      const choice = inputById.get(String(doc.id))
      if (!choice || !DECISION_STATUSES.has(choice.status)) {
        throw validationError({ documents: 'Cần chọn kết quả hợp lệ cho từng tài liệu.' })
      }
      const docReason = choice.status === 'verified' ? '' : requiredText(choice.reason, 'reason', 1000)
      return {
        ...doc,
        status: choice.status,
        reason: docReason,
      }
    })

    if (status === 'verified' && !canApproveDocuments(checkedDocs)) {
      throw validationError({
        status: 'Cần duyệt đủ ảnh chân dung, CCCD và CV.',
      })
    }

    const finalReason = status === 'verified' ? '' : requiredText(body?.reason, 'reason', 1000)
    const decidedAt = new Date()

    const updated = await collection('verification').findOneAndUpdate(
      {
        _id: targetId,
        status: 'pending',
        version,
        $or: [
          { assigneeId: null },
          { assigneeId: { $exists: false } },
          { assigneeId: adminUser.id },
        ],
      },
      {
        $set: {
          documents: checkedDocs,
          status,
          reviewer: adminUser.id,
          assigneeId: adminUser.id,
          decidedAt,
          reason: finalReason,
        },
      },
      { session, returnDocument: 'after' },
    )
    if (!updated) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Hồ sơ vừa được xử lý đồng thời. Hãy tải lại.')
    }

    const ref = `${targetId}:${version}`
    await collection('verificationHistory').insertOne(
      {
        ...updated,
        _id: ref,
        owner: targetId,
      },
      { session },
    )

    await notify(`verification:${ref}`, targetId, status, ref, session, 'tutor')
    await scheduleRankRefresh(targetId, 'verification', session)

    return getAdminVerification(targetId, session)
  })
}
