import { randomUUID } from 'node:crypto'
import { validationError } from '../utils/httpError.js'
import { recordAdminAudit } from './adminAudit.js'
import { collection, ensure, notify, requiredText, transaction } from './domain.js'
import { refundApprovedCase } from './tokens.js'
import { normalizeText } from './tutors.js'

export const REFUND_STATUSES = new Set(['pending', 'pending_execution', 'completed', 'rejected'])

function parseVersion(raw) {
  if (!Number.isSafeInteger(raw) || raw < 1) {
    throw validationError({ version: 'Thiếu hoặc sai phiên bản yêu cầu bồi hoàn.' })
  }
  return raw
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

function auditSnapshot(doc) {
  return {
    caseId: doc.caseId,
    teachingId: doc.teachingId,
    connectionId: doc.connectionId,
    tutorId: doc.tutorId,
    parentId: doc.parentId,
    status: doc.status,
    parentConfirmed: Boolean(doc.parentConfirmed),
    tutorConfirmed: Boolean(doc.tutorConfirmed),
    evidenceVerified: Boolean(doc.evidenceVerified),
    ledgerEntryId: doc.ledgerEntryId ?? null,
    attempts: doc.attempts ?? 0,
    version: doc.version,
  }
}

export async function listAdminRefunds(query = {}) {
  const fields = {}
  const filter = {}

  if (query.status !== undefined && query.status !== '' && query.status !== 'all') {
    if (typeof query.status !== 'string' || !REFUND_STATUSES.has(query.status)) {
      fields.status = 'Trạng thái bồi hoàn không hợp lệ.'
    } else {
      filter.status = query.status
    }
  }

  if (Object.keys(fields).length) throw validationError(fields)

  const qNorm = normalizeText(typeof query.q === 'string' ? query.q : '')
  const refundsCol = collection('refundRequests')

  const [rows, totalCount, pendingCount, pendingExecCount, completedCount, rejectedCount] = await Promise.all([
    refundsCol.find(filter).sort({ createdAt: -1, _id: 1 }).toArray(),
    refundsCol.countDocuments({}),
    refundsCol.countDocuments({ status: 'pending' }),
    refundsCol.countDocuments({ status: 'pending_execution' }),
    refundsCol.countDocuments({ status: 'completed' }),
    refundsCol.countDocuments({ status: 'rejected' }),
  ])

  const items = qNorm
    ? rows.filter((doc) => {
        const hay = normalizeText(
          `${doc._id} ${doc.caseId || ''} ${doc.teachingId || ''} ${doc.connectionId || ''} ${doc.tutorId || ''} ${doc.parentId || ''} ${doc.ledgerEntryId || ''} ${doc.note || ''}`,
        )
        return hay.includes(qNorm)
      })
    : rows

  return {
    items,
    total: items.length,
    counts: {
      total: totalCount,
      pending: pendingCount,
      pending_execution: pendingExecCount,
      completed: completedCount,
      rejected: rejectedCount,
    },
  }
}

export async function getAdminRefund(id) {
  const refundId = typeof id === 'string' ? id.trim() : ''
  ensure(refundId, 404, 'Không tìm thấy yêu cầu bồi hoàn.')
  const doc = await collection('refundRequests').findOne({ _id: refundId })
  ensure(doc, 404, 'Không tìm thấy yêu cầu bồi hoàn.')

  const [caseDoc, teachingDoc, ledgerEntry] = await Promise.all([
    doc.caseId ? collection('moderationCases').findOne({ _id: doc.caseId }) : null,
    doc.teachingId ? collection('teachingRecords').findOne({ _id: doc.teachingId }) : null,
    doc.ledgerEntryId ? collection('tokenLedger').findOne({ _id: doc.ledgerEntryId }) : null,
  ])

  return {
    refund: doc,
    case: caseDoc,
    teaching: teachingDoc,
    ledgerEntry,
  }
}

export async function createRefundRequest(body = {}, adminUser) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu yêu cầu bồi hoàn không hợp lệ.' })
  }

  const caseId = requiredText(body.caseId, 'caseId', 128)
  const fields = {}
  const explicitTeachingId = readOptionalText(body.teachingId, 'teachingId', 128, fields)
  const note = readOptionalText(body.note, 'note', 500, fields)
  if (Object.keys(fields).length) throw validationError(fields)

  return transaction(async (session) => {
    const caseDoc = await collection('moderationCases').findOne({ _id: caseId, primaryGroup: { $exists: true } }, { session })
    ensure(caseDoc, 404, 'Không tìm thấy vụ việc liên kết để tạo bồi hoàn.')

    const teachingId = explicitTeachingId || caseDoc.teachingId || ''
    if (!teachingId) {
      throw validationError({ teachingId: 'Cần mã lớp học (teachingId) của giao dịch cần bồi hoàn.' })
    }

    const teaching = await collection('teachingRecords').findOne({ _id: teachingId }, { session })
    ensure(teaching, 404, 'Không tìm thấy hồ sơ lớp học liên kết.')
    ensure(teaching.connectionId, 409, 'Lớp học thiếu mã kết nối gốc.')

    const subject = caseDoc.subjectRole === 'parent' ? teaching.parentId : teaching.tutorId
    const reporter = caseDoc.subjectRole === 'parent' ? teaching.tutorId : teaching.parentId
    ensure(subject === caseDoc.subjectAccountId && (!caseDoc.reporterId || caseDoc.reporterId === reporter)
      && (!caseDoc.teachingId || caseDoc.teachingId === teachingId)
      && (!caseDoc.connectionId || caseDoc.connectionId === teaching.connectionId),
      409, 'Lớp học không khớp với các bên hoặc kết nối trong vụ việc.')
    const existingOpen = await collection('refundRequests').findOne({
      caseId,
      status: { $in: ['pending', 'pending_execution', 'completed'] },
    }, { session })
    ensure(!existingOpen, 409, 'Vụ việc này đã có yêu cầu bồi hoàn đang mở hoặc đã hoàn tất.')

    const now = new Date()
    const doc = {
      _id: randomUUID(),
      caseId,
      teachingId,
      connectionId: teaching.connectionId,
      tutorId: teaching.tutorId,
      parentId: teaching.parentId,
      status: 'pending',
      requiresConsent: true,
      parentConfirmed: false,
      tutorConfirmed: false,
      evidenceVerified: Boolean(caseDoc.evidenceVerified),
      note,
      lastReason: '',
      ledgerEntryId: null,
      attempts: 0,
      lastError: '',
      lastAttemptAt: null,
      approvedBy: null,
      approvedAt: null,
      executedBy: null,
      executedAt: null,
      rejectedBy: null,
      rejectedAt: null,
      version: 1,
      createdByAdminId: adminUser.id,
      updatedByAdminId: adminUser.id,
      createdAt: now,
      updatedAt: now,
    }

    await collection('refundRequests').insertOne(doc, { session })
    for (const role of ['parent', 'tutor']) {
      await notify('refund:' + doc._id + ':' + role, doc[role + 'Id'], 'refundConfirmation', doc._id, session, role)
    }
    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'refund_request',
      targetId: doc._id,
      action: 'create',
      reason: note || `Tạo yêu cầu bồi hoàn cho vụ ${caseId}`,
      before: null,
      after: auditSnapshot(doc),
      referenceId: caseId,
    }, session)

    return doc
  })
}

