import { REPORT_REASONS } from './reportCatalog.js'
import { randomUUID } from 'node:crypto'
import { validationError } from '../utils/httpError.js'
import { recordAdminAudit } from './adminAudit.js'
import { collection, ensure, requiredText, transaction } from './domain.js'
import { normalizeText } from './tutors.js'

export const SUBJECT_ROLES = new Set(['tutor', 'parent'])
export const POLICY_STATUSES = new Set(['draft', 'published', 'retired'])
export const STANDARD_PENALTIES = new Set([5, 10, 20])

const REASON_CODE_PATTERN = /^[A-Z0-9_-]{2,24}$/
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const MAX_REASONS_PER_POLICY = 30

export const DEFAULT_POLICY_REASONS = Object.freeze(Object.fromEntries(['tutor', 'parent'].map(role => [role, [
  ...REPORT_REASONS.filter(r => r.code.startsWith(role === 'tutor' ? 'T' : 'P')).map(r => ({ ...r })),
  { code: 'OTHER', groupCode: 'other', groupLabel: 'Khác', label: 'Khác', penaltyPoints: 0, durationDays: 0,
    evidenceRules: 'Mô tả chi tiết và ít nhất một bằng chứng phù hợp', countsTowardK: false, isOther: true, active: true },
]])))

function cloneReasonList(reasons) {
  return reasons.map((item) => ({ ...item }))
}

function readShortText(raw, fieldKey, { required = true, min = 1, max = 200 }, fields) {
  if (raw === undefined || raw === null) {
    if (required) fields[fieldKey] = 'Trường này là bắt buộc.'
    return ''
  }
  if (typeof raw !== 'string') {
    fields[fieldKey] = 'Giá trị phải là chuỗi.'
    return ''
  }
  const value = raw.trim()
  if (!value) {
    if (required) fields[fieldKey] = 'Trường này không được để trống.'
    return ''
  }
  if (value.length < min || value.length > max) {
    fields[fieldKey] = `Độ dài phải từ ${min} đến ${max} ký tự.`
    return ''
  }
  return value
}

export function parseEffectiveFrom(raw, fields) {
  if (raw === undefined || raw === null || raw === '') return null
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      fields.effectiveFrom = 'Ngày hiệu lực không hợp lệ.'
      return null
    }
    return raw
  }
  if (typeof raw !== 'string') {
    fields.effectiveFrom = 'Ngày hiệu lực phải là chuỗi YYYY-MM-DD hoặc ISO.'
    return null
  }
  const trimmed = raw.trim()
  if (!trimmed) return null

  const match = trimmed.match(DATE_PATTERN)
  if (match) {
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const probe = new Date(Date.UTC(year, month - 1, day))
    if (
      probe.getUTCFullYear() !== year
      || probe.getUTCMonth() !== month - 1
      || probe.getUTCDate() !== day
    ) {
      fields.effectiveFrom = 'Ngày hiệu lực không hợp lệ.'
      return null
    }
    return new Date(Date.UTC(year, month - 1, day, -7, 0, 0, 0))
  }

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    fields.effectiveFrom = 'Ngày hiệu lực không hợp lệ.'
    return null
  }
  return parsed
}

