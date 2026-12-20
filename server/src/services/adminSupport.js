import { inviteSubject } from './caseActions.js'
import { randomUUID } from 'node:crypto'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { HttpError, validationError } from '../utils/httpError.js'
import { rolesOf } from '../utils/safeUser.js'
import { recordAdminAudit } from './adminAudit.js'
import { resolveReasonCatalog } from './adminCases.js'
import { afterCommit, collection, ensure, notify, requiredText, transaction } from './domain.js'
import { decodeCursor, encodeCursor, normalizeText } from './tutors.js'

export const SUPPORT_STATUSES = new Set(['open', 'in_progress', 'waiting_user', 'resolved', 'closed'])
export const SUPPORT_CATEGORIES = new Set(['account', 'verification', 'connection', 'payment', 'review', 'complaint', 'other'])
export const REQUESTER_ROLES = new Set(['parent', 'tutor'])
const REPLY_STATUSES = new Set(['in_progress', 'waiting_user', 'resolved', 'closed'])

function parseVersion(raw) {
  if (!Number.isSafeInteger(raw) || raw < 1) {
    throw validationError({ version: 'Thiếu hoặc sai phiên bản yêu cầu hỗ trợ.' })
  }
  return raw
}

function toTimestampMs(value) {
  if (!value) return 0
  const ms = new Date(value).getTime()
  return Number.isNaN(ms) ? 0 : ms
}

