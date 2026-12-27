import { computeParentStatsFromData, computeTutorPenalties } from './ranking.js'
import { inviteSubject } from './caseActions.js'
import { randomUUID } from 'node:crypto'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { rolesOf } from '../utils/safeUser.js'
import { recordAdminAudit } from './adminAudit.js'
import { collection, ensure, notify, notifyCaseAdmins, reportChanged, requiredText, transaction } from './domain.js'
import { DEFAULT_POLICY_REASONS, SUBJECT_ROLES, getActiveReportPolicy } from './reportPolicies.js'
import { normalizeText } from './tutors.js'
import { applyTutorIncident } from './verification.js'

export const CASE_STATUSES = new Set(['open', 'in_review', 'pending_supplement', 'resolved'])
export const CASE_DECISIONS = new Set(['confirmed', 'dismissed', 'insufficient', 'duplicate', 'reversed'])
export const ITEM_VERDICTS = new Set(['pending', 'confirmed', 'dismissed', 'insufficient', 'duplicate'])
const FINAL_ITEM_VERDICTS = new Set(['confirmed', 'dismissed', 'insufficient', 'duplicate'])
const ONE_DAY_MS = 24 * 60 * 60 * 1000

function parseVersion(raw) {
  if (!Number.isSafeInteger(raw) || raw < 1) {
    throw validationError({ version: 'Thiếu hoặc sai phiên bản xử lý vụ việc.' })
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

function parseObjectIdField(raw, key, { required = true } = {}, fields) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    if (required) fields[key] = 'Trường này là bắt buộc.'
    return ''
  }
  if (typeof raw !== 'string' || !isObjectIdOrHexString(raw.trim())) {
    fields[key] = 'Mã tài khoản không hợp lệ.'
    return ''
  }
  return raw.trim()
}

export async function resolveReasonCatalog(subjectRole, session = undefined, occurredAt = null) {
  ensure(SUBJECT_ROLES.has(subjectRole), 400, 'Vai trò bị phản ánh phải là tutor hoặc parent.')
  const active = occurredAt ? await collection('reportPolicies').findOne({ reasons: { $type: 'array' }, subjectRole,
    status: { $in: ['published', 'retired'] }, effectiveFrom: { $lte: occurredAt },
    $or: [{ retiredAt: null }, { retiredAt: { $gt: occurredAt } }],
  }, { session, sort: { effectiveFrom: -1, version: -1 } }) : await getActiveReportPolicy(subjectRole, session)
  if (active && Array.isArray(active.reasons) && active.reasons.length > 0) {
    return {
      policyId: active._id,
      policyVersion: active.version,
      policySource: 'published',
      reasons: active.reasons.map((item) => ({ ...item })),
    }
  }
  return {
    policyId: null,
    policyVersion: 0,
    policySource: 'default_template',
    reasons: DEFAULT_POLICY_REASONS[subjectRole].map((item) => ({ ...item })),
  }
}

function auditSnapshot(doc) {
  return {
    incidentId: doc.incidentId,
    subjectAccountId: doc.subjectAccountId,
    subjectRole: doc.subjectRole,
    status: doc.status,
    decision: doc.decision ?? null,
    decisionVersion: doc.decisionVersion ?? 0,
    penaltyPoints: doc.penaltyPoints ?? 0,
    durationDays: doc.durationDays ?? 0,
    countsTowardK: Boolean(doc.countsTowardK),
    assigneeId: doc.assigneeId ?? null,
    mergedIntoCaseId: doc.mergedIntoCaseId ?? null,
    version: doc.version,
  }
}

function normalizeProposedVerdicts(rawList, caseItems, catalogReasons, fields) {
  if (!Array.isArray(rawList)) {
    fields.itemVerdicts = 'Cần danh sách kết luận cho từng mục.'
    return new Map()
  }

  const itemById = new Map(caseItems.map((item) => [item.itemId, item]))
  const reasonByCode = new Map(
    catalogReasons.map((reason) => [String(reason.code).toUpperCase(), reason]),
  )
  const map = new Map()

  rawList.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      fields[`itemVerdicts.${idx}`] = 'Dữ liệu kết luận mục không hợp lệ.'
      return
    }
    const itemId = typeof entry.itemId === 'string' ? entry.itemId.trim() : ''
    const existingItem = itemById.get(itemId)
    if (!existingItem) {
      fields[`itemVerdicts.${idx}.itemId`] = 'Không tìm thấy mục cáo buộc trong vụ việc.'
      return
    }

    const verdict = typeof entry.verdict === 'string' ? entry.verdict.trim() : ''
    if (!FINAL_ITEM_VERDICTS.has(verdict)) {
      fields[`itemVerdicts.${idx}.verdict`] = 'Kết luận phải là confirmed, dismissed, insufficient hoặc duplicate.'
      return
    }

    let reclassified = null
    if (entry.reclassifiedCode !== undefined && entry.reclassifiedCode !== null && String(entry.reclassifiedCode).trim() !== '') {
      const code = String(entry.reclassifiedCode).trim().toUpperCase()
      const targetReason = reasonByCode.get(code)
      if (!existingItem.isOther && code !== existingItem.originalReasonCode && code !== existingItem.reasonCode) {
        fields[`itemVerdicts.${idx}.reclassifiedCode`] = 'Chỉ mục Khác (OTHER) mới hỗ trợ gán lại mã hành vi.'
        return
      }
      if (!targetReason || targetReason.active === false || targetReason.isOther) {
        fields[`itemVerdicts.${idx}.reclassifiedCode`] = 'Mã hành vi gán lại không tồn tại hoặc không hợp lệ.'
        return
      }
      reclassified = targetReason
    }

    const code = reclassified?.code || existingItem.reasonCode
    if (entry.stopped === true && (code !== 'T02' || verdict !== 'confirmed')) {
      fields[`itemVerdicts.${idx}.stopped`] = 'Chỉ T02 có căn cứ về dừng dạy trái thỏa thuận mới được tính K.'
      return
    }
    map.set(itemId, { verdict, reclassified, stopped: entry.stopped === true })
  })

  for (const item of caseItems) {
    if (!map.has(item.itemId)) {
      fields.itemVerdicts = 'Cần kết luận đầy đủ tất cả các mục cáo buộc trong vụ việc.'
      break
    }
  }

  return map
}

