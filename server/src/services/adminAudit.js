import { randomUUID } from 'node:crypto'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { collection } from './domain.js'
import { decodeCursor, encodeCursor, normalizeText } from './tutors.js'

export const AUDIT_TARGET_TYPES = new Set([
  'payment',
  'post',
  'report_policy',
  'moderation_case',
  'refund_request',
  'account',
  'verification',
  'faq',
  'support_ticket',
  'review',
])

const ADMIN_AUDIT_TYPES = new Set([
  'payment',
  'post',
  'report_policy',
  'moderation_case',
  'refund_request',
  'account',
  'faq',
  'support_ticket',
  'review',
])
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const SENSITIVE_EXACT_KEYS = new Set([
  'cv',
  'documents',
  'email',
  'emailnormalized',
  'cookie',
  'cookies',
  'password',
  'passwd',
  'passwordhash',
  'resetdigest',
  'cccd',
  'cmnd',
  'idcard',
  'citizenid',
  'portrait',
  'objectkey',
  'filedata',
  'buffer',
  'binary',
  'phone',
  'address',
  'internalnote',
  'authorization',
  'csrftoken',
  'sessionid',
  'apikey',
  'privatekey',
  'bankaccount',
  'secret',
])
const SENSITIVE_KEY_PATTERN = /(password|passwd|secret|cookie|resetdigest|cccd|cmnd|idcard|citizenid|objectkey|filedata|privatekey|apikey|csrftoken|sessionid)/i

export function sanitizeAuditValue(value, depth = 0) {
  if (value === null || value === undefined) return null
  if (depth > 6) return '[truncated]'
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return '[binary_redacted]'
  if (typeof value?.toHexString === 'function') return value.toHexString()

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeAuditValue(item, depth + 1))
  }

  if (typeof value === 'object') {
    const clean = {}
    for (const [key, entryValue] of Object.entries(value)) {
      const lower = String(key).toLowerCase()
      if (SENSITIVE_EXACT_KEYS.has(lower) || SENSITIVE_KEY_PATTERN.test(key)) {
        continue
      }
      clean[key] = sanitizeAuditValue(entryValue, depth + 1)
    }
    return clean
  }

  return value
}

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

function toTimestampMs(value) {
  if (!value) return 0
  const ms = new Date(value).getTime()
  return Number.isNaN(ms) ? 0 : ms
}

export async function recordAdminAudit(
  { actorId, targetType, targetId, action, reason = '', before = null, after = null, referenceId = null },
  session,
) {
  await collection('adminAudit').insertOne({
    _id: randomUUID(),
    actorId: String(actorId),
    targetType,
    targetId: String(targetId),
    action,
    reason: typeof reason === 'string' ? reason.trim() : '',
    before: sanitizeAuditValue(before),
    after: sanitizeAuditValue(after),
    referenceId: referenceId ? String(referenceId) : null,
    createdAt: new Date(),
  }, session ? { session } : undefined)
}

