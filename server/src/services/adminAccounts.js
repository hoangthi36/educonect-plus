import { randomUUID } from 'node:crypto'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { HttpError, validationError } from '../utils/httpError.js'
import { hashPassword } from '../utils/password.js'
import { activeRolesOf, profileOf, assignedRolesOf } from '../utils/safeUser.js'
import { validateProfilePatch, validateRegistration } from '../utils/validation.js'
import { recordAdminAudit, sanitizeAuditValue } from './adminAudit.js'
import { collection, ensure, requiredText, scheduleRankRefresh, transaction } from './domain.js'
import { decodeCursor, encodeCursor, normalizeText } from './tutors.js'

export const ACCOUNT_ROLES = new Set(['parent', 'tutor'])
const STATUS_FILTERS = new Set(['all', 'active', 'disabled', 'deleted'])
const SORT_OPTIONS = new Set(['created_desc', 'created_asc', 'name_asc'])
const VERIFICATION_FILTERS = new Set(['all', 'none', 'pending', 'verified', 'supplement', 'rejected'])
const LOCKED_FILTERS = new Set(['all', 'true', 'false'])
const OPEN_CASE_STATUSES = ['open', 'pending', 'in_review', 'pending_supplement', 'processing', 'supplement']
const PENDING_PAYMENT_STATUSES = ['pending', 'reconciling', 'review']
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const REGISTRATION_META_KEYS = new Set(['name', 'email', 'password', 'reason', 'role'])