export async function approveRefundRequest(id, body = {}, adminUser) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu duyệt bồi hoàn không hợp lệ.' })
  }

  const version = parseVersion(body.version)
  const reason = requiredText(body.reason, 'reason', 500)
  const evidenceVerified = body.evidenceVerified === true

  return transaction(async (session) => {
    const refundsCol = collection('refundRequests')
    const prior = await refundsCol.findOne({ _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy yêu cầu bồi hoàn.')
    ensure(
      prior.status === 'pending' || prior.status === 'pending_execution',
      409,
      'Chỉ có thể duyệt yêu cầu bồi hoàn đang chờ xét hoặc chờ thực thi.',
    )
    ensure(prior.version === version, 409, 'Yêu cầu bồi hoàn đã thay đổi. Vui lòng tải lại.')

    const parentConfirmed = Boolean(prior.parentConfirmedAt)
    const tutorConfirmed = Boolean(prior.tutorConfirmedAt)
    ensure(parentConfirmed && tutorConfirmed, 409, 'Cần chính phụ huynh và gia sư xác nhận trước khi duyệt.')
    ensure(evidenceVerified, 409, 'Cần kiểm tra bằng chứng trước khi duyệt.')
    const caseRes = await collection('moderationCases').updateOne(
      { _id: prior.caseId },
      {
        $set: {
          teachingId: prior.teachingId,
          refundApproved: true,
          parentConfirmed,
          tutorConfirmed,
          evidenceVerified,
        },
      },
      { session },
    )
    ensure(caseRes.matchedCount === 1, 404, 'Không tìm thấy vụ việc gốc để cập nhật điều kiện UC5.')

    const now = new Date()
    const nextDoc = {
      ...prior,
      status: 'pending_execution',
      parentConfirmed,
      tutorConfirmed,
      evidenceVerified,
      approvedBy: adminUser.id,
      approvedAt: now,
      lastReason: reason,
      lastError: '',
      version: prior.version + 1,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const result = await refundsCol.updateOne(
      { _id: prior._id, version },
      {
        $set: {
          status: 'pending_execution',
          parentConfirmed,
          tutorConfirmed,
          evidenceVerified,
          approvedBy: adminUser.id,
          approvedAt: now,
          lastReason: reason,
          lastError: '',
          version: nextDoc.version,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Yêu cầu bồi hoàn đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'refund_request',
      targetId: prior._id,
      action: 'approve',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(nextDoc),
      referenceId: prior.caseId,
    }, session)

    return nextDoc
  })
}

export async function executeRefundRequest(id, body = {}, adminUser) {
  const refundsCol = collection('refundRequests')
  const existing = await refundsCol.findOne({ _id: id })
  ensure(existing, 404, 'Không tìm thấy yêu cầu bồi hoàn.')

  if (existing.status === 'completed') {
    const entry = existing.ledgerEntryId
      ? await collection('tokenLedger').findOne({ _id: existing.ledgerEntryId })
      : null
    return { refund: existing, entry, idempotent: true }
  }

  ensure(existing.status === 'pending_execution', 409, 'Chỉ có thể thực thi yêu cầu đang ở trạng thái Chờ thực thi.')
  if (body?.version !== undefined) {
    const expectedVersion = parseVersion(body.version)
    ensure(existing.version === expectedVersion, 409, 'Yêu cầu bồi hoàn đã thay đổi. Vui lòng tải lại.')
  }

  try {
    return await transaction(async (session) => {
      const prior = await refundsCol.findOne({ _id: id }, { session })
      ensure(prior, 404, 'Không tìm thấy yêu cầu bồi hoàn.')
      if (prior.status === 'completed') {
        const entry = prior.ledgerEntryId
          ? await collection('tokenLedger').findOne({ _id: prior.ledgerEntryId }, { session })
          : null
        return { refund: prior, entry, idempotent: true }
      }
      ensure(prior.status === 'pending_execution', 409, 'Yêu cầu không ở trạng thái Chờ thực thi.')

      ensure(prior.parentConfirmedAt && prior.tutorConfirmedAt, 409, 'Cần hai bên xác nhận lại trước khi thực thi.')
      ensure(prior.evidenceVerified && prior.approvedBy, 409, 'Chưa đối chiếu bằng chứng.')
      if (body?.version !== undefined) ensure(prior.version === existing.version)
      const entry = await refundApprovedCase(prior.caseId, session)
      ensure(entry && entry._id, 500, 'Không xác minh được bút toán hoàn Token.')

      const now = new Date()
      const updated = await refundsCol.findOneAndUpdate(
        { _id: prior._id, status: 'pending_execution' },
        {
          $set: {
            status: 'completed',
            ledgerEntryId: entry._id,
            executedAt: now,
            executedBy: adminUser.id,
            lastError: '',
            lastAttemptAt: now,
            updatedByAdminId: adminUser.id,
            updatedAt: now,
          },
          $inc: {
            attempts: 1,
            version: 1,
          },
        },
        { session, returnDocument: 'after' },
      )
      ensure(updated, 409, 'Yêu cầu bồi hoàn đã thay đổi đồng thời.')

      await notify(
        `refund:${prior.caseId}`,
        prior.tutorId,
        'tokenRefunded',
        prior.connectionId,
        session,
        'tutor',
      )

      await notify('refund:parent:' + prior._id, prior.parentId, 'refundCompleted', prior.connectionId, session, 'parent')
      await recordAdminAudit({
        actorId: adminUser.id,
        targetType: 'refund_request',
        targetId: prior._id,
        action: 'execute',
        reason: `Thực thi hoàn 1 Token qua UC5 (bút toán ${entry._id})`,
        before: auditSnapshot(prior),
        after: auditSnapshot(updated),
        referenceId: entry._id,
      }, session)

      return { refund: updated, entry, idempotent: false }
    })
  } catch (error) {
    await refundsCol.updateOne(
      { _id: id, status: 'pending_execution' },
      {
        $set: {
          lastError: error.message || 'Lỗi thực thi hoàn Token qua UC5.',
          lastAttemptAt: new Date(),
          updatedAt: new Date(),
        },
        $inc: { attempts: 1 },
      },
    )
    throw error
  }
}

export async function rejectRefundRequest(id, body = {}, adminUser) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu bác bồi hoàn không hợp lệ.' })
  }

  const version = parseVersion(body.version)
  const reason = requiredText(body.reason, 'reason', 500)

  return transaction(async (session) => {
    const refundsCol = collection('refundRequests')
    const prior = await refundsCol.findOne({ _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy yêu cầu bồi hoàn.')
    ensure(
      prior.status === 'pending' || prior.status === 'pending_execution',
      409,
      'Không thể bác yêu cầu đã hoàn tất hoặc đã bị bác trước đó.',
    )
    ensure(prior.version === version, 409, 'Yêu cầu bồi hoàn đã thay đổi. Vui lòng tải lại.')

    const now = new Date()
    const nextDoc = {
      ...prior,
      status: 'rejected',
      lastReason: reason,
      rejectedBy: adminUser.id,
      rejectedAt: now,
      version: prior.version + 1,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const result = await refundsCol.updateOne(
      { _id: prior._id, version },
      {
        $set: {
          status: 'rejected',
          lastReason: reason,
          rejectedBy: adminUser.id,
          rejectedAt: now,
          version: nextDoc.version,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Yêu cầu bồi hoàn đã thay đổi. Vui lòng tải lại.')

    await collection('moderationCases').updateOne(
      { _id: prior.caseId },
      { $set: { refundApproved: false } },
      { session },
    )

    for (const role of ['parent', 'tutor']) {
      await notify('refund:rejected:' + prior._id + ':' + role, prior[role + 'Id'], 'refundRejected', prior.connectionId, session, role)
    }
    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'refund_request',
      targetId: prior._id,
      action: 'reject',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(nextDoc),
      referenceId: prior.caseId,
    }, session)

    return nextDoc
  })
}