export async function listAdminAudit(query = {}) {
  const fields = {}

  const targetType = query.targetType === undefined || query.targetType === '' ? 'all' : String(query.targetType).trim()
  if (targetType !== 'all' && !AUDIT_TARGET_TYPES.has(targetType)) {
    fields.targetType = 'Loại đối tượng nhật ký không hợp lệ.'
  }

  let actorId = ''
  if (query.actorId !== undefined && query.actorId !== '') {
    if (typeof query.actorId !== 'string') fields.actorId = 'Mã người thực hiện không hợp lệ.'
    else actorId = query.actorId.trim()
  }

  let targetId = ''
  if (query.targetId !== undefined && query.targetId !== '') {
    if (typeof query.targetId !== 'string') fields.targetId = 'Mã đối tượng không hợp lệ.'
    else targetId = query.targetId.trim()
  }

  let action = ''
  if (query.action !== undefined && query.action !== '') {
    if (typeof query.action !== 'string') fields.action = 'Thao tác lọc không hợp lệ.'
    else action = query.action.trim()
  }

  let referenceId = ''
  if (query.referenceId !== undefined && query.referenceId !== '') {
    if (typeof query.referenceId !== 'string') fields.referenceId = 'Mã liên kết không hợp lệ.'
    else referenceId = query.referenceId.trim()
  }

  const fromDate = parseVnDateStart(query.from, 'from', fields, false)
  const toDate = parseVnDateStart(query.to, 'to', fields, true)
  if (fromDate && toDate && fromDate >= toDate) {
    fields.to = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.'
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

  const reads = []
  if (targetType === 'all' || ADMIN_AUDIT_TYPES.has(targetType)) {
    const adminFilter = targetType === 'all' ? {} : { targetType }
    reads.push(
      collection('adminAudit')
        .find(adminFilter)
        .toArray()
        .then((docs) => docs.map((doc) => ({
          _id: String(doc._id),
          actorId: String(doc.actorId || ''),
          targetType: doc.targetType || doc.area || 'unknown',
          targetId: String(doc.targetId || doc.reference || ''),
          action: doc.action || '',
          reason: typeof doc.reason === 'string' ? doc.reason : '',
          before: sanitizeAuditValue(doc.before),
          after: sanitizeAuditValue(doc.after),
          referenceId: doc.referenceId ? String(doc.referenceId) : null,
          createdAt: doc.createdAt ?? null,
          source: 'adminAudit',
        }))),
    )
  }

  if (targetType === 'all' || targetType === 'account') {
    reads.push(
      collection('accountDecisions')
        .find({ action: { $exists: false } })
        .toArray()
        .then((docs) => docs.map((doc) => ({
          _id: `account:${String(doc._id)}`,
          actorId: String(doc.actorId || ''),
          targetType: 'account',
          targetId: String(doc.accountId || ''),
          action: doc.status === 'disabled' ? 'disable_account' : 'enable_account',
          reason: typeof doc.reason === 'string' ? doc.reason : '',
          before: null,
          after: sanitizeAuditValue({ status: doc.status, version: doc.version }),
          referenceId: null,
          createdAt: doc.createdAt ?? null,
          source: 'accountDecisions',
        }))),
    )
  }

  if (targetType === 'all' || targetType === 'verification') {
    reads.push(
      collection('verificationHistory')
        .find({})
        .toArray()
        .then((docs) => docs.map((doc) => ({
          _id: `verification:${String(doc._id)}`,
          actorId: String(doc.reviewer || ''),
          targetType: 'verification',
          targetId: String(doc.owner || ''),
          action: `verification_${doc.status || 'decided'}`,
          reason: typeof doc.reason === 'string' ? doc.reason : '',
          before: null,
          after: sanitizeAuditValue({
            status: doc.status,
            version: doc.version,
            documentCount: Array.isArray(doc.documents) ? doc.documents.length : 0,
          }),
          referenceId: String(doc._id || ''),
          createdAt: doc.decidedAt ?? doc.createdAt ?? null,
          source: 'verificationHistory',
        }))),
    )
  }

  const groups = await Promise.all(reads)
  const combined = groups.flat()

  const qNorm = normalizeText(typeof query.q === 'string' ? query.q : '')
  const fromMs = fromDate ? fromDate.getTime() : null
  const toMs = toDate ? toDate.getTime() : null

  const matched = combined.filter((entry) => {
    if (actorId && entry.actorId !== actorId) return false
    if (targetId && entry.targetId !== targetId) return false
    if (action && entry.action !== action) return false
    if (referenceId && entry.referenceId !== referenceId) return false
    if (fromMs !== null || toMs !== null) {
      const createdMs = toTimestampMs(entry.createdAt)
      if (!entry.createdAt) return false
      if (fromMs !== null && createdMs < fromMs) return false
      if (toMs !== null && createdMs >= toMs) return false
    }
    if (qNorm) {
      const hay = normalizeText(
        `${entry._id} ${entry.actorId} ${entry.targetType} ${entry.targetId} ${entry.action} ${entry.reason} ${entry.referenceId || ''} ${entry.source}`,
      )
      if (!hay.includes(qNorm)) return false
    }
    return true
  })

  matched.sort((a, b) => {
    const diff = toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
    if (diff !== 0) return diff
    return String(a._id).localeCompare(String(b._id))
  })

  const page = matched.slice(offset, offset + limit)
  const nextOffset = offset + limit
  const nextCursor = nextOffset < matched.length ? encodeCursor({ offset: nextOffset }) : null

  const actorIds = Array.from(new Set(page.map((item) => item.actorId).filter((id) => isObjectIdOrHexString(id))))
  const actors = actorIds.length
    ? await User.find({ _id: { $in: actorIds } }).select('name').lean()
    : []
  const actorNameMap = new Map(actors.map((u) => [String(u._id), u.name]))

  const items = page.map((entry) => ({
    ...entry,
    actorName: actorNameMap.get(entry.actorId) || '',
    before: sanitizeAuditValue(entry.before),
    after: sanitizeAuditValue(entry.after),
  }))

  return {
    items,
    total: matched.length,
    nextCursor,
  }
}