function assertAccountRole(role) {
  ensure(ACCOUNT_ROLES.has(role), 400, 'Vai trò tài khoản phải là parent hoặc tutor.')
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

function parseVersion(raw) {
  if (!Number.isSafeInteger(raw) || raw < 0) {
    throw validationError({ version: 'Thiếu hoặc sai phiên bản tài khoản.' })
  }
  return raw
}

function hasDeletedRole(user, role) {
  return Array.isArray(user?.deletedRoles) && user.deletedRoles.includes(role)
}

function sanitizeRoleProfile(rawProfile, role) {
  const plain = typeof rawProfile?.toObject === 'function' ? rawProfile.toObject() : (rawProfile ?? {})
  const base = {
    displayName: plain.displayName || '',
    phone: plain.phone || '',
    location: plain.location || '',
    ward: plain.ward || '',
    headline: plain.headline || '',
  }
  if (role === 'tutor') {
    return {
      ...base,
      birthYear: plain.birthYear ?? null,
      address: plain.address || '',
      occupation: plain.occupation || '',
      institution: plain.institution || '',
      degree: plain.degree || '',
      major: plain.major || '',
      experience: plain.experience || '',
      method: plain.method || '',
      achievements: plain.achievements || '',
      subjects: Array.isArray(plain.subjects) ? plain.subjects : [],
      offers: Array.isArray(plain.offers) ? plain.offers : [],
      sessionFee: plain.sessionFee ?? null,
      sessionDurationMinutes: plain.sessionDurationMinutes ?? null,
      verificationStatus: plain.verificationStatus || 'unverified',
    }
  }
  return base
}

function auditAccountSnapshot(user, role) {
  const profile = profileOf(user, role)
  const plain = typeof profile?.toObject === 'function' ? profile.toObject() : (profile ?? {})
  return {
    name: user.name,
    role,
    roles: assignedRolesOf(user),
    activeRoles: activeRolesOf(user),
    deletedRoles: Array.isArray(user.deletedRoles) ? [...user.deletedRoles] : [],
    accountStatus: user.accountStatus,
    version: user.sessionVersion ?? 0,
    displayName: plain.displayName || '',
    location: plain.location || '',
    ward: plain.ward || '',
    headline: plain.headline || '',
    offersCount: Array.isArray(plain.offers) ? plain.offers.length : 0,
    sessionFee: plain.sessionFee ?? null,
    sessionDurationMinutes: plain.sessionDurationMinutes ?? null,
  }
}

export async function checkRoleDeleteBlockers(userId, role, session = null) {
  assertAccountRole(role)
  const opts = session ? { session } : undefined
  const id = String(userId)

  const activeClassDocs = await collection('teachingRecords')
    .find({ [`${role}Id`]: id, status: 'active' }, { projection: { _id: 1, connectionId: 1 }, ...opts })
    .limit(50)
    .toArray()

  const heldTokenDocs = await collection('tokenHolds')
    .find({ [`${role}Id`]: id, state: 'held' }, { projection: { _id: 1 }, ...opts })
    .limit(50)
    .toArray()

  let pendingPaymentDocs = []
  if (role === 'tutor') {
    pendingPaymentDocs = await collection('payments')
      .find({ tutorId: id, status: { $in: PENDING_PAYMENT_STATUSES } }, { projection: { _id: 1 }, ...opts })
      .limit(50)
      .toArray()
  }

  const openCaseDocs = await collection('moderationCases')
    .find(
      {
        $and: [
          { $or: [{ subjectAccountId: id, subjectRole: role }, { [role + 'Id']: id }, { reporterId: id, reporterRole: role }] },
          { $or: [
            { status: { $in: OPEN_CASE_STATUSES } },
            { state: { $in: OPEN_CASE_STATUSES } },
            { refundStatus: { $in: ['requested', 'executing'] } },
          ] },
        ],
      },
      { projection: { _id: 1, incidentId: 1 }, ...opts },
    )
    .limit(50)
    .toArray()

  const activeClasses = activeClassDocs.map((doc) => String(doc.connectionId ?? doc._id))
  const heldTokens = heldTokenDocs.map((doc) => String(doc._id))
  const pendingPayments = pendingPaymentDocs.map((doc) => String(doc._id))
  const refunds = await collection('refundRequests')
    .find({ [role + 'Id']: id, status: { $in: ['pending', 'pending_execution'] } },
      { projection: { caseId: 1 }, ...opts }).limit(50).toArray()
  const openCases = [...new Set([...openCaseDocs.map(doc => String(doc.incidentId ?? doc._id)),
    ...refunds.map(doc => String(doc.caseId ?? doc._id))])]

  return {
    blocked: Boolean(activeClasses.length || heldTokens.length || pendingPayments.length || openCases.length),
    activeClasses,
    heldTokens,
    pendingPayments,
    openCases,
  }
}

function canViewTokens(adminUser) {
  return Array.isArray(adminUser?.adminPermissions) && adminUser.adminPermissions.includes('tokens')
}

function serializeAccountRow(user, role, extra = {}) {
  const profile = profileOf(user, role)
  const plainProfile = typeof profile?.toObject === 'function' ? profile.toObject() : (profile ?? {})
  const incidentsCount = Array.isArray(user.tutorIncidents) ? user.tutorIncidents.length : 0
  const isDeleted = hasDeletedRole(user, role)
  const tutorLocked = incidentsCount >= 4
  const verificationStatus = extra.verification?.status || 'none'
  const canReceiveConnections = role === 'tutor'
    ? user.accountStatus === 'active' && !isDeleted && !tutorLocked && verificationStatus === 'verified'
    : user.accountStatus === 'active' && !isDeleted

  const base = {
    id: String(user._id),
    name: user.name,
    email: user.emailNormalized,
    role,
    primaryRole: user.role,
    roles: assignedRolesOf(user),
    activeRoles: activeRolesOf(user),
    deletedRoles: Array.isArray(user.deletedRoles) ? [...user.deletedRoles] : [],
    isDeleted,
    accountStatus: user.accountStatus,
    version: user.sessionVersion ?? 0,
    displayName: plainProfile.displayName || '',
    location: plainProfile.location || '',
    ward: plainProfile.ward || '',
    headline: plainProfile.headline || '',
    connectionsCount: extra.connectionsCount ?? 0,
    activeClassesCount: extra.activeClassesCount ?? 0,
    createdAt: user.createdAt ?? null,
    updatedAt: user.updatedAt ?? null,
  }

  if (role === 'tutor') {
    const stats = extra.stats ?? null
    const walletRestricted = !extra.tokensAllowed
    const walletDoc = extra.wallet ?? null
    base.verificationStatus = verificationStatus
    base.incidentsCount = incidentsCount
    base.tutorLocked = tutorLocked
    base.canReceiveConnections = canReceiveConnections
    base.rating = {
      ratingAvg: stats?.ratingAvg ?? null,
      ratingCount: stats?.ratingCount ?? 0,
      positiveRate: stats?.positiveRate ?? null,
      priorityScore: stats?.priorityScore ?? 68,
      tier: stats?.tier ?? 'D',
    }
    base.walletRestricted = walletRestricted
    base.wallet = walletRestricted
      ? null
      : {
          available: walletDoc?.available ?? 0,
          held: walletDoc?.held ?? 0,
          used: walletDoc?.used ?? 0,
          refunded: walletDoc?.refunded ?? 0,
          purchased: walletDoc?.purchased ?? 0,
        }
  }

  return base
}

async function buildAccountExtrasMap(users, role, tokensAllowed) {
  const ids = users.map((u) => String(u._id))
  if (!ids.length) {
    return {
      connectionsMap: new Map(),
      activeClassesMap: new Map(),
      verificationMap: new Map(),
      statsMap: new Map(),
      walletMap: new Map(),
    }
  }

  const roleKey = `${role}Id`
  const [connAgg, classAgg, verDocs, statDocs, walletDocs] = await Promise.all([
    collection('connections')
      .aggregate([
        { $match: { [roleKey]: { $in: ids } } },
        { $group: { _id: `$${roleKey}`, count: { $sum: 1 } } },
      ])
      .toArray(),
    collection('teachingRecords')
      .aggregate([
        { $match: { [roleKey]: { $in: ids }, status: 'active' } },
        { $group: { _id: `$${roleKey}`, count: { $sum: 1 } } },
      ])
      .toArray(),
    role === 'tutor'
      ? collection('verification')
          .find({ _id: { $in: ids } }, { projection: { status: 1, submittedAt: 1, decidedAt: 1, version: 1, reason: 1 } })
          .toArray()
      : Promise.resolve([]),
    role === 'tutor'
      ? collection('tutorStats').find({ _id: { $in: ids } }).toArray()
      : Promise.resolve([]),
    role === 'tutor' && tokensAllowed
      ? collection('tokenBalances').find({ _id: { $in: ids } }).toArray()
      : Promise.resolve([]),
  ])

  return {
    connectionsMap: new Map(connAgg.map((row) => [String(row._id), row.count])),
    activeClassesMap: new Map(classAgg.map((row) => [String(row._id), row.count])),
    verificationMap: new Map(verDocs.map((doc) => [String(doc._id), doc])),
    statsMap: new Map(statDocs.map((doc) => [String(doc._id), doc])),
    walletMap: new Map(walletDocs.map((doc) => [String(doc._id), doc])),
  }
}

export async function listAdminAccounts(role, query = {}, adminUser = {}) {
  assertAccountRole(role)
  const fields = {}

  const status = query.status === undefined || query.status === '' ? 'all' : String(query.status).trim()
  if (!STATUS_FILTERS.has(status)) {
    fields.status = 'Trạng thái lọc phải là all, active, disabled hoặc deleted.'
  }

  const sort = query.sort === undefined || query.sort === '' ? 'created_desc' : String(query.sort).trim()
  if (!SORT_OPTIONS.has(sort)) {
    fields.sort = 'Kiểu sắp xếp không hợp lệ.'
  }

  const verificationStatus = query.verificationStatus === undefined || query.verificationStatus === ''
    ? 'all'
    : String(query.verificationStatus).trim()
  if (role === 'tutor' && !VERIFICATION_FILTERS.has(verificationStatus)) {
    fields.verificationStatus = 'Trạng thái duyệt hồ sơ không hợp lệ.'
  }

  const lockedFilter = query.locked === undefined || query.locked === ''
    ? 'all'
    : String(query.locked).trim()
  if (role === 'tutor' && !LOCKED_FILTERS.has(lockedFilter)) {
    fields.locked = 'Bộ lọc khóa 4 vụ không hợp lệ.'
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

  const mongoFilter = {
    role: { $ne: 'admin' },
    $or: [
      { role },
      { otherProfile: { $exists: true, $ne: null } },
    ],
  }

  const candidates = await User.find(mongoFilter)
    .select('-passwordHash -resetDigest -resetExpires')
    .lean()

  const roleUsers = candidates.filter((u) => assignedRolesOf(u).includes(role))

  const summary = { active: 0, disabled: 0, deleted: 0, locked: 0 }
  for (const user of roleUsers) {
    const deleted = hasDeletedRole(user, role)
    if (deleted) {
      summary.deleted += 1
    } else if (user.accountStatus === 'disabled') {
      summary.disabled += 1
    } else {
      summary.active += 1
    }
    if (role === 'tutor' && !deleted && (user.tutorIncidents?.length ?? 0) >= 4) {
      summary.locked += 1
    }
  }

  let preVerificationMap = new Map()
  if (role === 'tutor' && verificationStatus !== 'all' && roleUsers.length > 0) {
    const verDocs = await collection('verification')
      .find(
        { _id: { $in: roleUsers.map((u) => String(u._id)) } },
        { projection: { status: 1 } },
      )
      .toArray()
    preVerificationMap = new Map(verDocs.map((doc) => [String(doc._id), doc.status]))
  }

  const qRaw = typeof query.q === 'string' ? query.q.trim() : ''
  const qNorm = normalizeText(qRaw)
  const qLower = qRaw.toLowerCase()
  const fromMs = fromDate ? fromDate.getTime() : null
  const toMs = toDate ? toDate.getTime() : null

  const filtered = roleUsers.filter((user) => {
    const deleted = hasDeletedRole(user, role)
    if (status === 'all' && deleted) return false
    if (status === 'active' && (deleted || user.accountStatus !== 'active')) return false
    if (status === 'disabled' && (deleted || user.accountStatus !== 'disabled')) return false
    if (status === 'deleted' && !deleted) return false

    if (fromMs !== null || toMs !== null) {
      const createdMs = user.createdAt ? new Date(user.createdAt).getTime() : 0
      if (!user.createdAt || Number.isNaN(createdMs)) return false
      if (fromMs !== null && createdMs < fromMs) return false
      if (toMs !== null && createdMs >= toMs) return false
    }

    if (role === 'tutor') {
      const isLocked = (user.tutorIncidents?.length ?? 0) >= 4
      if (lockedFilter === 'true' && !isLocked) return false
      if (lockedFilter === 'false' && isLocked) return false

      if (verificationStatus !== 'all') {
        const verStatus = preVerificationMap.get(String(user._id)) || 'none'
        if (verStatus !== verificationStatus) return false
      }
    }

    if (qNorm) {
      const idText = String(user._id).toLowerCase()
      const profile = profileOf(user, role) ?? {}
      const haystack = normalizeText(
        `${user.name || ''} ${profile.displayName || ''} ${profile.location || ''} ${profile.ward || ''}`,
      )
      const emailText = String(user.emailNormalized || '').toLowerCase()
      if (!idText.includes(qLower) && !emailText.includes(qLower) && !haystack.includes(qNorm)) {
        return false
      }
    }

    return true
  })

  filtered.sort((a, b) => {
    if (sort === 'name_asc') {
      const cmp = String(a.name || '').localeCompare(String(b.name || ''), 'vi')
      if (cmp !== 0) return cmp
    } else if (sort === 'created_asc') {
      const diff = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
      if (diff !== 0) return diff
    } else {
      const diff = new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      if (diff !== 0) return diff
    }
    return String(a._id).localeCompare(String(b._id))
  })

  const pageDocs = filtered.slice(offset, offset + limit)
  const nextOffset = offset + limit
  const nextCursor = nextOffset < filtered.length ? encodeCursor({ offset: nextOffset }) : null

  const tokensAllowed = canViewTokens(adminUser)
  const extras = await buildAccountExtrasMap(pageDocs, role, tokensAllowed)

  const items = pageDocs.map((user) => {
    const uid = String(user._id)
    return serializeAccountRow(user, role, {
      connectionsCount: extras.connectionsMap.get(uid) ?? 0,
      activeClassesCount: extras.activeClassesMap.get(uid) ?? 0,
      verification: extras.verificationMap.get(uid) ?? null,
      stats: extras.statsMap.get(uid) ?? null,
      wallet: extras.walletMap.get(uid) ?? null,
      tokensAllowed,
    })
  })

  return {
    items,
    total: filtered.length,
    nextCursor,
    summary,
  }
}

export async function getAdminAccount(role, id, adminUser = {}, session = null) {
  assertAccountRole(role)
  ensure(typeof id === 'string' && isObjectIdOrHexString(id.trim()), 404, 'Không tìm thấy tài khoản.')
  const targetId = id.trim()

  const user = await User.findById(targetId)
    .select('-passwordHash -resetDigest -resetExpires')
    .session(session ?? null)
  ensure(user, 404, 'Không tìm thấy tài khoản.')
  ensure(user.role !== 'admin', 403, 'Chỉ xử lý tài khoản Client.')
  ensure(assignedRolesOf(user).includes(role), 404, 'Tài khoản không có vai trò này.')

  const tokensAllowed = canViewTokens(adminUser)
  const opts = session ? { session } : undefined
  const roleKey = `${role}Id`

  const connectionsCount = await collection('connections').countDocuments({ [roleKey]: targetId }, opts)
  const activeClassesCount = await collection('teachingRecords').countDocuments(
    { [roleKey]: targetId, status: 'active' },
    opts,
  )
  const verification = role === 'tutor'
    ? await collection('verification').findOne(
        { _id: targetId },
        { projection: { status: 1, submittedAt: 1, decidedAt: 1, version: 1, reason: 1 }, ...opts },
      )
    : null
  const stats = role === 'tutor'
    ? await collection('tutorStats').findOne({ _id: targetId }, opts)
    : null
  const wallet = role === 'tutor' && tokensAllowed
    ? await collection('tokenBalances').findOne({ _id: targetId }, opts)
    : null
  const blockers = await checkRoleDeleteBlockers(targetId, role, session)

  const legacyDecisions = await collection('accountDecisions')
    .find({ accountId: targetId, action: { $exists: false } }, opts)
    .sort({ createdAt: -1 })
    .limit(30)
    .toArray()

  const auditRows = await collection('adminAudit')
    .find({ targetType: 'account', targetId }, opts)
    .sort({ createdAt: -1 })
    .limit(30)
    .toArray()

  const rawHistory = [
    ...legacyDecisions.map((doc) => ({
      id: `dec:${String(doc._id)}`,
      actorId: String(doc.actorId || ''),
      action: doc.status === 'disabled' ? 'disable_account' : 'enable_account',
      reason: doc.reason || '',
      version: doc.version ?? null,
      before: null,
      after: sanitizeAuditValue({ status: doc.status, version: doc.version }),
      createdAt: doc.createdAt ?? null,
    })),
    ...auditRows.map((doc) => ({
      id: `aud:${String(doc._id)}`,
      actorId: String(doc.actorId || ''),
      action: doc.action || '',
      reason: doc.reason || '',
      version: doc.after?.version ?? null,
      before: sanitizeAuditValue(doc.before),
      after: sanitizeAuditValue(doc.after),
      createdAt: doc.createdAt ?? null,
    })),
  ].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())

  const actorIds = Array.from(new Set(rawHistory.map((h) => h.actorId).filter((aid) => isObjectIdOrHexString(aid))))
  const actors = actorIds.length
    ? await User.find({ _id: { $in: actorIds } }).select('name').session(session ?? null).lean()
    : []
  const actorMap = new Map(actors.map((a) => [String(a._id), a.name]))

  const row = serializeAccountRow(user, role, {
    connectionsCount,
    activeClassesCount,
    verification,
    stats,
    wallet,
    tokensAllowed,
  })

  return {
    ...row,
    profile: sanitizeRoleProfile(profileOf(user, role), role),
    roleDeletion: user.roleDeletions?.[role] ?? null,
    verification: verification
      ? {
          status: verification.status,
          version: verification.version ?? 0,
          submittedAt: verification.submittedAt ?? null,
          decidedAt: verification.decidedAt ?? null,
          reason: verification.reason || '',
        }
      : null,
    blockers,
    history: rawHistory.slice(0, 40).map((item) => ({
      ...item,
      actorName: actorMap.get(item.actorId) || '',
    })),
  }
}

export async function createAdminAccount(role, body = {}, adminUser = {}) {
  assertAccountRole(role)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu tạo tài khoản không hợp lệ.' })
  }

  if ('role' in body && body.role !== role) {
    throw validationError({ role: 'Không được gán vai trò ngoài phạm vi quản lý.' })
  }

  let note = 'Tạo tài khoản từ trang quản trị.'
  if (body.reason !== undefined) {
    if (typeof body.reason !== 'string') {
      throw validationError({ reason: 'Lý do phải là chuỗi văn bản.' })
    }
    const trimmed = body.reason.trim()
    if (trimmed.length > 1000) {
      throw validationError({ reason: 'Lý do tối đa 1000 ký tự.' })
    }
    if (trimmed) note = trimmed
  }

  const regInput = validateRegistration({
    name: body.name,
    email: body.email,
    password: body.password,
    role,
  })

  let profileInput = {}
  const extraTopLevel = {}
  for (const [key, value] of Object.entries(body)) {
    if (REGISTRATION_META_KEYS.has(key) || key === 'profile') continue
    extraTopLevel[key] = value
  }

  if ('profile' in body) {
    if (!body.profile || typeof body.profile !== 'object' || Array.isArray(body.profile)) {
      throw validationError({ profile: 'Hồ sơ không hợp lệ.' })
    }
    if (Object.keys(extraTopLevel).length > 0) {
      profileInput = { ...body.profile, ...extraTopLevel }
    } else {
      profileInput = { ...body.profile }
    }
  } else {
    profileInput = extraTopLevel
  }

  let cleanProfile = {}
  if (Object.keys(profileInput).length > 0) {
    const validatedPatch = validateProfilePatch(profileInput, role)
    cleanProfile = Object.fromEntries(
      Object.entries(validatedPatch)
        .filter(([key]) => key.startsWith('profile.'))
        .map(([key, value]) => [key.slice(8), value]),
    )
  }

  const passwordHash = await hashPassword(regInput.password)

  const account = await transaction(async (session) => {
    const existing = await User.findOne({ emailNormalized: regInput.email }).select('_id').session(session)
    if (existing) {
      throw new HttpError(409, 'EMAIL_EXISTS', 'Email đã được sử dụng.')
    }

    const [created] = await User.create(
      [
        {
          name: regInput.name,
          emailNormalized: regInput.email,
          passwordHash,
          role,
          accountStatus: 'active',
          profile: cleanProfile,
        },
      ],
      { session },
    )

    await recordAdminAudit(
      {
        actorId: adminUser.id,
        targetType: 'account',
        targetId: created.id,
        action: 'create',
        reason: note,
        before: null,
        after: auditAccountSnapshot(created, role),
        referenceId: created.id,
      },
      session,
    )

    return getAdminAccount(role, created.id, adminUser, session)
  })

  return {
    account,
    inviteNotice: 'Chưa cấu hình dịch vụ gửi email mời. Hệ thống không tự gửi email; hãy bàn giao mật khẩu khởi tạo qua kênh nội bộ an toàn.',
  }
}

