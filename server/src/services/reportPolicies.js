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

export const DEFAULT_POLICY_REASONS = Object.freeze({
  tutor: [
    {
      code: 'T01',
      groupCode: 'schedule',
      groupLabel: 'Lịch hẹn',
      label: 'Đến trễ hoặc bỏ buổi học đầu không báo trước',
      penaltyPoints: 5,
      durationDays: 30,
      evidenceRules: 'Tin nhắn xác nhận lịch, ảnh chụp nhật ký trao đổi hoặc mô tả chi tiết',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'T02',
      groupCode: 'commitment',
      groupLabel: 'Cam kết',
      label: 'Không xác nhận hoặc tự ý hủy cam kết sau kết nối',
      penaltyPoints: 10,
      durationDays: 60,
      evidenceRules: 'Lịch sử tin nhắn, trạng thái kết nối và lý do hủy',
      countsTowardK: true,
      isOther: false,
      active: true,
    },
    {
      code: 'T03',
      groupCode: 'content',
      groupLabel: 'Nội dung',
      label: 'Giảng dạy sai nội dung hoặc thiếu chuẩn bị nghiêm trọng',
      penaltyPoints: 10,
      durationDays: 60,
      evidenceRules: 'Mô tả nội dung lệch cam kết, tài liệu hoặc trao đổi liên quan',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'T04',
      groupCode: 'contact',
      groupLabel: 'Liên hệ',
      label: 'Đòi trao đổi ngoài luồng để né quy trình nền tảng',
      penaltyPoints: 10,
      durationDays: 60,
      evidenceRules: 'Ảnh chụp tin nhắn đề nghị giao dịch ngoài nền tảng',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'T05',
      groupCode: 'profile',
      groupLabel: 'Hồ sơ',
      label: 'Thông tin bằng cấp hoặc hồ sơ chuyên môn sai sự thật',
      penaltyPoints: 20,
      durationDays: 90,
      evidenceRules: 'Bằng chứng đối chiếu thông tin hồ sơ không đúng sự thật',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'T06',
      groupCode: 'conduct',
      groupLabel: 'Ứng xử',
      label: 'Ứng xử thiếu tôn trọng, quấy rối hoặc đe dọa',
      penaltyPoints: 20,
      durationDays: 90,
      evidenceRules: 'Ảnh chụp tin nhắn, ghi âm hoặc mô tả hành vi vi phạm',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'T07',
      groupCode: 'fraud',
      groupLabel: 'Gian lận',
      label: 'Thu phí sai cam kết hoặc có dấu hiệu gian lận',
      penaltyPoints: 20,
      durationDays: 90,
      evidenceRules: 'Biên lai chuyển khoản, tin nhắn thỏa thuận và mô tả sự việc',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'OTHER',
      groupCode: 'other',
      groupLabel: 'Khác',
      label: 'Lý do khác (Admin tự quyết định mức xử lý phù hợp)',
      penaltyPoints: 0,
      durationDays: 0,
      evidenceRules: 'Mô tả chi tiết sự việc và bằng chứng kèm theo (nếu có)',
      countsTowardK: false,
      isOther: true,
      active: true,
    },
  ],
  parent: [
    {
      code: 'P01',
      groupCode: 'schedule',
      groupLabel: 'Lịch hẹn',
      label: 'Vắng mặt hoặc hủy buổi hẹn sát giờ nhiều lần không báo',
      penaltyPoints: 5,
      durationDays: 30,
      evidenceRules: 'Tin nhắn hẹn lịch và thông báo chờ buổi học',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'P02',
      groupCode: 'commitment',
      groupLabel: 'Cam kết',
      label: 'Tự ý thay đổi hoặc hủy cam kết sau khi đã xác nhận học',
      penaltyPoints: 10,
      durationDays: 60,
      evidenceRules: 'Lịch sử trao đổi và xác nhận lịch học',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'P03',
      groupCode: 'tuition',
      groupLabel: 'Học phí',
      label: 'Chậm thanh toán hoặc không thanh toán học phí đúng thỏa thuận',
      penaltyPoints: 10,
      durationDays: 60,
      evidenceRules: 'Thỏa thuận học phí, số buổi đã dạy và tin nhắn nhắc thanh toán',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'P04',
      groupCode: 'contact',
      groupLabel: 'Liên hệ',
      label: 'Ép gia sư giao dịch hoặc làm việc ngoài quy trình nền tảng',
      penaltyPoints: 10,
      durationDays: 60,
      evidenceRules: 'Ảnh chụp tin nhắn yêu cầu ngoài quy trình',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'P05',
      groupCode: 'conduct',
      groupLabel: 'Ứng xử',
      label: 'Ứng xử thiếu tôn trọng, quấy rối hoặc đe dọa gia sư',
      penaltyPoints: 20,
      durationDays: 90,
      evidenceRules: 'Ảnh chụp tin nhắn hoặc bằng chứng ứng xử vi phạm',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'P06',
      groupCode: 'fraud',
      groupLabel: 'Gian lận',
      label: 'Cung cấp thông tin sai lệch hoặc có dấu hiệu gian lận',
      penaltyPoints: 20,
      durationDays: 90,
      evidenceRules: 'Mô tả sai lệch thực tế và bằng chứng đối chiếu',
      countsTowardK: false,
      isOther: false,
      active: true,
    },
    {
      code: 'OTHER',
      groupCode: 'other',
      groupLabel: 'Khác',
      label: 'Lý do khác (Admin tự quyết định mức xử lý phù hợp)',
      penaltyPoints: 0,
      durationDays: 0,
      evidenceRules: 'Mô tả chi tiết sự việc và bằng chứng kèm theo (nếu có)',
      countsTowardK: false,
      isOther: true,
      active: true,
    },
  ],
})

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
  return collection('reportPolicies').findOne({ subjectRole, status: 'published' }, options)
}

export async function listReportPolicies(query = {}) {
  const fields = {}
  const filter = {}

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
    policies.findOne({ subjectRole: 'tutor', status: 'published' }, { sort: { version: -1, createdAt: -1 } }),
    policies.findOne({ subjectRole: 'parent', status: 'published' }, { sort: { version: -1, createdAt: -1 } }),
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
  const policy = await collection('reportPolicies').findOne({ _id: policyId })
  ensure(policy, 404, 'Không tìm thấy cấu hình tố cáo.')
  return policy
}

export async function createDraftPolicy(body = {}, adminUser) {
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

  return transaction(async (session) => {
    const policies = collection('reportPolicies')
    let sourcePolicy = null
    let reasons = providedReasons

    if (sourcePolicyId) {
      sourcePolicy = await policies.findOne({ _id: sourcePolicyId }, { session })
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
      .find({ subjectRole }, { session })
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
    const prior = await policies.findOne({ _id: id }, { session })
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

export async function publishReportPolicy(id, body = {}, adminUser) {
  const reason = requiredText(body?.reason, 'reason', 500)
  const expectedEditVersion = parseEditVersion(body?.editVersion, { required: false })

  return transaction(async (session) => {
    const policies = collection('reportPolicies')
    const prior = await policies.findOne({ _id: id }, { session })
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
      { subjectRole: prior.subjectRole, status: 'published', _id: { $ne: prior._id } },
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
    const prior = await policies.findOne({ _id: id }, { session })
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