function ticketAuditSnapshot(doc) {
  return {
    status: doc.status,
    category: doc.category,
    requesterRole: doc.requesterRole,
    assigneeId: doc.assigneeId ?? null,
    escalatedCaseId: doc.escalatedCaseId ?? null,
    referenceId: doc.referenceId ?? null,
    version: doc.version,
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

function serializeTicketRow(doc, nameMap) {
  const requesterId = String(doc.requesterId || '')
  const assigneeId = doc.assigneeId ? String(doc.assigneeId) : null
  return {
    id: String(doc._id),
    requesterId,
    requesterName: nameMap.get(requesterId) || doc.requesterName || '',
    requesterRole: doc.requesterRole,
    category: doc.category,
    subject: doc.subject,
    content: doc.content,
    referenceId: doc.referenceId ?? null,
    status: doc.status,
    assigneeId,
    assigneeName: assigneeId ? (nameMap.get(assigneeId) || doc.assigneeName || '') : '',
    escalatedCaseId: doc.escalatedCaseId ?? null,
    messagesCount: Array.isArray(doc.messages) ? doc.messages.length : 0,
    version: doc.version ?? 1,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? doc.createdAt ?? null,
    resolvedAt: doc.resolvedAt ?? null,
    closedAt: doc.closedAt ?? null,
  }
}

export async function listAdminSupportTickets(query = {}, adminUser = {}) {
  const fields = {}
  const status = query.status === undefined || query.status === '' ? 'all' : String(query.status).trim()
  if (status !== 'all' && !SUPPORT_STATUSES.has(status)) {
    fields.status = 'Trạng thái yêu cầu hỗ trợ không hợp lệ.'
  }

  const category = query.category === undefined || query.category === '' ? 'all' : String(query.category).trim()
  if (category !== 'all' && !SUPPORT_CATEGORIES.has(category)) {
    fields.category = 'Danh mục hỗ trợ không hợp lệ.'
  }

  const requesterRole = query.requesterRole === undefined || query.requesterRole === ''
    ? 'all'
    : String(query.requesterRole).trim()
  if (requesterRole !== 'all' && !REQUESTER_ROLES.has(requesterRole)) {
    fields.requesterRole = 'Vai trò người gửi không hợp lệ.'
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

  const docs = await collection('supportTickets').find({}).toArray()
  const counts = {
    total: docs.length,
    open: 0,
    in_progress: 0,
    waiting_user: 0,
    resolved: 0,
    closed: 0,
  }
  for (const doc of docs) {
    if (Object.hasOwn(counts, doc.status)) counts[doc.status] += 1
  }

  const userIds = docs.flatMap((d) => [d.requesterId, d.assigneeId].filter(Boolean).map(String))
  const nameMap = await loadUserNameMap(userIds)

  const qRaw = typeof query.q === 'string' ? query.q.trim() : ''
  const qNorm = normalizeText(qRaw)
  const qLower = qRaw.toLowerCase()
  const adminId = String(adminUser?.id || '')

  const filtered = docs.filter((doc) => {
    if (status !== 'all' && doc.status !== status) return false
    if (category !== 'all' && doc.category !== category) return false
    if (requesterRole !== 'all' && doc.requesterRole !== requesterRole) return false
    if (mineOnly && String(doc.assigneeId || '') !== adminId) return false
    if (qNorm) {
      const reqName = nameMap.get(String(doc.requesterId || '')) || doc.requesterName || ''
      const hayNorm = normalizeText(`${doc.subject || ''} ${reqName}`)
      const matchesCode = String(doc._id).toLowerCase().includes(qLower)
        || String(doc.referenceId || '').toLowerCase().includes(qLower)
        || String(doc.requesterId || '').toLowerCase().includes(qLower)
      if (!matchesCode && !hayNorm.includes(qNorm)) return false
    }
    return true
  })

  filtered.sort((a, b) => {
    const diff = toTimestampMs(b.updatedAt ?? b.createdAt) - toTimestampMs(a.updatedAt ?? a.createdAt)
    if (diff !== 0) return diff
    return String(a._id).localeCompare(String(b._id))
  })

  const pageDocs = filtered.slice(offset, offset + limit)
  const nextOffset = offset + limit
  const nextCursor = nextOffset < filtered.length ? encodeCursor({ offset: nextOffset }) : null

  return {
    items: pageDocs.map((doc) => serializeTicketRow(doc, nameMap)),
    total: filtered.length,
    nextCursor,
    counts,
  }
}

export async function getAdminSupportTicket(id, session = null) {
  const ticketId = typeof id === 'string' ? id.trim() : ''
  ensure(ticketId.length > 0, 404, 'Không tìm thấy yêu cầu hỗ trợ.')
  const opts = session ? { session } : undefined

  const doc = await collection('supportTickets').findOne({ _id: ticketId }, opts)
  ensure(doc, 404, 'Không tìm thấy yêu cầu hỗ trợ.')

  const actorIds = [doc.requesterId, doc.assigneeId].filter(Boolean).map(String)
  const nameMap = await loadUserNameMap(actorIds, session)
  const base = serializeTicketRow(doc, nameMap)

  const tutorCatalog = await resolveReasonCatalog('tutor', session)
  const parentCatalog = await resolveReasonCatalog('parent', session)

  return {
    ticket: {
      ...base,
      messages: Array.isArray(doc.messages) ? doc.messages : [],
    },
    reasonCatalog: {
      tutor: tutorCatalog,
      parent: parentCatalog,
    },
  }
}

export async function createAdminSupportTicket(body = {}, adminUser = {}) {
  return createTicket(body, adminUser)
}

export function submitSupportTicket(body, user, role) {
  return createTicket({ ...body, requesterId: user.id, requesterRole: role }, null)
}

async function createTicket(body, adminUser) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu tạo yêu cầu hỗ trợ không hợp lệ.' })
  }

  const fields = {}
  const requesterId = typeof body.requesterId === 'string' ? body.requesterId.trim() : ''
  if (!isObjectIdOrHexString(requesterId)) {
    fields.requesterId = 'Mã tài khoản người gửi không hợp lệ.'
  }

  const requesterRole = typeof body.requesterRole === 'string' ? body.requesterRole.trim() : ''
  if (!REQUESTER_ROLES.has(requesterRole)) {
    fields.requesterRole = 'Vai trò người gửi phải là parent hoặc tutor.'
  }

  const category = typeof body.category === 'string' ? body.category.trim() : 'other'
  if (!SUPPORT_CATEGORIES.has(category)) {
    fields.category = 'Danh mục hỗ trợ không hợp lệ.'
  }

  let subject = ''
  if (typeof body.subject !== 'string' || body.subject.trim().length < 5 || body.subject.trim().length > 160) {
    fields.subject = 'Tiêu đề phải từ 5 đến 160 ký tự.'
  } else {
    subject = body.subject.trim()
  }

  let content = ''
  if (typeof body.content !== 'string' || body.content.trim().length < 10 || body.content.trim().length > 2000) {
    fields.content = 'Nội dung phải từ 10 đến 2000 ký tự.'
  } else {
    content = body.content.trim()
  }

  let referenceId = null
  if (body.referenceId !== undefined && body.referenceId !== null && body.referenceId !== '') {
    if (typeof body.referenceId !== 'string' || body.referenceId.trim().length > 128) {
      fields.referenceId = 'Mã tham chiếu tối đa 128 ký tự.'
    } else {
      referenceId = body.referenceId.trim()
    }
  }

  if (Object.keys(fields).length) throw validationError(fields)

  const ticket = await transaction(async (session) => {
    const requester = await User.findById(requesterId).session(session)
    ensure(requester && requester.role !== 'admin', 404, 'Không tìm thấy tài khoản người gửi.')
    ensure(rolesOf(requester).includes(requesterRole), 400, 'Tài khoản này chưa có vai trò đã chọn.')

    const now = new Date()
    const id = randomUUID()
    const doc = {
      _id: id,
      requesterId: requester.id,
      requesterName: requester.name,
      requesterRole,
      category,
      subject,
      content,
      referenceId,
      status: 'open',
      assigneeId: null,
      assigneeName: '',
      escalatedCaseId: null,
      messages: [],
      version: 1,
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
      closedAt: null,
    }

    await collection('supportTickets').insertOne(doc, { session })
    afterCommit(session, 'support:changed', { recipientId: requesterId, recipientRole: requesterRole })
    if (!adminUser) return { id, status: doc.status }
    await recordAdminAudit(
      {
        actorId: adminUser.id,
        targetType: 'support_ticket',
        targetId: id,
        action: 'create',
        reason: subject,
        before: null,
        after: ticketAuditSnapshot(doc),
        referenceId: referenceId ?? id,
      },
      session,
    )

    const detail = await getAdminSupportTicket(id, session)
    return detail.ticket
  })

  return { ticket }
}

export async function assignAdminSupportTicket(id, body = {}, adminUser = {}) {
  const ticketId = typeof id === 'string' ? id.trim() : ''
  ensure(ticketId.length > 0, 404, 'Không tìm thấy yêu cầu hỗ trợ.')
  const version = parseVersion(body?.version)

  const ticket = await transaction(async (session) => {
    const current = await collection('supportTickets').findOne({ _id: ticketId }, { session })
    ensure(current, 404, 'Không tìm thấy yêu cầu hỗ trợ.')

    if (current.status === 'closed') {
      throw new HttpError(409, 'TICKET_CLOSED', 'Yêu cầu hỗ trợ đã đóng, không thể nhận xử lý.')
    }
    if (current.version !== version) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Yêu cầu hỗ trợ đã thay đổi phiên bản. Hãy tải lại.')
    }

    const before = ticketAuditSnapshot(current)
    const nextStatus = current.status === 'open' ? 'in_progress' : current.status
    const now = new Date()

    const updated = await collection('supportTickets').findOneAndUpdate(
      { _id: ticketId, version, status: { $ne: 'closed' } },
      {
        $set: {
          assigneeId: adminUser.id,
          assigneeName: adminUser.name || '',
          status: nextStatus,
          updatedAt: now,
        },
        $inc: { version: 1 },
      },
      { session, returnDocument: 'after' },
    )
    if (!updated) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Yêu cầu hỗ trợ vừa được cập nhật đồng thời.')
    }

    await recordAdminAudit(
      {
        actorId: adminUser.id,
        targetType: 'support_ticket',
        targetId: ticketId,
        action: 'assign',
        reason: typeof body?.reason === 'string' && body.reason.trim() ? body.reason.trim() : 'Nhận xử lý hỗ trợ',
        before,
        after: ticketAuditSnapshot(updated),
        referenceId: updated.referenceId ?? ticketId,
      },
      session,
    )

    const detail = await getAdminSupportTicket(ticketId, session)
    return detail.ticket
  })

  return { ticket }
}