export async function updateAdminAccount(role, id, body = {}, adminUser = {}) {
  assertAccountRole(role)
  ensure(typeof id === 'string' && isObjectIdOrHexString(id.trim()), 404, 'Không tìm thấy tài khoản.')
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu cập nhật không hợp lệ.' })
  }

  const version = parseVersion(body.version)
  const note = requiredText(body.reason, 'reason', 1000)

  const patchPayload = { ...body }
  delete patchPayload.version
  delete patchPayload.reason

  const validatedPatch = validateProfilePatch(patchPayload, role)
  const targetId = id.trim()

  const account = await transaction(async (session) => {
    const target = await User.findById(targetId).select('-passwordHash -resetDigest -resetExpires').session(session)
    ensure(target, 404, 'Không tìm thấy tài khoản.')
    ensure(target.role !== 'admin', 403, 'Chỉ xử lý tài khoản Client.')
    ensure(assignedRolesOf(target).includes(role), 404, 'Tài khoản không có vai trò này.')

    if (hasDeletedRole(target, role)) {
      throw new HttpError(409, 'ROLE_DELETED', 'Vai trò đang ở trạng thái đã xóa mềm, cần khôi phục trước khi chỉnh sửa.')
    }
    if (target.sessionVersion !== version) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Tài khoản đã được cập nhật ở nơi khác. Hãy tải lại dữ liệu mới nhất.')
    }

    const before = auditAccountSnapshot(target, role)
    const isOther = role !== target.role
    const updates = Object.fromEntries(
      Object.entries(validatedPatch).map(([key, value]) => [
        isOther ? key.replace(/^profile\./, 'otherProfile.') : key,
        value,
      ]),
    )

    const updated = await User.findOneAndUpdate(
      { _id: target.id, sessionVersion: version },
      { $set: updates, $inc: { sessionVersion: 1 } },
      { session, returnDocument: 'after', runValidators: true },
    )
    if (!updated) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Tài khoản đã được cập nhật đồng thời. Hãy tải lại.')
    }

    await recordAdminAudit(
      {
        actorId: adminUser.id,
        targetType: 'account',
        targetId: updated.id,
        action: 'update',
        reason: note,
        before,
        after: auditAccountSnapshot(updated, role),
        referenceId: updated.id,
      },
      session,
    )

    if (role === 'tutor') {
      await scheduleRankRefresh(updated.id, 'account_update', session)
    }

    return getAdminAccount(role, updated.id, adminUser, session)
  })

  return { account }
}

