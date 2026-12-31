import { inviteSubject } from './caseActions.js'
import { randomUUID } from 'node:crypto'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { activeRolesOf, rolesOf } from '../utils/safeUser.js'
import { resolveReasonCatalog } from './adminCases.js'
import { collection, ensure, notifyCaseAdmins, reportChanged, transaction } from './domain.js'
import { checkFile } from './verification.js'

export const REPORT_CONTEXT_TYPES = new Set(['connection', 'teaching', 'post', 'tutor_profile'])
export const MAX_ITEMS_PER_REPORT = 10
export const MAX_EVIDENCE_PER_CASE = 10
const MAX_EVIDENCE_PER_ITEM = 5
const MAX_MESSAGES_PER_ITEM = 10
const MAX_EVIDENCE_BYTES = 3 * 1024 * 1024
const REQUEST_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/

function oppositeRole(activeRole) {
  return activeRole === 'parent' ? 'tutor' : 'parent'
}

function readOptionalText(raw, key, max, fields) {
  if (raw === undefined || raw === null) return ''
  if (typeof raw !== 'string') {
    fields[key] = 'Giá trị phải là chuỗi.'
    return ''
  }
  const trimmed = raw.trim()
  if (trimmed.length > max) {
    fields[key] = `Tối đa ${max} ký tự.`
    return ''
  }
  return trimmed
}

function readOccurredAt(raw, fields) {
  if (raw === undefined || raw === null || raw === '') return null
  if (typeof raw !== 'string' || Number.isNaN(new Date(raw.trim()).getTime())) {
    fields.occurredAt = 'Thời điểm xảy ra không hợp lệ.'
    return null
  }
  const date = new Date(raw.trim())
  if (date.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    fields.occurredAt = 'Thời điểm xảy ra không thể ở tương lai.'
    return null
  }
  return date
}

function serializeClientReport(doc) {
  if (!doc) return null
  return {
    id: String(doc._id),
    contextType: doc.contextType || null,
    contextId: doc.contextId || null,
    connectionId: doc.connectionId || null,
    teachingId: doc.teachingId || null,
    postId: doc.postId || null,
    subjectRole: doc.subjectRole,
    subjectName: doc.subjectName || '',
    primaryReasonCode: doc.primaryReasonCode || '',
    primaryGroup: doc.primaryGroup || '',
    summary: doc.summary || '',
    status: doc.status,
    decision: doc.decision ?? null,
    publicConclusion: doc.publicConclusion || '',
    supplementNote: doc.supplementNote || '',
    evidenceIds: Array.isArray(doc.evidenceIds) ? doc.evidenceIds : [],
    items: (doc.items || []).map((item) => ({
      itemId: item.itemId,
      reasonCode: item.reasonCode,
      groupLabel: item.groupLabel,
      label: item.label,
      description: item.description,
      evidenceRef: item.evidenceRef || '',
      evidenceIds: Array.isArray(item.evidenceIds) ? item.evidenceIds : [],
      messageIds: Array.isArray(item.messageIds) ? item.messageIds : [],
      verdict: item.verdict || 'pending',
    })),
    occurredAt: doc.occurredAt ?? null,
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
    decidedAt: doc.decidedAt ?? null,
  }
}

export async function getClientReportPolicy(query = {}, activeRole) {
  const expectedSubjectRole = oppositeRole(activeRole)
  let subjectRole = expectedSubjectRole

  if (query.subjectRole !== undefined && query.subjectRole !== '') {
    if (typeof query.subjectRole !== 'string' || !['tutor', 'parent'].includes(query.subjectRole.trim())) {
      throw validationError({ subjectRole: 'Vai trò bị phản ánh phải là tutor hoặc parent.' })
    }
    subjectRole = query.subjectRole.trim()
    ensure(subjectRole === expectedSubjectRole, 403, 'Chỉ có thể gửi phản ánh đối với vai trò đối diện.')
  }

  const fields = {}
  const occurredAt = readOccurredAt(query.occurredAt, fields)
  if (Object.keys(fields).length) throw validationError(fields)
  const catalog = await resolveReasonCatalog(subjectRole, undefined, occurredAt)
  return {
    subjectRole,
    policyId: catalog.policyId,
    policyVersion: catalog.policyVersion,
    policySource: catalog.policySource,
    reasons: catalog.reasons
      .filter((item) => item.active !== false)
      .map((item) => ({
        code: item.code,
        groupCode: item.groupCode,
        groupLabel: item.groupLabel,
        label: item.label,
        evidenceRules: item.evidenceRules || '',
        isOther: Boolean(item.isOther) || item.code === 'OTHER',
      })),
  }
}