export function validateReasons(rawReasons, subjectRole, fields = {}) {
  if (!Array.isArray(rawReasons) || rawReasons.length === 0) {
    fields.reasons = 'Cần ít nhất 1 lý do tố cáo.'
    return []
  }
  if (rawReasons.length > MAX_REASONS_PER_POLICY) {
    fields.reasons = `Tối đa ${MAX_REASONS_PER_POLICY} lý do trong một phiên bản.`
    return []
  }

  const seenCodes = new Set()
  let otherCount = 0
  const normalized = []

  rawReasons.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      fields[`reasons.${idx}`] = 'Dữ liệu lý do không hợp lệ.'
      return
    }

    const rawCode = typeof raw.code === 'string' ? raw.code.trim().toUpperCase() : ''
    if (!REASON_CODE_PATTERN.test(rawCode)) {
      fields[`reasons.${idx}.code`] = 'Mã lý do phải gồm 2-24 ký tự A-Z, 0-9, _ hoặc -.'
    } else if (seenCodes.has(rawCode)) {
      fields[`reasons.${idx}.code`] = `Mã lý do ${rawCode} bị trùng.`
    } else {
      seenCodes.add(rawCode)
    }

    const isOther = Boolean(raw.isOther) || rawCode === 'OTHER'
    if (isOther) {
      otherCount += 1
      if (otherCount > 1) {
        fields[`reasons.${idx}.code`] = 'Mỗi cấu hình chỉ được có tối đa một lý do Khác (OTHER).'
      }
    }

    const groupCode = readShortText(
      raw.groupCode ?? (isOther ? 'other' : ''),
      `reasons.${idx}.groupCode`,
      { required: true, min: 1, max: 40 },
      fields,
    )
    const groupLabel = readShortText(
      raw.groupLabel ?? (isOther ? 'Khác' : ''),
      `reasons.${idx}.groupLabel`,
      { required: true, min: 1, max: 80 },
      fields,
    )
    const label = readShortText(raw.label, `reasons.${idx}.label`, { required: true, min: 2, max: 200 }, fields)
    const evidenceRules = readShortText(
      raw.evidenceRules ?? '',
      `reasons.${idx}.evidenceRules`,
      { required: false, min: 0, max: 500 },
      fields,
    )

    let penaltyPoints = 0
    let durationDays = 0
    let countsTowardK = false

    if (isOther) {
      penaltyPoints = 0
      durationDays = 0
      countsTowardK = false
    } else {
      const parsedPenalty = Number(raw.penaltyPoints)
      if (!Number.isSafeInteger(parsedPenalty) || !STANDARD_PENALTIES.has(parsedPenalty)) {
        fields[`reasons.${idx}.penaltyPoints`] = 'Mức trừ điểm chuẩn phải là 5, 10 hoặc 20.'
      } else {
        penaltyPoints = parsedPenalty
      }

      const parsedDays = Number(raw.durationDays)
      if (!Number.isSafeInteger(parsedDays) || parsedDays < 1 || parsedDays > 365) {
        fields[`reasons.${idx}.durationDays`] = 'Thời hạn hiệu lực phải là số nguyên từ 1 đến 365 ngày.'
      } else {
        durationDays = parsedDays
      }

      if (Boolean(raw.countsTowardK) && subjectRole !== 'tutor') {
        fields[`reasons.${idx}.countsTowardK`] = 'Chỉ lý do áp dụng cho gia sư mới được tính vào ngưỡng K.'
      } else {
        countsTowardK = subjectRole === 'tutor' && Boolean(raw.countsTowardK)
      }
    }

    normalized.push({
      code: rawCode,
      groupCode: groupCode.toLowerCase(),
      groupLabel,
      label,
      penaltyPoints,
      durationDays,
      evidenceRules,
      countsTowardK,
      isOther,
      active: raw.active === undefined ? true : Boolean(raw.active),
    })
  })

  return normalized
}

function parseEditVersion(raw, { required = false } = {}) {
  if (raw === undefined || raw === null) {
    if (required) {
      throw validationError({ editVersion: 'Thiếu mã phiên bản chỉnh sửa (editVersion).' })
    }
    return null
  }
  if (!Number.isSafeInteger(raw) || raw < 1) {
    throw validationError({ editVersion: 'Mã phiên bản chỉnh sửa (editVersion) không hợp lệ.' })
  }
  return raw
}

function defaultPolicyTitle(subjectRole, version) {
  const roleLabel = subjectRole === 'tutor' ? 'gia sư' : 'phụ huynh'
  return `Chính sách tố cáo ${roleLabel} · v${version}`
}

function auditSnapshot(policy) {
  return {
    subjectRole: policy.subjectRole,
    reporterRole: policy.reporterRole,
    version: policy.version,
    editVersion: policy.editVersion,
    status: policy.status,
    title: policy.title,
    reasonCount: Array.isArray(policy.reasons) ? policy.reasons.length : 0,
    reasons: policy.reasons,
    effectiveFrom: policy.effectiveFrom ?? null,
    publishedAt: policy.publishedAt ?? null,
    retiredAt: policy.retiredAt ?? null,
  }
}