function buildUpdatedItems(caseItems, proposedMap) {
  return caseItems.map((item) => {
    const patch = proposedMap.get(item.itemId)
    if (!patch) return { ...item }
    if (patch.reclassified) {
      return {
        ...item,
        reasonCode: patch.reclassified.code,
        reclassifiedCode: patch.reclassified.code,
        groupCode: patch.reclassified.groupCode,
        groupLabel: patch.reclassified.groupLabel,
        label: patch.reclassified.label,
        evidenceRules: patch.reclassified.evidenceRules || item.evidenceRules || '',
        penaltyPoints: Number(patch.reclassified.penaltyPoints) || 0,
        durationDays: Number(patch.reclassified.durationDays) || 0,
        countsTowardK: patch.stopped && Boolean(patch.reclassified.countsTowardK),
        verdict: patch.verdict,
      }
    }
    return {
      ...item,
      verdict: patch.verdict,
      stopped: patch.stopped,
      countsTowardK: item.reasonCode === 'T02' && patch.stopped,
    }
  })
}

export async function computeCaseImpactPreview(caseDoc, proposedMap = null, session = undefined) {
  const now = new Date()
  const incidentKey = caseDoc.incidentId || caseDoc._id
  const useExistingReversed = (!proposedMap || proposedMap.size === 0) && caseDoc.decision === 'reversed'

  const effectiveItems = proposedMap && proposedMap.size > 0
    ? buildUpdatedItems(caseDoc.items || [], proposedMap)
    : (caseDoc.items || [])

  const confirmedItems = useExistingReversed
    ? []
    : effectiveItems.filter((item) => item.verdict === 'confirmed')

  const willConfirm = confirmedItems.length > 0
  const effectivePenalty = willConfirm
    ? confirmedItems.reduce((max, item) => Math.max(max, Number(item.penaltyPoints) || 0), 0)
    : 0
  const effectiveDurationDays = willConfirm
    ? confirmedItems.reduce((max, item) => Math.max(max, Number(item.durationDays) || 0), 0)
    : 0
  const countsTowardK = caseDoc.subjectRole === 'tutor' && confirmedItems.some((item) => Boolean(item.countsTowardK))

  const casesCol = collection('moderationCases')
  const findOpts = session ? { session } : {}

  const otherCases = await casesCol.find({
    subjectAccountId: caseDoc.subjectAccountId,
    subjectRole: caseDoc.subjectRole,
    _id: { $ne: caseDoc._id },
    $or: [{ decision: 'confirmed' }, { upheld: true }],
  }, findOpts).toArray()

  const effectiveAt = caseDoc.effectiveAt || now
  const nextCase = { ...caseDoc, decision: willConfirm ? 'confirmed' : 'dismissed',
    penaltyPoints: effectivePenalty, durationDays: effectiveDurationDays, countsTowardK,
    effectiveAt, expiresAt: new Date(+effectiveAt + effectiveDurationDays * ONE_DAY_MS) }

  if (caseDoc.subjectRole === 'tutor') {
    const before = computeTutorPenalties([...otherCases, caseDoc], now)
    const after = computeTutorPenalties([...otherCases, nextCase], now)
    const beforeK = before.K, afterK = after.K, beforeD = before.D, afterD = after.D

    const user = await User.findById(caseDoc.subjectAccountId).session(session ?? null).lean()
    const currentIncidents = new Set(Array.isArray(user?.tutorIncidents) ? user.tutorIncidents : [])
    const beforeIncidentCount = currentIncidents.size
    const afterIncidents = new Set(currentIncidents)
    if (willConfirm && effectivePenalty > 0) afterIncidents.add(incidentKey)
    else if (!otherCases.some(c => c.incidentId === incidentKey && c.decision === 'confirmed')) afterIncidents.delete(incidentKey)
    const afterIncidentCount = afterIncidents.size

    return {
      subjectRole: 'tutor',
      willConfirm,
      effectivePenalty,
      effectiveDurationDays,
      countsTowardK,
      beforeD,
      afterD,
      beforeK,
      afterK,
      beforeIncidentCount,
      afterIncidentCount,
      willLockTutor: afterIncidentCount >= 4,
    }
  }

  const { C: beforeC } = computeParentStatsFromData({ parentId: caseDoc.subjectAccountId, moderationCases: [...otherCases, caseDoc], asOf: now })
  const { C: afterC } = computeParentStatsFromData({ parentId: caseDoc.subjectAccountId, moderationCases: [...otherCases, nextCase], asOf: now })

  return {
    subjectRole: 'parent',
    willConfirm,
    effectivePenalty,
    effectiveDurationDays,
    countsTowardK: false,
    beforeC,
    afterC,
    requiresPostModeration: afterC < 80,
  }
}