export async function uploadReportEvidence(
  buffer,
  { filename = '', caption = '', caseId = null } = {},
  authUser,
  activeRole,
) {
  const mime = checkFile(buffer)
  ensure(buffer.length <= MAX_EVIDENCE_BYTES, 400, 'Tệp chứng cứ tối đa 3 MB.')

  const fields = {}
  const cleanFilename = readOptionalText(filename, 'filename', 120, fields)
  const cleanCaption = readOptionalText(caption, 'caption', 300, fields)
  if (Object.keys(fields).length) throw validationError(fields)

  const cleanCaseId = typeof caseId === 'string' && caseId.trim() ? caseId.trim() : null
  const evidenceId = randomUUID()
  const now = new Date()

  if (!cleanCaseId) {
    await collection('reportEvidence').insertOne({
      _id: evidenceId,
      caseId: null,
      uploaderId: String(authUser.id),
      uploaderRole: activeRole,
      mime,
      size: buffer.length,
      filename: cleanFilename,
      caption: cleanCaption,
      bytes: Buffer.from(buffer),
      createdAt: now,
    })

    return {
      id: evidenceId,
      evidence: {
        id: evidenceId,
        caseId: null,
        mime,
        size: buffer.length,
        filename: cleanFilename,
        caption: cleanCaption,
        createdAt: now,
      },
    }
  }

  return transaction(async (session) => {
    const caseDoc = await collection('moderationCases').findOne({ _id: cleanCaseId }, { session })
    ensure(caseDoc, 404, 'Không tìm thấy vụ việc cần bổ sung chứng cứ.')
    ensure(String(caseDoc.reporterId || '') === String(authUser.id), 403, 'Chỉ người gửi phản ánh mới được bổ sung chứng cứ.')
    ensure(caseDoc.status !== 'resolved', 409, 'Vụ việc đã kết luận, không thể bổ sung chứng cứ mới.')

    const currentCount = await collection('reportEvidence').countDocuments({ caseId: cleanCaseId }, { session })
    ensure(currentCount < MAX_EVIDENCE_PER_CASE, 400, `Mỗi vụ việc chỉ đính kèm tối đa ${MAX_EVIDENCE_PER_CASE} tệp chứng cứ.`)

    await collection('reportEvidence').insertOne({
      _id: evidenceId,
      caseId: cleanCaseId,
      uploaderId: String(authUser.id),
      uploaderRole: activeRole,
      mime,
      size: buffer.length,
      filename: cleanFilename,
      caption: cleanCaption,
      bytes: Buffer.from(buffer),
      createdAt: now,
    }, { session })

    await collection('moderationCases').updateOne(
      { _id: cleanCaseId },
      {
        $addToSet: { evidenceIds: evidenceId },
        $set: { updatedAt: now },
      },
      { session },
    )
    reportChanged(session, caseDoc)

    return {
      id: evidenceId,
      evidence: {
        id: evidenceId,
        caseId: cleanCaseId,
        mime,
        size: buffer.length,
        filename: cleanFilename,
        caption: cleanCaption,
        createdAt: now,
      },
    }
  })
}

export async function readReportEvidence(evidenceId, authUser, activeRole) {
  const id = typeof evidenceId === 'string' ? evidenceId.trim() : ''
  ensure(id, 404, 'Không tìm thấy tệp chứng cứ.')

  const doc = await collection('reportEvidence').findOne({ _id: id })
  ensure(doc && doc.bytes, 404, 'Không tìm thấy tệp chứng cứ.')

  const isUploader = String(doc.uploaderId) === String(authUser.id)
  const isCasesAdmin = activeRole === 'admin'
    && Array.isArray(authUser.adminPermissions)
    && authUser.adminPermissions.includes('cases')
  ensure(isUploader || isCasesAdmin, 403, 'Bạn không có quyền xem tệp chứng cứ này.')

  return {
    mime: doc.mime,
    bytes: Buffer.isBuffer(doc.bytes) ? doc.bytes : Buffer.from(doc.bytes.buffer),
    filename: doc.filename || '',
  }
}

