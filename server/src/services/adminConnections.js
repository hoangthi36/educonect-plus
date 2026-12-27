import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { collection, ensure } from './domain.js'
import { decodeCursor, encodeCursor, normalizeText } from './tutors.js'

export const CONNECTION_STATUSES = new Set(['pending', 'chat', 'confirmed', 'declined', 'closed'])
export const TEACHING_STATUSES = new Set(['active', 'ended', 'none'])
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

export async function listAdminConnections(query = {}) {
  const fields = {}
  const status = query.status === undefined || query.status === '' ? 'all' : String(query.status).trim()
  if (status !== 'all' && !CONNECTION_STATUSES.has(status)) {
    fields.status = 'Trạng thái kết nối không hợp lệ.'
  }

  const teachingStatus = query.teachingStatus === undefined || query.teachingStatus === ''
    ? 'all'
    : String(query.teachingStatus).trim()
  if (teachingStatus !== 'all' && !TEACHING_STATUSES.has(teachingStatus)) {
    fields.teachingStatus = 'Trạng thái lớp học không hợp lệ.'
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

  const [connDocs, teachingDocs, holdDocs] = await Promise.all([
    collection('connections').find({}).toArray(),
    collection('teachingRecords')
      .find({}, { projection: { _id: 1, connectionId: 1, status: 1, confirmedAt: 1, endedAt: 1, endedBy: 1 } })
      .toArray(),
    collection('tokenHolds')
      .find({}, { projection: { _id: 1, state: 1 } })
      .toArray(),
  ])

  const teachingByConnId = new Map()
  for (const tDoc of teachingDocs) {
    teachingByConnId.set(String(tDoc.connectionId ?? tDoc._id), tDoc)
  }
  const holdByConnId = new Map(holdDocs.map((h) => [String(h._id), h.state || 'held']))

  const userIds = connDocs.flatMap((c) => [c.parentId, c.tutorId].filter(Boolean).map(String))
  const nameMap = await loadUserNameMap(userIds)

  const counts = {
    total: connDocs.length,
    pending: 0,
    chat: 0,
    confirmed: 0,
    declined: 0,
    closed: 0,
    activeClasses: 0,
  }

  const enriched = connDocs.map((c) => {
    const id = String(c._id)
    const teaching = teachingByConnId.get(id) ?? null
    const tStatus = teaching?.status || 'none'
    if (Object.hasOwn(counts, c.status)) counts[c.status] += 1
    if (tStatus === 'active') counts.activeClasses += 1

    const parentId = String(c.parentId || '')
    const tutorId = String(c.tutorId || '')
    return {
      id,
      parentId,
      parentName: nameMap.get(parentId) || '',
      tutorId,
      tutorName: nameMap.get(tutorId) || '',
      senderId: String(c.senderId || ''),
      status: c.status,
      version: c.version ?? 0,
      messageCount: c.messageCount ?? 0,
      holdState: holdByConnId.get(id) || 'none',
      teachingStatus: tStatus,
      sourcePostId: c.sourcePostId ?? c.postId ?? null,
      createdAt: c.createdAt ?? null,
      confirmedAt: teaching?.confirmedAt ?? c.confirmedAt ?? null,
      endedAt: teaching?.endedAt ?? c.endedAt ?? null,
    }
  })

  const qRaw = typeof query.q === 'string' ? query.q.trim() : ''
  const qNorm = normalizeText(qRaw)
  const qLower = qRaw.toLowerCase()
  const fromMs = fromDate ? fromDate.getTime() : null
  const toMs = toDate ? toDate.getTime() : null

  const filtered = enriched.filter((item) => {
    if (status !== 'all' && item.status !== status) return false
    if (teachingStatus !== 'all' && item.teachingStatus !== teachingStatus) return false
    if (fromMs !== null || toMs !== null) {
      const createdMs = toTimestampMs(item.createdAt)
      if (!item.createdAt || createdMs === 0) return false
      if (fromMs !== null && createdMs < fromMs) return false
      if (toMs !== null && createdMs >= toMs) return false
    }
    if (qNorm) {
      const hayNorm = normalizeText(`${item.parentName} ${item.tutorName}`)
      const matchesId = item.sourcePostId?.toLowerCase().includes(qLower)
        || item.id.toLowerCase().includes(qLower)
        || item.parentId.toLowerCase().includes(qLower)
        || item.tutorId.toLowerCase().includes(qLower)
      if (!matchesId && !hayNorm.includes(qNorm)) return false
    }
    return true
  })

  filtered.sort((a, b) => {
    const diff = toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
    if (diff !== 0) return diff
    return a.id.localeCompare(b.id)
  })

  const pageItems = filtered.slice(offset, offset + limit)
  const nextOffset = offset + limit
  const nextCursor = nextOffset < filtered.length ? encodeCursor({ offset: nextOffset }) : null

  return {
    items: pageItems,
    total: filtered.length,
    nextCursor,
    counts,
  }
}

export async function getAdminConnection(id, adminUser = {}) {
  const connId = typeof id === 'string' ? id.trim() : ''
  ensure(connId.length > 0, 404, 'Không tìm thấy kết nối.')

  const conn = await collection('connections').findOne({ _id: connId })
  ensure(conn, 404, 'Không tìm thấy kết nối.')

  const tokensAllowed = Array.isArray(adminUser?.adminPermissions) && adminUser.adminPermissions.includes('tokens')

  const [teaching, hold, casesDocs, refundDocs, ledgerDocs] = await Promise.all([
    collection('teachingRecords').findOne(
      { $or: [{ _id: connId }, { connectionId: connId }] },
      { projection: { _id: 1, connectionId: 1, status: 1, confirmedAt: 1, endedAt: 1, endedBy: 1 } },
    ),
    collection('tokenHolds').findOne({ _id: connId }, { projection: { _id: 1, state: 1 } }),
    collection('moderationCases')
      .find(
        { $or: [{ connectionId: connId }, { teachingId: connId }] },
        { projection: { _id: 1, incidentId: 1, status: 1, decision: 1 } },
      )
      .toArray(),
    collection('refundRequests')
      .find(
        { connectionId: connId },
        { projection: { _id: 1, status: 1, ledgerEntryId: 1 } },
      )
      .toArray(),
    tokensAllowed
      ? collection('tokenLedger').find({ reference: connId }).sort({ createdAt: -1 }).toArray()
      : Promise.resolve(null),
  ])

  const nameMap = await loadUserNameMap(
    [conn.parentId, conn.tutorId, teaching?.endedBy].filter(Boolean).map(String),
  )

  return {
    connection: {
      id: String(conn._id),
      parentId: String(conn.parentId || ''),
      parentName: nameMap.get(String(conn.parentId || '')) || '',
      tutorId: String(conn.tutorId || ''),
      tutorName: nameMap.get(String(conn.tutorId || '')) || '',
      senderId: String(conn.senderId || ''),
      status: conn.status,
      version: conn.version ?? 0,
      messageCount: conn.messageCount ?? 0,
      proposal: conn.proposal
        ? {
            id: conn.proposal.id,
            author: conn.proposal.author,
            content: conn.proposal.content,
            schedule: conn.proposal.schedule,
            fee: conn.proposal.fee,
          }
        : null,
      holdState: hold?.state || 'none',
      sourcePostId: conn.sourcePostId ?? conn.postId ?? null,
      createdAt: conn.createdAt ?? null,
      confirmedAt: conn.confirmedAt ?? null,
      endedAt: conn.endedAt ?? null,
    },
    teaching: teaching
      ? {
          id: String(teaching._id),
          status: teaching.status,
          confirmedAt: teaching.confirmedAt ?? null,
          endedAt: teaching.endedAt ?? null,
          endedBy: teaching.endedBy ? String(teaching.endedBy) : null,
          endedByName: teaching.endedBy ? (nameMap.get(String(teaching.endedBy)) || '') : '',
        }
      : null,
    cases: casesDocs.map((c) => ({
      id: String(c._id),
      incidentId: String(c.incidentId ?? c._id),
      status: c.status || '',
      decision: c.decision ?? null,
    })),
    refunds: refundDocs.map((r) => ({
      id: String(r._id),
      status: r.status || '',
      ledgerEntryId: r.ledgerEntryId ?? null,
    })),
    ledgerRestricted: !tokensAllowed,
    ledger: tokensAllowed
      ? ledgerDocs.map((entry) => ({
          id: String(entry._id),
          type: entry.type,
          delta: entry.delta,
          reference: entry.reference,
          caseId: entry.caseId ?? null,
          status: entry.status || 'posted',
          createdAt: entry.createdAt ?? null,
        }))
      : null,
  }
}