// Preview and issuance resolve the same published policy and use the same calculation.
async function planCaseDecision(doc, verdicts, session) {
  const at = doc.occurredAt || doc.createdAt
  const policy = await collection('reportPolicies').findOne({ reasons: { $type: 'array' },
    subjectRole: doc.subjectRole, status: { $in: ['published', 'retired'] },
    effectiveFrom: { $lte: at }, $or: [{ retiredAt: null }, { retiredAt: { $gt: at } }],
    ...(doc.policyId ? { _id: doc.policyId } : {}),
  }, { session, sort: { effectiveFrom: -1, version: -1 } })
  const catalog = policy?.reasons || DEFAULT_POLICY_REASONS[doc.subjectRole]
  const fields = {}
  const proposed = normalizeProposedVerdicts(verdicts, doc.items || [], catalog, fields)
  if (Object.keys(fields).length) throw validationError(fields)
  const updatedItems = buildUpdatedItems(doc.items || [], proposed).map(item => {
    const reason = policy?.reasons.find(r => r.code === item.reasonCode && r.active !== false)
    return { ...item, penaltyPoints: reason?.penaltyPoints || 0, durationDays: reason?.durationDays || 0,
      countsTowardK: item.countsTowardK && Boolean(reason?.countsTowardK) }
  })
  const impact = await computeCaseImpactPreview({ ...doc, items: updatedItems }, null, session)
  return { updatedItems, impact: { ...impact, canIssue: Boolean(policy),
    blockingReason: policy ? '' : 'Chưa có chính sách đã công bố phù hợp với thời điểm xảy ra. Chưa thể ban hành quyết định.' } }
}

export async function listAdminCases(query = {}) {
  const fields = {}
  const filter = { primaryGroup: { $exists: true } }

  if (query.subjectRole !== undefined && query.subjectRole !== '' && query.subjectRole !== 'all') {
    if (typeof query.subjectRole !== 'string' || !SUBJECT_ROLES.has(query.subjectRole)) {
      fields.subjectRole = 'Vai trò lọc phải là tutor hoặc parent.'
    } else {
      filter.subjectRole = query.subjectRole
    }
  }

  if (query.status !== undefined && query.status !== '' && query.status !== 'all') {
    if (typeof query.status !== 'string' || !CASE_STATUSES.has(query.status)) {
      fields.status = 'Trạng thái vụ việc không hợp lệ.'
    } else {
      filter.status = query.status
    }
  }

  if (query.decision !== undefined && query.decision !== '' && query.decision !== 'all') {
    if (typeof query.decision !== 'string' || !CASE_DECISIONS.has(query.decision)) {
      fields.decision = 'Kết luận vụ việc không hợp lệ.'
    } else {
      filter.decision = query.decision
    }
  }

  if (query.primaryGroup !== undefined && query.primaryGroup !== '' && query.primaryGroup !== 'all') {
    if (typeof query.primaryGroup !== 'string') {
      fields.primaryGroup = 'Nhóm hành vi không hợp lệ.'
    } else {
      filter.primaryGroup = query.primaryGroup.trim().toLowerCase()
    }
  }

  if (query.reasonCode !== undefined && query.reasonCode !== '') {
    if (typeof query.reasonCode !== 'string') {
      fields.reasonCode = 'Mã lý do không hợp lệ.'
    } else {
      filter.primaryReasonCode = query.reasonCode.trim().toUpperCase()
    }
  }

  if (query.assigneeId !== undefined && query.assigneeId !== '') {
    if (typeof query.assigneeId !== 'string') {
      fields.assigneeId = 'Mã người phụ trách không hợp lệ.'
    } else {
      filter.assigneeId = query.assigneeId.trim()
    }
  }

  if (query.accountId !== undefined && query.accountId !== '') {
    if (typeof query.accountId !== 'string') {
      fields.accountId = 'Mã tài khoản không hợp lệ.'
    } else {
      const targetId = query.accountId.trim()
      filter.$or = [{ subjectAccountId: targetId }, { reporterId: targetId }]
    }
  }

  if (Object.keys(fields).length) throw validationError(fields)

  const qNorm = normalizeText(typeof query.q === 'string' ? query.q : '')
  const casesCol = collection('moderationCases')

  const countScope = { primaryGroup: { $exists: true } }
  if (filter.subjectRole) countScope.subjectRole = filter.subjectRole
  const [rows, totalCount, openCount, reviewCount, supplementCount, resolvedCount, confirmedCount, tutorCatalog, parentCatalog] = await Promise.all([
    casesCol.find(filter).sort({ createdAt: -1, _id: 1 }).toArray(),
    casesCol.countDocuments(countScope),
    casesCol.countDocuments({ ...countScope, status: 'open' }),
    casesCol.countDocuments({ ...countScope, status: 'in_review' }),
    casesCol.countDocuments({ ...countScope, status: 'pending_supplement' }),
    casesCol.countDocuments({ ...countScope, status: 'resolved' }),
    casesCol.countDocuments({ ...countScope, decision: 'confirmed' }),
    resolveReasonCatalog('tutor'),
    resolveReasonCatalog('parent'),
  ])

  const items = qNorm
    ? rows.filter((doc) => {
        const codes = (doc.items || []).map((i) => `${i.reasonCode} ${i.label}`).join(' ')
        const hay = normalizeText(
          `VV-${String(doc._id).replace(/[^a-z0-9]/gi, '').slice(-8)} ${doc._id} ${doc.incidentId || ''} ${doc.subjectName || ''} ${doc.reporterName || ''} ${doc.summary || ''} ${doc.connectionId || ''} ${codes}`,
        )
        return hay.includes(qNorm)
      })
    : rows

  return {
    items,
    total: items.length,
    counts: {
      total: totalCount,
      open: openCount,
      in_review: reviewCount,
      pending_supplement: supplementCount,
      resolved: resolvedCount,
      confirmed: confirmedCount,
    },
    reasonCatalog: {
      tutor: tutorCatalog,
      parent: parentCatalog,
    },
  }
}