async function resolveReportContext(contextType, contextId, authUser, activeRole, session) {
  const callerId = String(authUser.id)

  if (contextType === 'connection') {
    const conn = await collection('connections').findOne({ _id: contextId }, { session })
    ensure(conn, 404, 'Không tìm thấy kết nối.')
    const belongs = activeRole === 'parent' ? conn.parentId === callerId : conn.tutorId === callerId
    ensure(belongs, 403, 'Bạn không thuộc cuộc kết nối này.')

    const subjectRole = oppositeRole(activeRole)
    const subjectAccountId = activeRole === 'parent' ? String(conn.tutorId) : String(conn.parentId)
    const teaching = await collection('teachingRecords').findOne({ connectionId: conn._id }, { session })

    return {
      subjectRole,
      subjectAccountId,
      connectionId: String(conn._id),
      teachingId: teaching ? String(teaching._id) : null,
      postId: null,
    }
  }

  if (contextType === 'teaching') {
    const record = await collection('teachingRecords').findOne({ _id: contextId }, { session })
    ensure(record, 404, 'Không tìm thấy lớp học.')
    const belongs = activeRole === 'parent' ? record.parentId === callerId : record.tutorId === callerId
    ensure(belongs, 403, 'Bạn không thuộc lớp học này.')

    return {
      subjectRole: oppositeRole(activeRole),
      subjectAccountId: activeRole === 'parent' ? String(record.tutorId) : String(record.parentId),
      connectionId: record.connectionId ? String(record.connectionId) : null,
      teachingId: String(record._id),
      postId: null,
    }
  }

  if (contextType === 'post') {
    const post = await collection('posts').findOne({ _id: contextId }, { session })
    ensure(post && !post.deletedAt && post.status === 'published', 404, 'Không tìm thấy bài đăng công khai.')
    ensure(String(post.authorId) !== callerId, 400, 'Không thể tự tố cáo bài đăng của chính mình.')
    const expectedKind = activeRole === 'parent' ? 'tutor_promo' : 'parent_need'
    ensure(post.kind === expectedKind, 403, 'Chỉ có thể tố cáo bài đăng của vai trò đối diện.')

    return {
      subjectRole: oppositeRole(activeRole),
      subjectAccountId: String(post.authorId),
      connectionId: null,
      teachingId: null,
      postId: String(post._id),
    }
  }

  ensure(activeRole === 'parent', 403, 'Chỉ phụ huynh mới có thể tố cáo trực tiếp từ hồ sơ gia sư.')
  ensure(isObjectIdOrHexString(contextId), 404, 'Không tìm thấy hồ sơ gia sư.')
  ensure(contextId.toLowerCase() !== callerId.toLowerCase(), 400, 'Không thể tự tố cáo tài khoản của chính mình.')

  const tutorUser = await User.findById(contextId).session(session)
  ensure(
    tutorUser && tutorUser.role !== 'admin' && activeRolesOf(tutorUser).includes('tutor'),
    404,
    'Không tìm thấy tài khoản gia sư.',
  )

  return {
    subjectRole: 'tutor',
    subjectAccountId: tutorUser.id,
    connectionId: null,
    teachingId: null,
    postId: null,
  }
}

