import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { DASHBOARD_TIMEZONE, monthStartUtc, shiftYearMonth } from './adminDashboard.js'
import { collection } from './domain.js'
import { decodeCursor, encodeCursor, normalizeText } from './tutors.js'

export const PAYMENT_STATUSES = new Set(['pending', 'reconciling', 'review', 'paid', 'cancelled', 'expired', 'failed'])
export const LEDGER_TYPES = new Set(['purchase', 'hold', 'release', 'consume', 'refund'])

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/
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

function resolveDateWindow(query, fields) {
  if (query.month !== undefined && query.month !== '') {
    if (typeof query.month !== 'string' || !MONTH_PATTERN.test(query.month.trim())) {
      fields.month = 'Tháng phải có định dạng YYYY-MM.'
      return { month: null, start: null, end: null }
    }
    const trimmed = query.month.trim()
    const match = trimmed.match(MONTH_PATTERN)
    const year = Number(match[1])
    const month = Number(match[2])
    const next = shiftYearMonth(year, month, 1)
    return {
      month: trimmed,
      start: monthStartUtc(year, month),
      end: monthStartUtc(next.year, next.month),
    }
  }

  const fromDate = parseVnDateStart(query.from, 'from', fields, false)
  const toDate = parseVnDateStart(query.to, 'to', fields, true)
  if (fromDate && toDate && fromDate >= toDate) {
    fields.to = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.'
  }
  return {
    month: null,
    start: fromDate,
    end: toDate,
  }
}

function toTimestampMs(value) {
  if (!value) return 0
  const ms = new Date(value).getTime()
  return Number.isNaN(ms) ? 0 : ms
}

async function loadUserNameMap(ids) {
  const validIds = Array.from(new Set(ids.filter((id) => typeof id === 'string' && isObjectIdOrHexString(id))))
  if (!validIds.length) return new Map()
  const users = await User.find({ _id: { $in: validIds } }).select('name').lean()
  return new Map(users.map((u) => [String(u._id), u.name]))
}

function parsePagination(query, fields) {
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
  return { limit, offset }
}

export async function listAdminPayments(query = {}) {
  const fields = {}
  const status = query.status === undefined || query.status === '' ? 'all' : String(query.status).trim()
  if (status !== 'all' && !PAYMENT_STATUSES.has(status)) {
    fields.status = 'Trạng thái đơn thanh toán không hợp lệ.'
  }

  const window = resolveDateWindow(query, fields)
  const { limit, offset } = parsePagination(query, fields)
  if (Object.keys(fields).length) throw validationError(fields)

  const rawOrders = await collection('payments').find({}).toArray()
  const tutorIds = rawOrders.map((o) => String(o.tutorId || '')).filter(Boolean)
  const nameMap = await loadUserNameMap(tutorIds)

  const qRaw = typeof query.q === 'string' ? query.q.trim() : ''
  const qNorm = normalizeText(qRaw)
  const qLower = qRaw.toLowerCase()
  const startMs = window.start ? window.start.getTime() : null
  const endMs = window.end ? window.end.getTime() : null

  const seenIds = new Set()
  const baseMatched = []

  for (const doc of rawOrders) {
    const id = String(doc._id)
    if (seenIds.has(id)) continue
    seenIds.add(id)

    const effectiveAt = doc.updatedAt ?? doc.createdAt ?? null
    const tsMs = toTimestampMs(effectiveAt)
    if (startMs !== null || endMs !== null) {
      if (!effectiveAt || tsMs === 0) continue
      if (startMs !== null && tsMs < startMs) continue
      if (endMs !== null && tsMs >= endMs) continue
    }

    const tutorId = String(doc.tutorId || '')
    const tutorName = nameMap.get(tutorId) || ''
    const transferId = doc.transferId ? String(doc.transferId) : ''

    if (qNorm) {
      const hayNorm = normalizeText(tutorName)
      const idMatch = id.toLowerCase().includes(qLower)
        || tutorId.toLowerCase().includes(qLower)
        || transferId.toLowerCase().includes(qLower)
      if (!idMatch && !hayNorm.includes(qNorm)) continue
    }

    baseMatched.push({
      id,
      tutorId,
      tutorName,
      amount: doc.amount ?? 0,
      receivedAmount: doc.receivedAmount,
      quantity: doc.quantity ?? 0,
      currency: doc.currency || 'VND',
      sandbox: doc.sandbox === true,
      provider: doc.provider ?? 'manual',
      status: doc.status || 'pending',
      transferId,
      createdAt: doc.createdAt ?? null,
      updatedAt: doc.updatedAt ?? null,
      effectiveAt,
      tsMs,
    })
  }

  const summary = {
    totalOrders: baseMatched.length,
    paidOrders: 0,
    paidAmountVnd: 0,
    reviewOrders: 0,
    reconcilingOrders: 0,
    pendingOrders: 0,
    currency: 'VND',
  }

  for (const item of baseMatched) {
    if (item.status === 'paid' && item.currency === 'VND' && Number.isFinite(item.amount) && item.amount >= 0) {
      summary.paidOrders += 1
      summary.paidAmountVnd += item.amount
    } else if (item.status === 'review') {
      summary.reviewOrders += 1
    } else if (item.status === 'reconciling') {
      summary.reconcilingOrders += 1
    } else if (item.status === 'pending') {
      summary.pendingOrders += 1
    }
  }

  const filtered = status === 'all' ? baseMatched : baseMatched.filter((item) => item.status === status)
  filtered.sort((a, b) => (b.tsMs - a.tsMs) || a.id.localeCompare(b.id))

  const pageItems = filtered.slice(offset, offset + limit).map((item) => ({
    id: item.id,
    tutorId: item.tutorId,
    tutorName: item.tutorName,
    amount: item.amount,
    receivedAmount: item.receivedAmount,
    quantity: item.quantity,
    currency: item.currency,
    sandbox: item.sandbox,
    provider: item.provider,
    status: item.status,
    transferId: item.transferId || null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }))
  const nextOffset = offset + limit
  const nextCursor = nextOffset < filtered.length ? encodeCursor({ offset: nextOffset }) : null

  return {
    items: pageItems,
    total: filtered.length,
    nextCursor,
    summary,
    month: window.month,
    timezone: DASHBOARD_TIMEZONE,
    integrationStatus: {
      reconciliationConfigured: false,
    },
  }
}