export async function getAdminCase(id) {
  const caseId = typeof id === 'string' ? id.trim() : ''
  ensure(caseId, 404, 'Không tìm thấy vụ việc.')
  const doc = await collection('moderationCases').findOne({ primaryGroup: { $exists: true }, _id: caseId })
  ensure(doc, 404, 'Không tìm thấy vụ việc.')

  const [decisions, appeals, impactPreview, catalog, evidenceRows] = await Promise.all([
    collection('caseDecisions').find({ caseId }).sort({ decisionVersion: -1 }).toArray(),
    collection('moderationCases').find({ parentCaseId: caseId }).sort({ createdAt: -1 }).toArray(),
    doc.status === 'resolved' ? computeCaseImpactPreview(doc, null) : planCaseDecision(doc,
      (doc.items || []).map(item => ({ itemId: item.itemId, verdict: item.verdict === 'pending' ? 'confirmed' : item.verdict })))
      .then(plan => plan.impact),
    resolveReasonCatalog(doc.subjectRole),
    collection('reportEvidence').find({ caseId }, { projection: { bytes: 0 } }).sort({ createdAt: 1 }).toArray(),
  ])
  const messageIds = [...new Set((doc.items || []).flatMap(item => item.messageIds || []))]
  const messages = messageIds.length ? await collection('messages').find({ _id: { $in: messageIds },
    connectionId: doc.connectionId }, { projection: { text: 1, sentAt: 1, senderId: 1 } }).toArray() : []

  return {
    case: doc,
    decisions,
    appeals,
    impactPreview,
    reasonCatalog: catalog,
    evidenceFiles: evidenceRows.map((file) => ({
      id: String(file._id),
      mime: file.mime,
      size: file.size,
      filename: file.filename || '',
      caption: file.caption || '',
      createdAt: file.createdAt ?? null,
    })),
    messageEvidence: messages,
  }
}