export async function getActiveReportPolicy(subjectRole, session = undefined) {
  if (typeof subjectRole !== 'string' || !SUBJECT_ROLES.has(subjectRole)) {
    throw validationError({ subjectRole: 'Vai trò bị tố cáo phải là tutor hoặc parent.' })
  }
  const options = session ? { session, sort: { version: -1, createdAt: -1 } } : { sort: { version: -1, createdAt: -1 } }
  return collection('reportPolicies').findOne({ reasons: { $type: 'array' }, subjectRole, status: 'published' }, options)
}

export async function listReportPolicies(query = {}) {
  const fields = {}
  const filter = { reasons: { $type: 'array' } }

  if (query.subjectRole !== undefined && query.subjectRole !== '' && query.subjectRole !== 'all') {
    if (typeof query.subjectRole !== 'string' || !SUBJECT_ROLES.has(query.subjectRole)) {
      fields.subjectRole = 'Vai trò lọc phải là tutor hoặc parent.'
    } else {
      filter.subjectRole = query.subjectRole
    }
  }

  if (query.status !== undefined && query.status !== '' && query.status !== 'all') {
    if (typeof query.status !== 'string' || !POLICY_STATUSES.has(query.status)) {
      fields.status = 'Trạng thái lọc không hợp lệ.'
    } else {
      filter.status = query.status
    }
  }

  if (Object.keys(fields).length) throw validationError(fields)

  const qNorm = normalizeText(typeof query.q === 'string' ? query.q : '')
  const policies = collection('reportPolicies')
  const rows = await policies.find(filter).sort({ subjectRole: 1, version: -1, createdAt: -1 }).toArray()

  const items = qNorm
    ? rows.filter((policy) => {
        const reasonHay = (policy.reasons || []).map((r) => `${r.code} ${r.groupLabel} ${r.label}`).join(' ')
        const hay = normalizeText(`${policy.title || ''} ${policy.summary || ''} ${policy._id} v${policy.version} ${reasonHay}`)
        return hay.includes(qNorm)
      })
    : rows

  const [tutorActive, parentActive] = await Promise.all([
    policies.findOne({ reasons: { $type: 'array' }, subjectRole: 'tutor', status: 'published' }, { sort: { version: -1, createdAt: -1 } }),
    policies.findOne({ reasons: { $type: 'array' }, subjectRole: 'parent', status: 'published' }, { sort: { version: -1, createdAt: -1 } }),
  ])

  return {
    items,
    total: items.length,
    activeByRole: {
      tutor: tutorActive || null,
      parent: parentActive || null,
    },
    defaults: {
      tutor: cloneReasonList(DEFAULT_POLICY_REASONS.tutor),
      parent: cloneReasonList(DEFAULT_POLICY_REASONS.parent),
    },
  }
}

export async function getReportPolicy(id) {
  const policyId = typeof id === 'string' ? id.trim() : ''
  ensure(policyId, 404, 'Không tìm thấy cấu hình tố cáo.')
  const policy = await collection('reportPolicies').findOne({ reasons: { $type: 'array' }, _id: policyId })
  ensure(policy, 404, 'Không tìm thấy cấu hình tố cáo.')
  return policy
}