export async function softDeleteAdminAccountRole(role, id, body = {}, adminUser = {}) {
  assertAccountRole(role)
  ensure(typeof id === 'string' && isObjectIdOrHexString(id.trim()), 404, 'Không tìm thấy tài khoản.')
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu xóa mềm không hợp lệ.' })
  }

  const version = parseVersion(body.version)
  const note = requiredText(body.reason, 'reason', 1000)
  const targetId = id.trim()

  const account = await transaction(async (session) => {
    const target = await User.findById(targetId).select('-passwordHash -resetDigest -resetExpires').session(session)
    ensure(target, 404, 'Không tìm thấy tài khoản.')
    ensure(target.role !== 'admin', 403, 'Chỉ xử lý tài khoản Client.')
    ensure(assignedRolesOf(target).includes(role), 404, 'Tài khoản không có vai trò này.')

    if (hasDeletedRole(target, role)) {
      throw new HttpError(409, 'ROLE_ALREADY_DELETED', 'Vai trò này đã ở trạng thái đã xóa mềm.')
    }
    if (target.sessionVersion !== version) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Tài khoản đã được cập nhật ở nơi khác. Hãy tải lại dữ liệu mới nhất.')
    }

    const blockers = await checkRoleDeleteBlockers(target.id, role, session)
    if (blockers.blocked) {
      const blockerFields = {}
      if (blockers.activeClasses.length) blockerFields.activeClasses = blockers.activeClasses
      if (blockers.heldTokens.length) blockerFields.heldTokens = blockers.heldTokens
      if (blockers.pendingPayments.length) blockerFields.pendingPayments = blockers.pendingPayments
      if (blockers.openCases.length) blockerFields.openCases = blockers.openCases
      throw new HttpError(
        409,
        'ACCOUNT_DELETE_BLOCKED',
        'Không thể xóa mềm vai trò do còn khoản giữ, lớp đang dạy, đơn chờ hoặc vụ việc đang mở.',
        blockerFields,
      )
    }

    const before = auditAccountSnapshot(target, role)
    const deletedAt = new Date()
    const nextDeleted = Array.from(new Set([...(target.deletedRoles || []), role]))
    const nextDeletions = {
      ...(target.roleDeletions && typeof target.roleDeletions === 'object' ? target.roleDeletions : {}),
      [role]: {
        deletedAt: deletedAt.toISOString(),
        actorId: String(adminUser.id),
        reason: note,
      },
    }

    const updated = await User.findOneAndUpdate(
      { _id: target.id, sessionVersion: version },
      {
        $set: {
          deletedRoles: nextDeleted,
          roleDeletions: nextDeletions,
        },
        $inc: { sessionVersion: 1 },
      },
      { session, returnDocument: 'after', runValidators: true },
    )
    if (!updated) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Tài khoản đã thay đổi đồng thời. Hãy tải lại.')
    }

    await collection('accountDecisions').insertOne(
      {
        _id: randomUUID(),
        accountId: updated.id,
        actorId: String(adminUser.id),
        action: 'soft_delete_role',
        role,
        status: updated.accountStatus,
        reason: note,
        createdAt: deletedAt,
        version: updated.sessionVersion,
      },
      { session },
    )

    await recordAdminAudit(
      {
        actorId: adminUser.id,
        targetType: 'account',
        targetId: updated.id,
        action: 'soft_delete_role',
        reason: note,
        before,
        after: auditAccountSnapshot(updated, role),
        referenceId: `${updated.id}:${role}`,
      },
      session,
    )

    if (role === 'tutor') {
      await scheduleRankRefresh(updated.id, 'role_deleted', session)
    }

    return getAdminAccount(role, updated.id, adminUser, session)
  })

  return { account }
}