export async function previewCaseImpact(id, body = {}, adminUser) {
  const doc = await collection('moderationCases').findOne({ primaryGroup: { $exists: true }, _id: typeof id === 'string' ? id.trim() : '' })
  ensure(doc, 404, 'Không tìm thấy vụ việc.')

  ensure(doc.assigneeId === adminUser?.id, 403, 'Bạn cần nhận xử lý vụ việc trước khi kết luận.')
  if (body.version !== undefined) ensure(doc.version === body.version, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')
  const plan = await planCaseDecision(doc, body?.itemVerdicts)
  return { impactPreview: plan.impact }
}

export async function createAdminCase(body = {}, adminUser) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu vụ việc không hợp lệ.' })
  }

  const fields = {}
  const subjectRole = typeof body.subjectRole === 'string' ? body.subjectRole.trim() : ''
  if (!SUBJECT_ROLES.has(subjectRole)) {
    fields.subjectRole = 'Vai trò bị phản ánh phải là tutor hoặc parent.'
  }

  const subjectAccountId = parseObjectIdField(body.subjectAccountId, 'subjectAccountId', { required: true }, fields)
  const reporterId = parseObjectIdField(body.reporterId, 'reporterId', { required: false }, fields)
  if (subjectAccountId && reporterId && subjectAccountId === reporterId) {
    fields.reporterId = 'Người gửi và người bị phản ánh không thể là cùng một tài khoản.'
  }

  const summary = readOptionalText(body.summary, 'summary', 500, fields)
  const evidenceSummary = readOptionalText(body.evidenceSummary, 'evidenceSummary', 1000, fields)
  const connectionId = readOptionalText(body.connectionId, 'connectionId', 128, fields)
  const teachingId = readOptionalText(body.teachingId, 'teachingId', 128, fields)
  const parentCaseId = readOptionalText(body.parentCaseId, 'parentCaseId', 128, fields)
  const reason = readOptionalText(body.reason, 'reason', 500, fields) || 'Tiếp nhận vụ việc mới'

  if (!Array.isArray(body.items) || body.items.length === 0) {
    fields.items = 'Cần ít nhất 1 mục cáo buộc.'
  } else if (body.items.length > 15) {
    fields.items = 'Tối đa 15 mục cáo buộc trong một vụ việc.'
  }

  if (Object.keys(fields).length) throw validationError(fields)

  return transaction(async (session) => {
    const subjectUser = await User.findById(subjectAccountId).session(session)
    ensure(subjectUser && subjectUser.role !== 'admin', 404, 'Không tìm thấy tài khoản người bị phản ánh.')
    ensure(rolesOf(subjectUser).includes(subjectRole), 400, 'Tài khoản này không có vai trò bị phản ánh đã chọn.')

    let reporterUser = null
    if (reporterId) {
      reporterUser = await User.findById(reporterId).session(session)
      ensure(reporterUser && reporterUser.role !== 'admin', 404, 'Không tìm thấy tài khoản người gửi.')
    }

    let parentCase = null
    if (parentCaseId) {
      parentCase = await collection('moderationCases').findOne({ primaryGroup: { $exists: true }, _id: parentCaseId }, { session })
      ensure(parentCase, 404, 'Không tìm thấy vụ việc gốc để khiếu nại.')
      ensure(parentCase.decision !== null, 409, 'Vụ việc gốc chưa có quyết định nên chưa thể mở khiếu nại.')
    }

    const catalog = await resolveReasonCatalog(subjectRole, session)
    const reasonByCode = new Map(catalog.reasons.map((item) => [String(item.code).toUpperCase(), item]))

    const itemFields = {}
    const items = body.items.map((raw, idx) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        itemFields[`items.${idx}`] = 'Dữ liệu mục cáo buộc không hợp lệ.'
        return null
      }
      const code = typeof raw.reasonCode === 'string' ? raw.reasonCode.trim().toUpperCase() : ''
      const matched = reasonByCode.get(code)
      if (!matched || matched.active === false) {
        itemFields[`items.${idx}.reasonCode`] = `Mã lý do ${code || '?'} không tồn tại trong cấu hình hiện hành.`
        return null
      }
      const description = readOptionalText(raw.description, `items.${idx}.description`, 1000, itemFields)
      if (!description) {
        itemFields[`items.${idx}.description`] = 'Cần mô tả chi tiết cho mục cáo buộc.'
      }
      const evidenceRef = readOptionalText(raw.evidenceRef, `items.${idx}.evidenceRef`, 300, itemFields)

      return {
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
        description,
        evidenceRef,
        verdict: 'pending',
        mergedFromCaseId: null,
      }
    })
    if (Object.keys(itemFields).length) throw validationError(itemFields)

    const now = new Date()
    const caseId = randomUUID()
    const doc = {
      _id: caseId,
      incidentId: caseId,
      subjectAccountId: subjectUser.id,
      subjectName: subjectUser.name,
      subjectRole,
      reporterId: reporterUser ? reporterUser.id : null,
      reporterName: reporterUser ? reporterUser.name : '',
      reporterRole: subjectRole === 'tutor' ? 'parent' : 'tutor',
      connectionId: connectionId || null,
      teachingId: teachingId || null,
      parentCaseId: parentCase ? parentCase._id : null,
      isAppeal: Boolean(parentCase),
      originalDecisionVersion: parentCase ? (parentCase.decisionVersion ?? 0) : null,
      policyId: catalog.policyId,
      policyVersion: catalog.policyVersion,
      primaryGroup: items[0].groupCode,
      primaryReasonCode: items[0].reasonCode,
      summary: summary || items[0].label,
      evidenceSummary,
      items,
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

    await collection('moderationCases').insertOne(doc, { session })
    await inviteSubject(doc, session)
    await notifyCaseAdmins(doc._id, session)
    reportChanged(session, doc)
    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'moderation_case',
      targetId: doc._id,
      action: doc.isAppeal ? 'create_appeal' : 'create',
      reason,
      before: null,
      after: auditSnapshot(doc),
      referenceId: doc.parentCaseId ?? doc.connectionId ?? null,
    }, session)

    return doc
  })
}