export async function replyAdminSupportTicket(id, body = {}, adminUser = {}) {
  const ticketId = typeof id === 'string' ? id.trim() : ''
  ensure(ticketId.length > 0, 404, 'Không tìm thấy yêu cầu hỗ trợ.')
  const version = parseVersion(body?.version)
  const text = requiredText(body?.text, 'text', 2000)

  let requestedStatus = ''
  if (body?.nextStatus !== undefined && body.nextStatus !== '') {
    if (typeof body.nextStatus !== 'string' || !REPLY_STATUSES.has(body.nextStatus)) {
      throw validationError({ nextStatus: 'Trạng thái tiếp theo không hợp lệ.' })
    }
    requestedStatus = body.nextStatus
  }

  const ticket = await transaction(async (session) => {
    const current = await collection('supportTickets').findOne({ _id: ticketId }, { session })
    ensure(current, 404, 'Không tìm thấy yêu cầu hỗ trợ.')

    if (current.status === 'closed') {
      throw new HttpError(409, 'TICKET_CLOSED', 'Yêu cầu hỗ trợ đã đóng, không thể phản hồi thêm.')
    }
    if (current.version !== version) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Yêu cầu hỗ trợ đã thay đổi phiên bản. Hãy tải lại.')
    }

    const before = ticketAuditSnapshot(current)
    const now = new Date()
    const nextStatus = requestedStatus || (current.status === 'open' ? 'in_progress' : current.status)
    const message = {
      id: randomUUID(),
      senderId: String(adminUser.id),
      senderName: adminUser.name || 'Hỗ trợ',
      senderRole: 'admin',
      text,
      createdAt: now,
    }

    const setFields = {
      status: nextStatus,
      assigneeId: current.assigneeId || String(adminUser.id),
      assigneeName: current.assigneeName || adminUser.name || '',
      updatedAt: now,
    }
    if (nextStatus === 'resolved') {
      setFields.resolvedAt = current.resolvedAt ?? now
    } else if (nextStatus === 'closed') {
      setFields.resolvedAt = current.resolvedAt ?? now
      setFields.closedAt = now
    }

    const updated = await collection('supportTickets').findOneAndUpdate(
      { _id: ticketId, version, status: { $ne: 'closed' } },
      {
        $set: setFields,
        $push: { messages: message },
        $inc: { version: 1 },
      },
      { session, returnDocument: 'after' },
    )
    if (!updated) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Yêu cầu hỗ trợ vừa thay đổi đồng thời.')
    }

    await notify(
      `support:reply:${ticketId}:${updated.version}`,
      String(current.requesterId),
      'supportReply',
      ticketId,
      session,
      current.requesterRole,
    )

    await recordAdminAudit(
      {
        actorId: adminUser.id,
        targetType: 'support_ticket',
        targetId: ticketId,
        action: 'reply',
        reason: text.slice(0, 200),
        before,
        after: ticketAuditSnapshot(updated),
        referenceId: updated.referenceId ?? ticketId,
      },
      session,
    )

    const detail = await getAdminSupportTicket(ticketId, session)
    return detail.ticket
  })

  return { ticket }
}