export async function listAdminLedger(query = {}) {
  const fields = {}
  const type = query.type === undefined || query.type === '' ? 'all' : String(query.type).trim()
  if (type !== 'all' && !LEDGER_TYPES.has(type)) {
    fields.type = 'Loại bút toán Token không hợp lệ.'
  }

  const window = resolveDateWindow(query, fields)
  const { limit, offset } = parsePagination(query, fields)
  if (Object.keys(fields).length) throw validationError(fields)

  const rawEntries = await collection('tokenLedger').find({}).toArray()
  const userIds = rawEntries.flatMap((entry) => [entry.tutorId, entry.parentId].filter(Boolean).map(String))
  const nameMap = await loadUserNameMap(userIds)

  const qRaw = typeof query.q === 'string' ? query.q.trim() : ''
  const qNorm = normalizeText(qRaw)
  const qLower = qRaw.toLowerCase()
  const startMs = window.start ? window.start.getTime() : null
  const endMs = window.end ? window.end.getTime() : null

  const baseMatched = []
  for (const doc of rawEntries) {
    const tsMs = toTimestampMs(doc.createdAt)
    if (startMs !== null || endMs !== null) {
      if (!doc.createdAt || tsMs === 0) continue
      if (startMs !== null && tsMs < startMs) continue
      if (endMs !== null && tsMs >= endMs) continue
    }

    const id = String(doc._id)
    const tutorId = String(doc.tutorId || '')
    const parentId = doc.parentId ? String(doc.parentId) : null
    const tutorName = nameMap.get(tutorId) || ''
    const parentName = parentId ? (nameMap.get(parentId) || '') : ''
    const reference = String(doc.reference || '')
    const caseId = doc.caseId ? String(doc.caseId) : null

    if (qNorm) {
      const hayNorm = normalizeText(`${tutorName} ${parentName}`)
      const idMatch = id.toLowerCase().includes(qLower)
        || reference.toLowerCase().includes(qLower)
        || (caseId && caseId.toLowerCase().includes(qLower))
        || tutorId.toLowerCase().includes(qLower)
        || (parentId && parentId.toLowerCase().includes(qLower))
      if (!idMatch && !hayNorm.includes(qNorm)) continue
    }

    baseMatched.push({
      id,
      type: doc.type,
      delta: doc.delta ?? {},
      reference,
      caseId,
      tutorId,
      tutorName,
      parentId,
      parentName,
      status: doc.status || 'posted',
      createdAt: doc.createdAt ?? null,
      tsMs,
    })
  }

  const counts = {
    total: baseMatched.length,
    purchase: 0,
    hold: 0,
    release: 0,
    consume: 0,
    refund: 0,
  }
  for (const entry of baseMatched) {
    if (Object.hasOwn(counts, entry.type)) counts[entry.type] += 1
  }

  const filtered = type === 'all' ? baseMatched : baseMatched.filter((entry) => entry.type === type)
  filtered.sort((a, b) => (b.tsMs - a.tsMs) || a.id.localeCompare(b.id))

  const pageItems = filtered.slice(offset, offset + limit).map(({ tsMs: _ignored, ...rest }) => rest)
  const nextOffset = offset + limit
  const nextCursor = nextOffset < filtered.length ? encodeCursor({ offset: nextOffset }) : null

  return {
    items: pageItems,
    total: filtered.length,
    nextCursor,
    counts,
    month: window.month,
    timezone: DASHBOARD_TIMEZONE,
  }
}