export async function createDraftPolicy(body = {}, adminUser, parentSession) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu cấu hình không hợp lệ.' })
  }

  const fields = {}
  const subjectRole = typeof body.subjectRole === 'string' ? body.subjectRole.trim() : ''
  if (!SUBJECT_ROLES.has(subjectRole)) {
    fields.subjectRole = 'Vai trò bị tố cáo phải là tutor hoặc parent.'
  }

  const effectiveFrom = parseEffectiveFrom(body.effectiveFrom, fields)

  let title = ''
  if (body.title !== undefined && body.title !== null && String(body.title).trim() !== '') {
    title = readShortText(body.title, 'title', { required: false, min: 3, max: 160 }, fields)
  }

  let summary = ''
  if (body.summary !== undefined && body.summary !== null && String(body.summary).trim() !== '') {
    summary = readShortText(body.summary, 'summary', { required: false, min: 1, max: 500 }, fields)
  }

  const sourcePolicyId = typeof body.sourcePolicyId === 'string' ? body.sourcePolicyId.trim() : ''
  let providedReasons = null
  if (body.reasons !== undefined) {
    providedReasons = validateReasons(body.reasons, subjectRole || 'tutor', fields)
  } else if (!sourcePolicyId && !body.useDefaultTemplate) {
    providedReasons = validateReasons(undefined, subjectRole || 'tutor', fields)
  }

  const reason = typeof body.reason === 'string' && body.reason.trim()
    ? readShortText(body.reason, 'reason', { required: false, min: 1, max: 500 }, fields)
    : 'Admin tạo bản nháp cấu hình tố cáo'

  if (Object.keys(fields).length) throw validationError(fields)

  return (parentSession ? work => work(parentSession) : transaction)(async (session) => {
    const policies = collection('reportPolicies')
    let sourcePolicy = null
    let reasons = providedReasons

    if (sourcePolicyId) {
      sourcePolicy = await policies.findOne({ reasons: { $type: 'array' }, _id: sourcePolicyId }, { session })
      ensure(sourcePolicy, 404, 'Không tìm thấy cấu hình nguồn để sao chép.')
      ensure(sourcePolicy.subjectRole === subjectRole, 409, 'Cấu hình nguồn không cùng vai trò bị tố cáo.')
      if (!reasons) {
        reasons = validateReasons(sourcePolicy.reasons, subjectRole, fields)
        if (Object.keys(fields).length) throw validationError(fields)
      }
    } else if (!reasons) {
      reasons = cloneReasonList(DEFAULT_POLICY_REASONS[subjectRole])
    }

    const latest = await policies
      .find({ reasons: { $type: 'array' }, subjectRole }, { session })
      .sort({ version: -1 })
      .limit(1)
      .toArray()
    const version = (latest[0]?.version ?? 0) + 1
    const now = new Date()

    const doc = {
      _id: randomUUID(),
      subjectRole,
      reporterRole: subjectRole === 'tutor' ? 'parent' : 'tutor',
      version,
      editVersion: 1,
      status: 'draft',
      title: title || defaultPolicyTitle(subjectRole, version),
      summary: summary || (sourcePolicy?.summary ?? ''),
      reasons,
      sourcePolicyId: sourcePolicy ? sourcePolicy._id : null,
      sourceVersion: sourcePolicy ? sourcePolicy.version : null,
      effectiveFrom,
      publishedAt: null,
      publishedBy: null,
      retiredAt: null,
      retiredBy: null,
      lastReason: reason,
      createdByAdminId: adminUser.id,
      updatedByAdminId: adminUser.id,
      createdAt: now,
      updatedAt: now,
    }

    await policies.insertOne(doc, { session })
    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'report_policy',
      targetId: doc._id,
      action: 'create_draft',
      reason,
      before: null,
      after: auditSnapshot(doc),
      referenceId: sourcePolicy ? sourcePolicy._id : null,
    }, session)

    return doc
  })
}