export async function restoreAdminAccountRole(role, id, body = {}, adminUser = {}) {
  assertAccountRole(role)
  ensure(typeof id === 'string' && isObjectIdOrHexString(id.trim()), 404, 'Không tìm thấy tài khoản.')
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ form: 'Dữ liệu khôi phục không hợp lệ.' })
  }

  const version = parseVersion(body.version)
  const note = requiredText(body.reason, 'reason', 1000)
  const targetId = id.trim()

  const account = await transaction(async (session) => {
    const target = await User.findById(targetId).select('-passwordHash -resetDigest -resetExpires').session(session)
    ensure(target, 404, 'Không tìm thấy tài khoản.')
    ensure(target.role !== 'admin', 403, 'Chỉ xử lý tài khoản Client.')
    ensure(assignedRolesOf(target).includes(role), 404, 'Tài khoản không có vai trò này.')

    if (!hasDeletedRole(target, role)) {
      throw new HttpError(409, 'ROLE_NOT_DELETED', 'Vai trò này chưa bị xóa mềm.')
    }
    if (target.sessionVersion !== version) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Tài khoản đã được cập nhật ở nơi khác. Hãy tải lại dữ liệu mới nhất.')
    }

    const before = auditAccountSnapshot(target, role)
    const nextDeleted = (target.deletedRoles || []).filter((item) => item !== role)
    const nextDeletions = {
      ...(target.roleDeletions && typeof target.roleDeletions === 'object' ? target.roleDeletions : {}),
    }
    if (nextDeletions[role]) {
      nextDeletions[role] = {
        ...nextDeletions[role],
        restoredAt: new Date().toISOString(),
        restoredBy: String(adminUser.id),
        restoreReason: note,
      }
    }

    const updated = await User.findOneAndUpdate(
      { _id: target.id, sessionVersion: version },
      {
        $set: {
          deletedRoles: nextDeleted,
          roleDeletions: nextDeletions,
        },
        $inc: { sessionVersion: 1 },
      },
      { session, returnDocument: 'after', runValidators: true },
    )
    if (!updated) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'Tài khoản đã thay đổi đồng thời. Hãy tải lại.')
    }

    await recordAdminAudit(
      {
        actorId: adminUser.id,
        targetType: 'account',
        targetId: updated.id,
        action: 'restore_role',
        reason: note,
        before,
        after: auditAccountSnapshot(updated, role),
        referenceId: `${updated.id}:${role}`,
      },
      session,
    )

    if (role === 'tutor') {
      await scheduleRankRefresh(updated.id, 'role_restored', session)
    }

    return getAdminAccount(role, updated.id, adminUser, session)
  })

  const warnings = []
  if (account.accountStatus === 'disabled') {
    warnings.push('Toàn tài khoản hiện vẫn đang bị khóa (accountStatus: disabled); cần mở khóa riêng nếu đủ điều kiện.')
  }
  if (role === 'tutor' && account.tutorLocked) {
    warnings.push('Vai trò gia sư hiện vẫn đang bị khóa theo ngưỡng 4 vụ vi phạm UC10.')
  }

  return {
    account,
    warnings,
  }
}