export async function submitClientReport(body = {}, authUser, activeRole) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu phản ánh không hợp lệ.' })
  }

  const fields = {}
  const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : ''
  if (!REQUEST_ID_PATTERN.test(requestId)) {
    fields.requestId = 'Mã yêu cầu gửi phản ánh không hợp lệ.'
  }

  const contextType = typeof body.contextType === 'string' ? body.contextType.trim() : ''
  if (!REPORT_CONTEXT_TYPES.has(contextType)) {
    fields.contextType = 'Ngữ cảnh phản ánh không hợp lệ.'
  }

  const contextId = typeof body.contextId === 'string' ? body.contextId.trim() : ''
  if (!contextId || contextId.length > 128) {
    fields.contextId = 'Thiếu mã đối tượng hoặc giao dịch liên quan.'
  }

  const occurredAt = readOccurredAt(body.occurredAt, fields)

  const summary = readOptionalText(body.summary, 'summary', 500, fields)

  if (!Array.isArray(body.items) || body.items.length === 0) {
    fields.items = 'Cần chọn ít nhất 1 lý do tố cáo.'
  } else if (body.items.length > MAX_ITEMS_PER_REPORT) {
    fields.items = `Tối đa ${MAX_ITEMS_PER_REPORT} lý do trong một lần gửi.`
  }

  if (Object.keys(fields).length) throw validationError(fields)

  const callerId = String(authUser.id)
  const receiptKey = `${callerId}:${activeRole}:${requestId}`

  return transaction(async (session) => {
    const existingReceipt = await collection('reportRequests').findOne({ _id: receiptKey }, { session })
    if (existingReceipt) {
      const existingCase = await collection('moderationCases').findOne({ _id: existingReceipt.caseId }, { session })
      ensure(existingCase, 409, 'Trạng thái phản ánh đã thay đổi.')
      return {
        report: serializeClientReport(existingCase),
        idempotent: true,
      }
    }

    const ctx = await resolveReportContext(contextType, contextId, authUser, activeRole, session)
    const subjectUser = await User.findById(ctx.subjectAccountId).session(session)
    ensure(subjectUser && subjectUser.role !== 'admin' && rolesOf(subjectUser).includes(ctx.subjectRole), 404, 'Không tìm thấy tài khoản bị phản ánh.')
    ensure(subjectUser.id !== callerId, 400, 'Không thể tự tố cáo tài khoản của chính mình.')

    const catalog = await resolveReasonCatalog(ctx.subjectRole, session, occurredAt)
    const reasonByCode = new Map(catalog.reasons.map((item) => [String(item.code).toUpperCase(), item]))

    const itemFields = {}
    const parsedItems = []
    const allEvidenceIds = new Set()

    for (let idx = 0; idx < body.items.length; idx += 1) {
      const raw = body.items[idx]
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        itemFields[`items.${idx}`] = 'Dữ liệu mục tố cáo không hợp lệ.'
        continue
      }

      const code = typeof raw.reasonCode === 'string' ? raw.reasonCode.trim().toUpperCase() : ''
      const matched = reasonByCode.get(code)
      if (!matched || matched.active === false) {
        itemFields[`items.${idx}.reasonCode`] = `Mã lý do ${code || '?'} không hợp lệ với cấu hình hiện hành.`
        continue
      }

      const description = readOptionalText(raw.description, `items.${idx}.description`, 1000, itemFields)
      if (!description || description.length < 5) {
        itemFields[`items.${idx}.description`] = 'Mô tả hành vi cần tối thiểu 5 ký tự.'
      }

      const evidenceRefInput = readOptionalText(raw.evidenceRef, `items.${idx}.evidenceRef`, 300, itemFields)

      let evidenceIds = []
      if (raw.evidenceIds !== undefined) {
        if (!Array.isArray(raw.evidenceIds) || raw.evidenceIds.length > MAX_EVIDENCE_PER_ITEM) {
          itemFields[`items.${idx}.evidenceIds`] = `Mỗi mục tối đa ${MAX_EVIDENCE_PER_ITEM} tệp chứng cứ.`
        } else {
          evidenceIds = Array.from(new Set(
            raw.evidenceIds.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean),
          ))
        }
      }

      for (const evId of evidenceIds) {
        const evDoc = await collection('reportEvidence').findOne({ _id: evId }, { session })
        if (!evDoc || String(evDoc.uploaderId) !== callerId || evDoc.caseId !== null || evDoc.reviewReportId) {
          itemFields[`items.${idx}.evidenceIds`] = 'Tệp chứng cứ không hợp lệ hoặc đã gắn với vụ việc khác.'
          break
        }
        allEvidenceIds.add(evId)
      }

      let messageIds = []
      if (raw.messageIds !== undefined) {
        if (!Array.isArray(raw.messageIds) || raw.messageIds.length > MAX_MESSAGES_PER_ITEM) {
          itemFields[`items.${idx}.messageIds`] = `Mỗi mục tối đa ${MAX_MESSAGES_PER_ITEM} tin nhắn dẫn chiếu.`
        } else {
          messageIds = Array.from(new Set(
            raw.messageIds.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean),
          ))
        }
      }

      if (messageIds.length > 0) {
        if (!ctx.connectionId) {
          itemFields[`items.${idx}.messageIds`] = 'Chỉ dẫn chiếu tin nhắn khi tố cáo trong ngữ cảnh kết nối hoặc lớp học.'
        } else {
          for (const msgId of messageIds) {
            const msgDoc = await collection('messages').findOne({ _id: msgId, connectionId: ctx.connectionId }, { session })
            if (!msgDoc) {
              itemFields[`items.${idx}.messageIds`] = 'Tin nhắn dẫn chiếu không thuộc cuộc trao đổi này.'
              break
            }
          }
        }
      }

      if (evidenceIds.length === 0 && messageIds.length === 0 && !evidenceRefInput) {
        itemFields[`items.${idx}.evidenceIds`] = 'Mỗi mục tố cáo cần ít nhất một tệp, tin nhắn hoặc tham chiếu bằng chứng.'
      }

      const fallbackRefParts = []
      if (evidenceIds.length > 0) fallbackRefParts.push(`${evidenceIds.length} tệp đính kèm`)
      if (messageIds.length > 0) fallbackRefParts.push(`${messageIds.length} tin nhắn dẫn chiếu`)
      const combinedRef = evidenceRefInput || fallbackRefParts.join(', ')

      parsedItems.push({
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
        countsTowardK: ctx.subjectRole === 'tutor' && Boolean(matched.countsTowardK),
        isOther: Boolean(matched.isOther) || matched.code === 'OTHER',
        description,
        evidenceRef: combinedRef,
        evidenceIds,
        messageIds,
        verdict: 'pending',
        mergedFromCaseId: null,
      })
    }

    if (allEvidenceIds.size > MAX_EVIDENCE_PER_CASE) {
      itemFields.items = `Tổng số tệp chứng cứ mỗi vụ tối đa ${MAX_EVIDENCE_PER_CASE} tệp.`
    }

    if (Object.keys(itemFields).length) throw validationError(itemFields)

    const now = new Date()
    const caseId = randomUUID()
    const evidenceIdList = Array.from(allEvidenceIds)

    const doc = {
      _id: caseId,
      incidentId: caseId,
      subjectAccountId: subjectUser.id,
      subjectName: subjectUser.name,
      subjectRole: ctx.subjectRole,
      reporterId: callerId,
      reporterName: authUser.name,
      reporterRole: activeRole,
      source: 'client_report',
      contextType,
      contextId,
      connectionId: ctx.connectionId,
      teachingId: ctx.teachingId,
      postId: ctx.postId,
      occurredAt,
      evidenceIds: evidenceIdList,
      parentCaseId: null,
      isAppeal: false,
      originalDecisionVersion: null,
      policyId: catalog.policyId,
      policyVersion: catalog.policyVersion,
      primaryGroup: parsedItems[0].groupCode,
      primaryReasonCode: parsedItems[0].reasonCode,
      summary: summary || parsedItems[0].label,
      evidenceSummary: evidenceIdList.length > 0 ? `Người dùng đính kèm ${evidenceIdList.length} tệp chứng cứ.` : '',
      items: parsedItems,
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
      createdByAdminId: null,
      updatedByAdminId: null,
      createdAt: now,
      updatedAt: now,
    }

    await collection('moderationCases').insertOne(doc, { session })
    await inviteSubject(doc, session)
    await notifyCaseAdmins(doc._id, session)
    reportChanged(session, doc)
    await collection('reportRequests').insertOne({
      _id: receiptKey,
      caseId,
      contextType,
      contextId,
      createdAt: now,
    }, { session })

    if (evidenceIdList.length > 0) {
      await collection('reportEvidence').updateMany(
        { _id: { $in: evidenceIdList }, uploaderId: callerId, caseId: null, reviewReportId: { $exists: false } },
        { $set: { caseId } },
        { session },
      )
    }

    return {
      report: serializeClientReport(doc),
      idempotent: false,
    }
  })
}

export async function listMyReports(authUser, role) {
  const docs = await collection('moderationCases')
    .find({ primaryGroup: { $exists: true }, reporterId: String(authUser.id), $or: [{ reporterRole: role }, { reporterRole: null, subjectRole: role === 'tutor' ? 'parent' : 'tutor' }] })
    .sort({ createdAt: -1, _id: -1 })
    .limit(50)
    .toArray()

  return {
    items: docs.map(serializeClientReport),
  }
}