export async function updateDraftPolicy(id, body = {}, adminUser) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu cập nhật không hợp lệ.' })
  }

  const editVersion = parseEditVersion(body.editVersion, { required: true })
  const fields = {}
  const updates = {}

  if ('title' in body) {
    updates.title = readShortText(body.title, 'title', { required: true, min: 3, max: 160 }, fields)
  }
  if ('summary' in body) {
    updates.summary = readShortText(body.summary, 'summary', { required: false, min: 0, max: 500 }, fields)
  }
  if ('effectiveFrom' in body) {
    updates.effectiveFrom = parseEffectiveFrom(body.effectiveFrom, fields)
  }

  const hasReasons = 'reasons' in body
  if (!hasReasons && !Object.keys(updates).length) {
    throw validationError({ form: 'Cần ít nhất một trường để cập nhật.' })
  }

  const reason = typeof body.reason === 'string' && body.reason.trim()
    ? readShortText(body.reason, 'reason', { required: false, min: 1, max: 500 }, fields)
    : 'Admin cập nhật bản nháp cấu hình tố cáo'

  if (Object.keys(fields).length) throw validationError(fields)

  return transaction(async (session) => {
    const policies = collection('reportPolicies')
    const prior = await policies.findOne({ reasons: { $type: 'array' }, _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy cấu hình tố cáo.')
    ensure(prior.status === 'draft', 409, 'Không thể sửa phiên bản đã công bố hoặc đã ngừng áp dụng. Hãy tạo bản nháp mới.')
    ensure(prior.editVersion === editVersion, 409, 'Cấu hình đã thay đổi. Vui lòng tải lại.')

    if (hasReasons) {
      const reasonFields = {}
      const normalizedReasons = validateReasons(body.reasons, prior.subjectRole, reasonFields)
      if (Object.keys(reasonFields).length) throw validationError(reasonFields)
      updates.reasons = normalizedReasons
    }

    const now = new Date()
    const nextDoc = {
      ...prior,
      ...updates,
      editVersion: prior.editVersion + 1,
      lastReason: reason,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const result = await policies.updateOne(
      { _id: prior._id, editVersion },
      {
        $set: {
          ...updates,
          editVersion: nextDoc.editVersion,
          lastReason: reason,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Cấu hình đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'report_policy',
      targetId: prior._id,
      action: 'update_draft',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(nextDoc),
    }, session)

    return nextDoc
  })
}

export async function publishReportPolicy(id, body = {}, adminUser, parentSession) {
  const reason = requiredText(body?.reason, 'reason', 500)
  const expectedEditVersion = parseEditVersion(body?.editVersion, { required: false })

  return (parentSession ? work => work(parentSession) : transaction)(async (session) => {
    const policies = collection('reportPolicies')
    const prior = await policies.findOne({ reasons: { $type: 'array' }, _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy cấu hình tố cáo.')
    ensure(prior.status === 'draft', 409, 'Chỉ có thể công bố cấu hình đang ở trạng thái nháp.')
    if (expectedEditVersion !== null) {
      ensure(prior.editVersion === expectedEditVersion, 409, 'Cấu hình đã thay đổi. Vui lòng tải lại.')
    }

    const validationFields = {}
    const reasons = validateReasons(prior.reasons, prior.subjectRole, validationFields)
    if (Object.keys(validationFields).length) throw validationError(validationFields)

    const now = new Date()
    const previousPublished = await policies.find(
      { reasons: { $type: 'array' }, subjectRole: prior.subjectRole, status: 'published', _id: { $ne: prior._id } },
      { session },
    ).toArray()

    for (const prev of previousPublished) {
      const nextPrevEdit = (prev.editVersion ?? 1) + 1
      const autoReason = `Ngừng áp dụng tự động khi công bố phiên bản v${prior.version}`
      await policies.updateOne(
        { _id: prev._id, status: 'published' },
        {
          $set: {
            status: 'retired',
            retiredAt: now,
            retiredBy: adminUser.id,
            editVersion: nextPrevEdit,
            lastReason: autoReason,
            updatedByAdminId: adminUser.id,
            updatedAt: now,
          },
        },
        { session },
      )
      await recordAdminAudit({
        actorId: adminUser.id,
        targetType: 'report_policy',
        targetId: prev._id,
        action: 'retire',
        reason: autoReason,
        before: auditSnapshot(prev),
        after: auditSnapshot({ ...prev, status: 'retired', editVersion: nextPrevEdit, retiredAt: now }),
        referenceId: prior._id,
      }, session)
    }

    const effectiveFrom = prior.effectiveFrom ?? now
    const nextEditVersion = (prior.editVersion ?? 1) + 1
    const nextDoc = {
      ...prior,
      reasons,
      status: 'published',
      effectiveFrom,
      publishedAt: now,
      publishedBy: adminUser.id,
      editVersion: nextEditVersion,
      lastReason: reason,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const result = await policies.updateOne(
      { _id: prior._id, editVersion: prior.editVersion },
      {
        $set: {
          reasons,
          status: 'published',
          effectiveFrom,
          publishedAt: now,
          publishedBy: adminUser.id,
          editVersion: nextEditVersion,
          lastReason: reason,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Cấu hình đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'report_policy',
      targetId: prior._id,
      action: 'publish',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(nextDoc),
    }, session)

    return nextDoc
  })
}

export async function retireReportPolicy(id, body = {}, adminUser) {
  const reason = requiredText(body?.reason, 'reason', 500)
  const expectedEditVersion = parseEditVersion(body?.editVersion, { required: false })

  return transaction(async (session) => {
    const policies = collection('reportPolicies')
    const prior = await policies.findOne({ reasons: { $type: 'array' }, _id: id }, { session })
    ensure(prior, 404, 'Không tìm thấy cấu hình tố cáo.')
    ensure(prior.status !== 'retired', 409, 'Cấu hình này đã ngừng áp dụng.')
    if (expectedEditVersion !== null) {
      ensure(prior.editVersion === expectedEditVersion, 409, 'Cấu hình đã thay đổi. Vui lòng tải lại.')
    }

    const now = new Date()
    const nextEditVersion = (prior.editVersion ?? 1) + 1
    const nextDoc = {
      ...prior,
      status: 'retired',
      retiredAt: now,
      retiredBy: adminUser.id,
      editVersion: nextEditVersion,
      lastReason: reason,
      updatedByAdminId: adminUser.id,
      updatedAt: now,
    }

    const result = await policies.updateOne(
      { _id: prior._id, editVersion: prior.editVersion },
      {
        $set: {
          status: 'retired',
          retiredAt: now,
          retiredBy: adminUser.id,
          editVersion: nextEditVersion,
          lastReason: reason,
          updatedByAdminId: adminUser.id,
          updatedAt: now,
        },
      },
      { session },
    )
    ensure(result.modifiedCount === 1, 409, 'Cấu hình đã thay đổi. Vui lòng tải lại.')

    await recordAdminAudit({
      actorId: adminUser.id,
      targetType: 'report_policy',
      targetId: prior._id,
      action: 'retire',
      reason,
      before: auditSnapshot(prior),
      after: auditSnapshot(nextDoc),
    }, session)

    return nextDoc
  })
}

/** Create and publish one revision atomically. Old endpoints remain available. */
export async function applyReportPolicy(body, adminUser) {
  const subjectRole = body?.subjectRole
  ensure(SUBJECT_ROLES.has(subjectRole), 400, "Vai trò không hợp lệ.")
  const requestId = requiredText(body.requestId, 'requestId', 100)
  const reason = requiredText(body.reason, 'reason', 500)
  const fingerprint = JSON.stringify({ subjectRole, sourcePolicyId: body.sourcePolicyId || null, editVersion: body.editVersion, initialize: body.initialize === true, reasons: body.reasons, reason })
  // The lock document is not a policy and can safely survive an aborted update.
  try {
    await collection('reportPolicyHeads').updateOne({ _id: subjectRole }, { $setOnInsert: { revision: 0 } }, { upsert: true })
  } catch (error) { if (error.code !== 11000) throw error }
  return transaction(async session => {
    // Serializes publication for this role, including the first initialization.
    await collection('reportPolicyHeads').updateOne({ _id: subjectRole }, { $inc: { revision: 1 } }, { session })
    const receiptId = 'policy-apply:' + adminUser.id + ':' + requestId
    const receipt = await collection('adminCreationRequests').findOne({ _id: receiptId }, { session })
    if (receipt) { ensure(receipt.fingerprint === fingerprint, 409, "Yêu cầu đã được dùng cho thay đổi khác."); return collection('reportPolicies').findOne({ _id: receipt.policyId }, { session }) }
    const active = await getActiveReportPolicy(subjectRole, session)
    if (body.initialize === true && active) return active
    if (active) {
      ensure(body.sourcePolicyId === active._id && body.editVersion === active.editVersion, 409, "Chính sách đã thay đổi. Hãy tải lại trước khi lưu.")
    } else ensure(body.initialize === true, 409, "Chưa có chính sách áp dụng. Hãy xem và xác nhận mẫu trước.")
    const draft = await createDraftPolicy({ subjectRole, reasons: body.reasons, ...(active ? { sourcePolicyId: active._id } : { useDefaultTemplate: true }), reason }, adminUser, session)
    const policy = await publishReportPolicy(draft._id, { editVersion: draft.editVersion, reason }, adminUser, session)
    await collection('reportPolicies').updateOne({ _id: policy._id }, { $set: { changeSummary: { before: active?.reasons || [], after: policy.reasons }, updatedByName: adminUser.name } }, { session })
    await collection('adminCreationRequests').insertOne({ _id: receiptId, fingerprint, policyId: policy._id, createdAt: new Date() }, { session })
    return policy
  })
}
