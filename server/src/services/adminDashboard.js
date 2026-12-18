import User from '../models/User.js'
import { validationError } from '../utils/httpError.js'
import { collection } from './domain.js'

export const DASHBOARD_TIMEZONE = 'Asia/Ho_Chi_Minh'
const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/
const DEFAULT_MONTHS = 12
const MAX_MONTHS = 24

const vnYearMonthFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: DASHBOARD_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
})

export function getVietnamYearMonth(date) {
  const parts = vnYearMonthFormatter.formatToParts(date)
  const year = Number(parts.find((part) => part.type === 'year').value)
  const month = Number(parts.find((part) => part.type === 'month').value)
  return { year, month }
}

export function formatYearMonth(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`
}

export function shiftYearMonth(year, month, delta) {
  const totalMonths = year * 12 + (month - 1) + delta
  const nextYear = Math.floor(totalMonths / 12)
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1
  return { year: nextYear, month: nextMonth }
}

export function monthStartUtc(year, month) {
  // Asia/Ho_Chi_Minh luôn cố định UTC+7 (không có DST).
  return new Date(Date.UTC(year, month - 1, 1, -7, 0, 0, 0))
}

function parseMonthString(value, key, fields) {
  if (typeof value !== 'string') {
    fields[key] = 'Tháng phải có định dạng YYYY-MM.'
    return null
  }
  const match = value.trim().match(MONTH_PATTERN)
  if (!match) {
    fields[key] = 'Tháng phải có định dạng YYYY-MM.'
    return null
  }
  return { year: Number(match[1]), month: Number(match[2]) }
}

export function buildMonthRange({ months, from, to, now = new Date() } = {}) {
  const fields = {}
  const hasFrom = from !== undefined && from !== ''
  const hasTo = to !== undefined && to !== ''

  let startYM
  let endYM

  if (hasFrom || hasTo) {
    if (!hasFrom || !hasTo) {
      fields[hasFrom ? 'to' : 'from'] = 'Cần chọn đủ cả tháng bắt đầu và tháng kết thúc.'
    } else {
      startYM = parseMonthString(from, 'from', fields)
      endYM = parseMonthString(to, 'to', fields)
      if (startYM && endYM) {
        const diff = (endYM.year - startYM.year) * 12 + (endYM.month - startYM.month) + 1
        if (diff < 1) {
          fields.to = 'Tháng kết thúc phải lớn hơn hoặc bằng tháng bắt đầu.'
        } else if (diff > MAX_MONTHS) {
          fields.to = `Khoảng thống kê tối đa ${MAX_MONTHS} tháng.`
        }
      }
    }
  } else {
    let count = DEFAULT_MONTHS
    if (months !== undefined && months !== '') {
      const text = String(months).trim()
      if (!/^\d+$/.test(text)) {
        fields.months = `Số tháng phải là số nguyên từ 1 đến ${MAX_MONTHS}.`
      } else {
        count = Number(text)
        if (!Number.isSafeInteger(count) || count < 1 || count > MAX_MONTHS) {
          fields.months = `Số tháng phải là số nguyên từ 1 đến ${MAX_MONTHS}.`
        }
      }
    }
    endYM = getVietnamYearMonth(now)
    startYM = shiftYearMonth(endYM.year, endYM.month, -(count - 1))
  }

  if (Object.keys(fields).length) throw validationError(fields)

  const monthCount = (endYM.year - startYM.year) * 12 + (endYM.month - startYM.month) + 1
  const keys = []
  for (let i = 0; i < monthCount; i += 1) {
    const ym = shiftYearMonth(startYM.year, startYM.month, i)
    keys.push(formatYearMonth(ym.year, ym.month))
  }

  const nextAfterEnd = shiftYearMonth(endYM.year, endYM.month, 1)
  return {
    keys,
    from: keys[0],
    to: keys.at(-1),
    months: keys.length,
    start: monthStartUtc(startYM.year, startYM.month),
    end: monthStartUtc(nextAfterEnd.year, nextAfterEnd.month),
  }
}

export function aggregateMonthlyRevenue(orders, rangeKeys) {
  const buckets = new Map()
  for (const key of rangeKeys) {
    const [year, month] = key.split('-')
    buckets.set(key, {
      month: key,
      label: `${month}/${year}`,
      amount: 0,
      orderCount: 0,
    })
  }

  const seen = new Set()
  let totalAmount = 0
  let totalOrders = 0

  for (const order of orders) {
    if (!order || order.status !== 'paid' || order.currency !== 'VND') continue
    if (!Number.isFinite(order.amount) || order.amount <= 0) continue

    const id = String(order._id ?? '')
    if (id && seen.has(id)) continue
    if (id) seen.add(id)

    const paidAt = order.updatedAt ?? order.createdAt
    if (!(paidAt instanceof Date) && typeof paidAt !== 'string' && typeof paidAt !== 'number') continue
    const date = paidAt instanceof Date ? paidAt : new Date(paidAt)
    if (Number.isNaN(date.getTime())) continue

    const { year, month } = getVietnamYearMonth(date)
    const bucket = buckets.get(formatYearMonth(year, month))
    if (!bucket) continue

    bucket.amount += order.amount
    bucket.orderCount += 1
    totalAmount += order.amount
    totalOrders += 1
  }

  return {
    series: [...buckets.values()],
    totalAmount,
    totalOrders,
    currency: 'VND',
  }
}

async function aggregateClientUsers() {
  const hasOtherProfile = { $ne: [{ $ifNull: ['$otherProfile', null] }, null] }
  const isParent = { $or: [{ $eq: ['$role', 'parent'] }, hasOtherProfile] }
  const isTutor = { $or: [{ $eq: ['$role', 'tutor'] }, hasOtherProfile] }
  const isActive = { $eq: ['$accountStatus', 'active'] }
  const isLockedTutor = { $gte: [{ $size: { $ifNull: ['$tutorIncidents', []] } }, 4] }

  const [row] = await User.aggregate([
    { $match: { role: { $ne: 'admin' } } },
    {
      $group: {
        _id: null,
        uniqueClients: { $sum: 1 },
        parentTotal: { $sum: { $cond: [isParent, 1, 0] } },
        parentActive: { $sum: { $cond: [{ $and: [isParent, isActive] }, 1, 0] } },
        parentDisabled: { $sum: { $cond: [{ $and: [isParent, { $not: [isActive] }] }, 1, 0] } },
        tutorTotal: { $sum: { $cond: [isTutor, 1, 0] } },
        tutorActive: { $sum: { $cond: [{ $and: [isTutor, isActive] }, 1, 0] } },
        tutorDisabled: { $sum: { $cond: [{ $and: [isTutor, { $not: [isActive] }] }, 1, 0] } },
        tutorLocked: { $sum: { $cond: [{ $and: [isTutor, isLockedTutor] }, 1, 0] } },
      },
    },
  ])

  return {
    uniqueClients: row?.uniqueClients ?? 0,
    parent: {
      total: row?.parentTotal ?? 0,
      active: row?.parentActive ?? 0,
      disabled: row?.parentDisabled ?? 0,
    },
    tutor: {
      total: row?.tutorTotal ?? 0,
      active: row?.tutorActive ?? 0,
      disabled: row?.tutorDisabled ?? 0,
      locked: row?.tutorLocked ?? 0,
    },
  }
}

function toTimestamp(value) {
  if (!value) return Number.MAX_SAFE_INTEGER
  const ms = new Date(value).getTime()
  return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms
}

export async function getAdminDashboard(query = {}, user = {}) {
  const range = buildMonthRange(query)
  const snapshotAt = new Date().toISOString()
  const perms = new Set(Array.isArray(user.adminPermissions) ? user.adminPermissions : [])

  const openCaseFilter = {
    $or: [
      { status: { $in: ['open', 'pending', 'in_review', 'pending_supplement'] } },
      { state: { $in: ['open', 'pending', 'in_review', 'pending_supplement'] } },
    ],
  }
  const pendingPaymentFilter = { status: { $in: ['review', 'reconciling'] } }
  const pendingRefundFilter = { status: { $in: ['pending', 'pending_execution'] } }

  const [
    users,
    pendingVerifications,
    openCases,
    pendingPosts,
    pendingPayments,
    pendingRefunds,
    confirmedInPeriod,
    activeClasses,
    endedInPeriod,
    confirmedCasesInPeriod,
    refundedTokensInPeriod,
  ] = await Promise.all([
    aggregateClientUsers(),
    collection('verification').countDocuments({ status: 'pending' }),
    collection('moderationCases').countDocuments(openCaseFilter),
    collection('posts').countDocuments({ status: 'pending' }),
    collection('payments').countDocuments(pendingPaymentFilter),
    collection('refundRequests').countDocuments(pendingRefundFilter),
    collection('teachingRecords').countDocuments({ confirmedAt: { $gte: range.start, $lt: range.end } }),
    collection('teachingRecords').countDocuments({ status: 'active' }),
    collection('teachingRecords').countDocuments({ status: 'ended', endedAt: { $gte: range.start, $lt: range.end } }),
    collection('moderationCases').countDocuments({
      decision: 'confirmed',
      $or: [
        { updatedAt: { $gte: range.start, $lt: range.end } },
        { updatedAt: null, decidedAt: { $gte: range.start, $lt: range.end } },
      ],
    }),
    collection('tokenLedger').countDocuments({ type: 'refund', createdAt: { $gte: range.start, $lt: range.end } }),
  ])

  const queueReads = []
  if (perms.has('verification')) {
    queueReads.push(
      collection('verification')
        .find({ status: 'pending' })
        .sort({ submittedAt: 1 })
        .limit(5)
        .toArray()
        .then((docs) => docs.map((doc) => ({
          id: String(doc._id),
          type: 'verification',
          typeLabel: 'Hồ sơ gia sư',
          title: doc.name || String(doc._id),
          status: 'Chờ duyệt',
          assignee: null,
          nextAction: 'Xét duyệt',
          createdAt: doc.submittedAt ?? doc.createdAt ?? null,
          to: '/admin/verifications',
        }))),
    )
  }
  if (perms.has('tokens')) {
    queueReads.push(
      collection('payments')
        .find(pendingPaymentFilter)
        .sort({ createdAt: 1 })
        .limit(5)
        .toArray()
        .then((docs) => docs.map((doc) => ({
          id: String(doc._id),
          type: 'payment',
          typeLabel: 'Đơn Token',
          title: String(doc._id),
          status: doc.status === 'review' ? 'Cần kiểm tra' : 'Chờ đối soát',
          assignee: null,
          nextAction: 'Đối soát',
          createdAt: doc.createdAt ?? doc.updatedAt ?? null,
          to: '/admin/tokens',
        }))),
    )
  }
  if (perms.has('cases')) {
    queueReads.push(
      collection('moderationCases')
        .find(openCaseFilter)
        .sort({ createdAt: 1 })
        .limit(5)
        .toArray()
        .then((docs) => docs.map((doc) => ({
          id: String(doc.incidentId ?? doc._id),
          type: 'case',
          typeLabel: 'Vụ việc',
          title: doc.primaryGroup || doc.category || String(doc._id),
          status: doc.status || doc.state || 'Mở',
          assignee: doc.assigneeId ?? null,
          nextAction: 'Xử lý vụ việc',
          createdAt: doc.createdAt ?? null,
          to: '/admin/cases',
        }))),
    )
  }
  if (perms.has('posts')) {
    queueReads.push(
      collection('posts')
        .find({ status: 'pending' })
        .sort({ createdAt: 1 })
        .limit(5)
        .toArray()
        .then((docs) => docs.map((doc) => ({
          id: String(doc._id),
          type: 'post',
          typeLabel: 'Bài đăng',
          title: doc.title || String(doc._id),
          status: 'Chờ duyệt',
          assignee: null,
          nextAction: 'Duyệt bài',
          createdAt: doc.createdAt ?? null,
          to: '/admin/posts',
        }))),
    )
  }
  if (perms.has('refunds')) {
    queueReads.push(
      collection('refundRequests')
        .find(pendingRefundFilter)
        .sort({ createdAt: 1 })
        .limit(5)
        .toArray()
        .then((docs) => docs.map((doc) => ({
          id: String(doc._id),
          type: 'refund',
          typeLabel: 'Bồi hoàn',
          title: doc.connectionId || String(doc._id),
          status: doc.status || 'Chờ xử lý',
          assignee: null,
          nextAction: 'Xem xét hoàn',
          createdAt: doc.createdAt ?? null,
          to: '/admin/refunds',
        }))),
    )
  }

  const queueGroups = await Promise.all(queueReads)
  const queues = queueGroups
    .flat()
    .sort((a, b) => toTimestamp(a.createdAt) - toTimestamp(b.createdAt))
    .slice(0, 15)

  let revenue
  if (perms.has('tokens')) {
    const paidOrders = await collection('payments')
      .find({
        status: 'paid',
        $or: [
          { updatedAt: { $gte: range.start, $lt: range.end } },
          { updatedAt: null, createdAt: { $gte: range.start, $lt: range.end } },
        ],
      })
      .toArray()
    revenue = {
      restricted: false,
      ...aggregateMonthlyRevenue(paidOrders, range.keys),
      integrationStatus: {
        reconciliationConfigured: false,
        message: 'Chưa cấu hình cổng đối soát VietQR tự động. Doanh thu chỉ tính các đơn đã xác thực (paid) trong hệ thống.',
      },
    }
  } else {
    revenue = {
      restricted: true,
      requiredPermission: 'tokens',
    }
  }

  return {
    snapshotAt,
    range: {
      from: range.from,
      to: range.to,
      months: range.months,
      timezone: DASHBOARD_TIMEZONE,
    },
    users,
    counters: {
      pendingVerifications,
      openCases,
      pendingPosts,
      pendingPayments,
      pendingRefunds,
    },
    revenue,
    queues,
    quality: {
      confirmedInPeriod,
      activeClasses,
      endedInPeriod,
      confirmedCasesInPeriod,
      refundedTokensInPeriod,
    },
  }
}