export async function assignAdminCase(id, body = {}, adminUser) {
  const version = parseVersion(body?.version)
  const fields = {}
  const requestedAssignee = parseObjectIdField(body?.assigneeId, 'assigneeId', { required: false }, fields)
  const reason = readOptionalText(body?.reason, 'reason', 500, fields) || 'Nhận phụ trách xử lý vụ việc'
  if (Object.keys(fields).length) throw validationError(fields)

  return transaction(async (session) => {
    const casesCol = collection('moderationCases')
    const prior = await casesCol.findOne({ primaryGroup: { $exists: true }, _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy vụ việc.')
    ensure(prior.status !== 'resolved', 409, 'Vụ việc đã kết thúc, không thể đổi người phụ trách.')
    ensure(prior.version === version, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')

    let nextAssigneeId = adminUser.id
    if (requestedAssignee && requestedAssignee !== adminUser.id) {
      const targetAdmin = await User.findById(requestedAssignee).session(session)
      ensure(targetAdmin && targetAdmin.role === 'admin' && targetAdmin.accountStatus === 'active', 404, 'Không tìm thấy quản trị viên được phân công.')
      nextAssigneeId = targetAdmin.id
    }

    const nextStatus = prior.status === 'open' ? 'in_review' : prior.status
    const now = new Date()
    const nextDoc = {
      ...prior,
      assigneeId: nextAssigneeId,
      status: nextStatus,
      state: nextStatus,
      version: prior.version + 1,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const result = await casesCol.updateOne(
      { _id: prior._id, version },
      {
        $set: {
          assigneeId: nextAssigneeId,
          status: nextStatus,
          state: nextStatus,
          version: nextDoc.version,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'moderation_case',
      targetId: prior._id,
      action: 'assign',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(nextDoc),
    }, session)

    reportChanged(session, nextDoc)
    return nextDoc
  })
}

export async function requestCaseSupplement(id, body = {}, adminUser) {
  const version = parseVersion(body?.version)
  const reason = requiredText(body?.reason, 'reason', 500)

  return transaction(async (session) => {
    const casesCol = collection('moderationCases')
    const prior = await casesCol.findOne({ primaryGroup: { $exists: true }, _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy vụ việc.')
    ensure(prior.status !== 'resolved', 409, 'Vụ việc đã hoàn tất, không thể yêu cầu bổ sung.')
    ensure(prior.version === version, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')

    const now = new Date()
    const nextDoc = {
      ...prior,
      status: 'pending_supplement',
      state: 'pending_supplement',
      supplementNote: reason,
      assigneeId: prior.assigneeId || adminUser.id,
      version: prior.version + 1,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const result = await casesCol.updateOne(
      { _id: prior._id, version },
      {
        $set: {
          status: 'pending_supplement',
          state: 'pending_supplement',
          supplementNote: reason,
          assigneeId: nextDoc.assigneeId,
          version: nextDoc.version,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'moderation_case',
      targetId: prior._id,
      action: 'request_supplement',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(nextDoc),
    }, session)

    reportChanged(session, nextDoc)
    return nextDoc
  })
}

export async function decideAdminCase(id, body = {}, adminUser) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu quyết định vụ việc không hợp lệ.' })
  }

  const version = parseVersion(body.version)
  const reason = requiredText(body.reason, 'reason', 500)
  const publicConclusion = requiredText(body.publicConclusion, 'publicConclusion', 1000)
  const fields = {}
  const internalNote = readOptionalText(body.internalNote, 'internalNote', 1000, fields)
  if (Object.keys(fields).length) throw validationError(fields)

  return transaction(async (session) => {
    const casesCol = collection('moderationCases')
    const prior = await casesCol.findOne({ primaryGroup: { $exists: true }, _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy vụ việc.')
    ensure(prior.status !== 'resolved', 409, 'Vụ việc đã có kết luận. Dùng thao tác đảo quyết định nếu cần chỉnh sửa.')
    ensure(prior.version === version, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')

    ensure(prior.assigneeId === adminUser.id && ['in_review', 'pending_supplement'].includes(prior.status), 403,
      'Bạn cần nhận xử lý vụ việc trước khi kết luận.')
    const { updatedItems, impact } = await planCaseDecision(prior, body.itemVerdicts, session)
    ensure(impact.canIssue, 409, impact.blockingReason)

    let caseDecision = 'dismissed'
    if (updatedItems.some((item) => item.verdict === 'confirmed')) {
      caseDecision = 'confirmed'
    } else if (updatedItems.some((item) => item.verdict === 'duplicate')) {
      caseDecision = 'duplicate'
    } else if (updatedItems.some((item) => item.verdict === 'insufficient')) {
      caseDecision = 'insufficient'
    }

    const now = new Date()
    const nextDecisionVersion = (prior.decisionVersion ?? 0) + 1
    const effectiveAt = now
    const expiresAt = caseDecision === 'confirmed' && impact.effectiveDurationDays > 0
      ? new Date(now.getTime() + impact.effectiveDurationDays * ONE_DAY_MS)
      : null

    if (prior.subjectRole === 'tutor') {
      await applyTutorIncident(
        prior.subjectAccountId,
        prior.incidentId || prior._id,
        nextDecisionVersion,
        caseDecision === 'confirmed' && impact.effectivePenalty > 0,
        session,
      )
    }

    const primaryGroup = updatedItems[0]?.groupCode || prior.primaryGroup
    const primaryReasonCode = updatedItems[0]?.reasonCode || prior.primaryReasonCode
    const nextDoc = {
      ...prior,
      primaryGroup,
      primaryReasonCode,
      items: updatedItems,
      status: 'resolved',
      state: 'resolved',
      decision: caseDecision,
      decisionVersion: nextDecisionVersion,
      penaltyPoints: impact.effectivePenalty,
      durationDays: impact.effectiveDurationDays,
      countsTowardK: impact.countsTowardK,
      effectiveAt,
      expiresAt,
      decidedAt: now,
      decidedBy: adminUser.id,
      internalNote,
      publicConclusion,
      assigneeId: prior.assigneeId || adminUser.id,
      version: prior.version + 1,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const result = await casesCol.updateOne(
      { _id: prior._id, version },
      {
        $set: {
          primaryGroup,
          primaryReasonCode,
          items: updatedItems,
          status: 'resolved',
          state: 'resolved',
          decision: caseDecision,
          decisionVersion: nextDecisionVersion,
          penaltyPoints: impact.effectivePenalty,
          durationDays: impact.effectiveDurationDays,
          countsTowardK: impact.countsTowardK,
          effectiveAt,
          expiresAt,
          decidedAt: now,
          decidedBy: adminUser.id,
          internalNote,
          publicConclusion,
          assigneeId: nextDoc.assigneeId,
          version: nextDoc.version,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')

    await collection('caseDecisions').insertOne({
      _id: `${prior._id}:v${nextDecisionVersion}`,
      caseId: prior._id,
      incidentId: prior.incidentId || prior._id,
      decisionVersion: nextDecisionVersion,
      type: 'decision',
      decision: caseDecision,
      penaltyPoints: impact.effectivePenalty,
      durationDays: impact.effectiveDurationDays,
      countsTowardK: impact.countsTowardK,
      effectiveAt,
      expiresAt,
      itemVerdicts: updatedItems.map((item) => ({
        itemId: item.itemId,
        reasonCode: item.reasonCode,
        reclassifiedCode: item.reclassifiedCode ?? null,
        verdict: item.verdict,
      })),
      reason,
      publicConclusion,
      internalNote,
      actorId: adminUser.id,
      createdAt: now,
    }, { session })

    await notify(
      `case:${prior._id}:v${nextDecisionVersion}:subject`,
      prior.subjectAccountId,
      'caseDecided',
      prior._id,
      session,
      prior.subjectRole,
    )
    if (prior.reporterId) {
      await notify(
        `case:${prior._id}:v${nextDecisionVersion}:reporter`,
        prior.reporterId,
        'caseDecided',
        prior._id,
        session,
        prior.reporterRole,
      )
    }

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'moderation_case',
      targetId: prior._id,
      action: 'decide',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(nextDoc),
    }, session)

    reportChanged(session, nextDoc)
    return { case: nextDoc, impact }
  })
}

export async function reverseAdminCase(id, body = {}, adminUser) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu đảo quyết định không hợp lệ.' })
  }

  const version = parseVersion(body.version)
  const reason = requiredText(body.reason, 'reason', 500)
  const fields = {}
  const publicConclusion = readOptionalText(body.publicConclusion, 'publicConclusion', 1000, fields) || 'Quyết định trước đã được đảo lại.'
  const internalNote = readOptionalText(body.internalNote, 'internalNote', 1000, fields)
  if (Object.keys(fields).length) throw validationError(fields)

  return transaction(async (session) => {
    const casesCol = collection('moderationCases')
    const prior = await casesCol.findOne({ primaryGroup: { $exists: true }, _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy vụ việc.')
    ensure(prior.status === 'resolved', 409, 'Chỉ có thể đảo quyết định đối với vụ việc đã kết luận.')
    ensure(prior.decision !== 'reversed', 409, 'Quyết định vụ việc này đã được đảo trước đó.')
    ensure(prior.version === version, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')

    const now = new Date()
    const nextDecisionVersion = (prior.decisionVersion ?? 0) + 1

    if (prior.subjectRole === 'tutor') {
      await applyTutorIncident(
        prior.subjectAccountId,
        prior.incidentId || prior._id,
        nextDecisionVersion,
        false,
        session,
      )
    }

    const nextDoc = {
      ...prior,
      status: 'resolved',
      state: 'resolved',
      decision: 'reversed',
      decisionVersion: nextDecisionVersion,
      penaltyPoints: 0,
      durationDays: 0,
      countsTowardK: false,
      expiresAt: null,
      decidedAt: now,
      decidedBy: adminUser.id,
      publicConclusion,
      ...(internalNote ? { internalNote } : {}),
      version: prior.version + 1,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const result = await casesCol.updateOne(
      { _id: prior._id, version },
      {
        $set: {
          status: 'resolved',
          state: 'resolved',
          decision: 'reversed',
          decisionVersion: nextDecisionVersion,
          penaltyPoints: 0,
          durationDays: 0,
          countsTowardK: false,
          expiresAt: null,
          decidedAt: now,
          decidedBy: adminUser.id,
          publicConclusion,
          ...(internalNote ? { internalNote } : {}),
          version: nextDoc.version,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')

    await collection('caseDecisions').insertOne({
      _id: `${prior._id}:v${nextDecisionVersion}`,
      caseId: prior._id,
      incidentId: prior.incidentId || prior._id,
      decisionVersion: nextDecisionVersion,
      type: 'reversal',
      decision: 'reversed',
      penaltyPoints: 0,
      durationDays: 0,
      countsTowardK: false,
      effectiveAt: now,
      expiresAt: null,
      itemVerdicts: (prior.items || []).map((item) => ({
        itemId: item.itemId,
        reasonCode: item.reasonCode,
        reclassifiedCode: item.reclassifiedCode ?? null,
        verdict: item.verdict,
      })),
      reason,
      publicConclusion,
      internalNote: internalNote || prior.internalNote || '',
      actorId: adminUser.id,
      createdAt: now,
    }, { session })

    await notify(
      `case:${prior._id}:v${nextDecisionVersion}:subject`,
      prior.subjectAccountId,
      'caseReversed',
      prior._id,
      session,
      prior.subjectRole,
    )
    if (prior.reporterId) {
      await notify(
        `case:${prior._id}:v${nextDecisionVersion}:reporter`,
        prior.reporterId,
        'caseReversed',
        prior._id,
        session,
        prior.reporterRole,
      )
    }

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'moderation_case',
      targetId: prior._id,
      action: 'reverse',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(nextDoc),
    }, session)

    reportChanged(session, nextDoc)
    return nextDoc
  })
}

export async function mergeDuplicateCase(id, body = {}, adminUser) {
  const version = parseVersion(body?.version)
  const targetCaseId = requiredText(body?.targetCaseId, 'targetCaseId', 128)
  const reason = requiredText(body?.reason, 'reason', 500)
  ensure(targetCaseId !== id, 400, 'Không thể gộp vụ việc vào chính nó.')

  return transaction(async (session) => {
    const casesCol = collection('moderationCases')
    const source = await casesCol.findOne({ primaryGroup: { $exists: true }, _id: id }, { session })
    const target = await casesCol.findOne({ primaryGroup: { $exists: true }, _id: targetCaseId }, { session })
    ensure(source, 404, 'Không tìm thấy vụ việc nguồn.')
    ensure(target, 404, 'Không tìm thấy vụ việc đích để gộp.')
    ensure(source.status !== 'resolved', 409, 'Vụ việc nguồn đã kết thúc.')
    ensure(source.version === version, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')
    ensure(!target.mergedIntoCaseId, 409, 'Vụ việc đích bản thân đã được gộp vào vụ việc khác.')
    ensure(
      source.subjectAccountId === target.subjectAccountId && source.subjectRole === target.subjectRole,
      409,
      'Chỉ có thể gộp các vụ việc có cùng tài khoản và cùng vai trò bị phản ánh.',
    )

    const now = new Date()
    const appendedItems = (source.items || []).map((item) => ({
      ...item,
      itemId: randomUUID(),
      mergedFromCaseId: source._id,
      verdict: 'pending',
    }))

    const sourceNext = {
      ...source,
      status: 'resolved',
      state: 'resolved',
      decision: 'duplicate',
      decisionVersion: (source.decisionVersion ?? 0) + 1,
      mergedIntoCaseId: target._id,
      publicConclusion: 'Vụ việc đã được gộp do trùng nội dung.',
      decidedAt: now,
      decidedBy: adminUser.id,
      version: source.version + 1,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const srcRes = await casesCol.updateOne(
      { _id: source._id, version },
      {
        $set: {
          status: 'resolved',
          state: 'resolved',
          decision: 'duplicate',
          decisionVersion: sourceNext.decisionVersion,
          mergedIntoCaseId: target._id,
          publicConclusion: sourceNext.publicConclusion,
          decidedAt: now,
          decidedBy: adminUser.id,
          version: sourceNext.version,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(srcRes.modifiedCount === 1, 409, 'Vụ việc đã thay đổi. Vui lòng tải lại.')

    await casesCol.updateOne(
      { _id: target._id },
      {
        $push: {
          items: { $each: appendedItems },
          mergedCaseIds: source._id,
        },
        $inc: { version: 1 },
        $set: { updatedByAdminId: adminUser.id, updatedAt: now },
      },
      { session },
    )

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'moderation_case',
      targetId: source._id,
      action: 'merge',
      reason,
      before: auditSnapshot(source),
      after: auditSnapshot(sourceNext),
      referenceId: target._id,
    }, session)

    const updatedTarget = await casesCol.findOne({ primaryGroup: { $exists: true }, _id: target._id }, { session })
    reportChanged(session, sourceNext)
    reportChanged(session, updatedTarget)
    return { source: sourceNext, target: updatedTarget }
  })
}