export async function escalateAdminSupportTicket(id, body = {}, adminUser = {}) {
  const ticketId = typeof id === 'string' ? id.trim() : ''
  ensure(ticketId.length > 0, 404, 'Không tìm thấy yêu cầu hỗ trợ.')
  const version = parseVersion(body?.version)

  const fields = {}
  const subjectRole = typeof body?.subjectRole === 'string' ? body.subjectRole.trim() : ''
  if (!REQUESTER_ROLES.has(subjectRole)) {
    fields.subjectRole = 'Vai trò bị phản ánh phải là parent hoặc tutor.'
  }

  const subjectAccountId = typeof body?.subjectAccountId === 'string' ? body.subjectAccountId.trim() : ''
  if (!isObjectIdOrHexString(subjectAccountId)) {
    fields.subjectAccountId = 'Mã tài khoản bị phản ánh không hợp lệ.'
  }

  const reasonCode = typeof body?.reasonCode === 'string' ? body.reasonCode.trim().toUpperCase() : ''
  if (!reasonCode) {
    fields.reasonCode = 'Cần chọn mã lý do từ cấu hình tố cáo.'
  }

  let connectionId = ''
  if (body?.connectionId !== undefined && body.connectionId !== null && body.connectionId !== '') {
    if (typeof body.connectionId !== 'string' || body.connectionId.trim().length > 128) {
      fields.connectionId = 'Mã kết nối tối đa 128 ký tự.'
    } else {
      connectionId = body.connectionId.trim()
    }
  }

  let customSummary = ''
  if (body?.summary !== undefined && body.summary !== null && body.summary !== '') {
    if (typeof body.summary !== 'string' || body.summary.trim().length > 500) {
      fields.summary = 'Tóm tắt tối đa 500 ký tự.'
    } else {
      customSummary = body.summary.trim()
    }
  }

  if (Object.keys(fields).length) throw validationError(fields)
  const note = requiredText(body?.reason, 'reason', 1000)

  return transaction(async (session) => {
    const current = await collection('supportTickets').findOne({ _id: ticketId }, { session })
    ensure(current, 404, 'Không tìm thấy yêu cầu hỗ trợ.')

    if (current.escalatedCaseId) {
      throw new HttpError(409, 'ALREADY_ESCALATED', 'Yêu cầu hỗ trợ này đã được chuyển sang vụ việc UC10.')
    }
    if (current.version !== version) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Yêu cầu hỗ trợ đã thay đổi phiên bản. Hãy tải lại.')
    }
    if (subjectAccountId === String(current.requesterId)) {
      throw validationError({ subjectAccountId: 'Người bị phản ánh không thể trùng với người gửi yêu cầu.' })
    }

    const subjectUser = await User.findById(subjectAccountId).session(session)
    ensure(subjectUser && subjectUser.role !== 'admin', 404, 'Không tìm thấy tài khoản bị phản ánh.')
    ensure(rolesOf(subjectUser).includes(subjectRole), 400, 'Tài khoản này chưa có vai trò bị phản ánh đã chọn.')

    const requesterUser = await User.findById(current.requesterId).select('name').session(session)
    const catalog = await resolveReasonCatalog(subjectRole, session)
    const matched = catalog.reasons.find((item) => String(item.code).toUpperCase() === reasonCode && item.active !== false)
    if (!matched) {
      throw validationError({ reasonCode: `Mã lý do ${reasonCode} không tồn tại trong cấu hình hiện hành.` })
    }

    const now = new Date()
    const caseId = randomUUID()
    const sharedReferenceId = current.referenceId || current._id
    const caseDoc = {
      _id: caseId,
      incidentId: caseId,
      sourceTicketId: current._id,
      referenceId: sharedReferenceId,
      subjectAccountId: subjectUser.id,
      subjectName: subjectUser.name,
      subjectRole,
      reporterId: requesterUser ? requesterUser.id : String(current.requesterId),
      reporterName: requesterUser ? requesterUser.name : (current.requesterName || ''),
      reporterRole: current.requesterRole,
      connectionId: connectionId || current.referenceId || null,
      teachingId: null,
      parentCaseId: null,
      isAppeal: false,
      originalDecisionVersion: null,
      policyId: catalog.policyId,
      policyVersion: catalog.policyVersion,
      primaryGroup: matched.groupCode,
      primaryReasonCode: matched.code,
      summary: customSummary || current.subject || matched.label,
      evidenceSummary: '',
      items: [
        {
          itemId: randomUUID(),
          reasonCode: matched.code,
          originalReasonCode: matched.code,
          reclassifiedCode: null,
          groupCode: matched.groupCode,
          groupLabel: matched.groupLabel,
          label: matched.label,
          evidenceRules: matched.evidenceRules || '',
          penaltyPoints: Number(matched.penaltyPoints) || 0,
          durationDays: Number(matched.durationDays) || 0,
          countsTowardK: subjectRole === 'tutor' && Boolean(matched.countsTowardK),
          isOther: Boolean(matched.isOther) || matched.code === 'OTHER',
          description: note,
          evidenceRef: sharedReferenceId,
          verdict: 'pending',
          mergedFromCaseId: null,
        },
      ],
      status: 'open',
      state: 'open',
      decision: null,
      decisionVersion: 0,
      penaltyPoints: 0,
      durationDays: 0,
      countsTowardK: false,
      effectiveAt: null,
      expiresAt: null,
      decidedAt: null,
      decidedBy: null,
      internalNote: '',
      publicConclusion: '',
      supplementNote: '',
      assigneeId: null,
      mergedIntoCaseId: null,
      mergedCaseIds: [],
      refundApproved: false,
      parentConfirmed: false,
      tutorConfirmed: false,
      evidenceVerified: false,
      version: 1,
      createdByAdminId: adminUser.id,
      updatedByAdminId: adminUser.id,
      createdAt: now,
      updatedAt: now,
    }

    const sysMessage = {
      id: randomUUID(),
      senderId: String(adminUser.id),
      senderName: adminUser.name || 'Hỗ trợ',
      senderRole: 'admin',
      text: `Đã chuyển vụ việc sang UC10 (${caseId}, tham chiếu ${sharedReferenceId}).`,
      createdAt: now,
    }

    const before = ticketAuditSnapshot(current)
    const nextStatus = current.status === 'open' ? 'in_progress' : current.status

    const updated = await collection('supportTickets').findOneAndUpdate(
      {
        _id: ticketId,
        version,
        $or: [{ escalatedCaseId: null }, { escalatedCaseId: { $exists: false } }],
      },
      {
        $set: {
          escalatedCaseId: caseId,
          referenceId: sharedReferenceId,
          status: nextStatus,
          assigneeId: current.assigneeId || String(adminUser.id),
          assigneeName: current.assigneeName || adminUser.name || '',
          updatedAt: now,
        },
        $push: { messages: sysMessage },
        $inc: { version: 1 },
      },
      { session, returnDocument: 'after' },
    )
    if (!updated) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Yêu cầu hỗ trợ vừa được cập nhật đồng thời.')
    }

    await collection('moderationCases').insertOne(caseDoc, { session })
    await inviteSubject(caseDoc, session)

    await recordAdminAudit(
      {
        actorId: adminUser.id,
        targetType: 'support_ticket',
        targetId: ticketId,
        action: 'escalate_to_case',
        reason: note,
        before,
        after: ticketAuditSnapshot(updated),
        referenceId: sharedReferenceId,
      },
      session,
    )

    await notify(
      `support:escalate:${ticketId}`,
      String(current.requesterId),
      'supportEscalated',
      caseId,
      session,
      current.requesterRole,
    )

    const detail = await getAdminSupportTicket(ticketId, session)
    return {
      ticket: detail.ticket,
      escalatedCase: {
        _id: caseId,
        incidentId: caseId,
        referenceId: sharedReferenceId,
        status: 'open',
      },
    }
  })
}
