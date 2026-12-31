import { classifyPublicComment } from './commentModeration.js'
import { scoringCases } from './incidents.js'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { formatYearMonth, getVietnamYearMonth } from './adminDashboard.js'
import { collection, ensure, transaction } from './domain.js'

export const CRITERIA_KEYS = Object.freeze(['clarity', 'preparation', 'commitment', 'support', 'progress'])
export const RANKING_POLICY_VERSION = 'v2'
export const DEFAULT_PRIORITY_SCORE = 68

const ONE_DAY_MS = 24 * 60 * 60 * 1000
const NINETY_DAYS_MS = 90 * ONE_DAY_MS
const LEASE_DURATION_MS = 30 * 1000

function toValidDate(value) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function tierForPriorityScore(priorityScore) {
  const p = Number(priorityScore)
  if (!Number.isFinite(p)) return 'D'
  if (p >= 90) return 'A'
  if (p >= 80) return 'B'
  if (p >= 70) return 'C'
  if (p >= 60) return 'D'
  return 'E'
}

export function scoreReviewPayload(input = {}) {
  const answers = input?.answers
  if (
    (!answers || typeof answers !== 'object' || Array.isArray(answers))
    && Number.isInteger(input?.stars)
    && input.stars >= 1
    && input.stars <= 5
  ) {
    return {
      status: 'SCORED',
      scoreUnits: 60 * input.stars,
      rating: input.stars,
      scoredCount: 0,
      legacy: true,
    }
  }

  const noLesson = input?.noLesson === true
  let scoredCount = 0
  let sum = 0

  if (answers && typeof answers === 'object' && !Array.isArray(answers)) {
    for (const key of CRITERIA_KEYS) {
      const value = answers[key]
      if (Number.isInteger(value) && value >= 1 && value <= 5) {
        scoredCount += 1
        sum += value
      }
    }
  }

  if (noLesson || scoredCount < 3) {
    return {
      status: 'FEEDBACK_ONLY',
      scoreUnits: null,
      rating: null,
      scoredCount,
      legacy: false,
    }
  }

  const scoreUnits = Math.round((60 * sum) / scoredCount)
  return {
    status: 'SCORED',
    scoreUnits,
    rating: scoreUnits / 60,
    scoredCount,
    legacy: false,
  }
}

function effectivePeriodTimestamp(doc) {
  const d = toValidDate(doc?.periodEnd) ?? toValidDate(doc?.submittedAt) ?? toValidDate(doc?.createdAt)
  return d ? d.getTime() : 0
}

function submittedTimestamp(doc) {
  const d = toValidDate(doc?.submittedAt) ?? toValidDate(doc?.createdAt)
  return d ? d.getTime() : 0
}

function isNewerReview(candidate, currentBest) {
  if (!currentBest) return true

  const sameTeaching = candidate.teachingId && currentBest.teachingId
    && String(candidate.teachingId) === String(currentBest.teachingId)
  const candFinal = candidate.periodKey === 'FINAL'
  const bestFinal = currentBest.periodKey === 'FINAL'

  if (sameTeaching && candFinal !== bestFinal) {
    return candFinal
  }

  const candPeriodMs = effectivePeriodTimestamp(candidate)
  const bestPeriodMs = effectivePeriodTimestamp(currentBest)
  if (candPeriodMs !== bestPeriodMs) {
    return candPeriodMs > bestPeriodMs
  }

  if (candFinal !== bestFinal) {
    return candFinal
  }

  const candSubMs = submittedTimestamp(candidate)
  const bestSubMs = submittedTimestamp(currentBest)
  if (candSubMs !== bestSubMs) {
    return candSubMs > bestSubMs
  }

  return String(candidate._id || '') > String(currentBest._id || '')
}

export function selectRepresentativeReviews(reviews = []) {
  const bestByParent = new Map()
  for (const doc of reviews) {
    if (!doc || doc.removed || doc.status !== 'SCORED' || !Number.isSafeInteger(doc.scoreUnits)) {
      continue
    }
    const parentId = String(doc.parentId || '')
    if (!parentId) continue
    const current = bestByParent.get(parentId) ?? null
    if (isNewerReview(doc, current)) {
      bestByParent.set(parentId, doc)
    }
  }
  return Array.from(bestByParent.values())
}

export function computeCriteriaSummary(representativeReviews = []) {
  const totals = new Map(CRITERIA_KEYS.map((code) => [code, { sum: 0, count: 0 }]))

  for (const review of representativeReviews) {
    const answers = review?.answers
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) continue
    for (const code of CRITERIA_KEYS) {
      const value = answers[code]
      if (Number.isInteger(value) && value >= 1 && value <= 5) {
        const bucket = totals.get(code)
        bucket.sum += value
        bucket.count += 1
      }
    }
  }

  return CRITERIA_KEYS.map((code) => {
    const { sum, count } = totals.get(code)
    return {
      code,
      sum,
      count,
      avg: count > 0 ? sum / count : null,
    }
  })
}

export function computeTutorPenalties(cases = [], asOfDate = new Date()) {
  const asOfMs = asOfDate.getTime()
  const byIncident = new Map()

  for (const doc of scoringCases(cases, 'tutor', asOfDate)) {
    if (!doc || doc.subjectRole === 'parent' || doc.decision !== 'confirmed') continue
    const incidentId = String(doc.incidentId ?? doc._id)
    const penaltyPoints = Number(doc.penaltyPoints) || 0
    const durationDays = Number(doc.durationDays) || 0
    const eff = toValidDate(doc.effectiveAt) ?? toValidDate(doc.decidedAt) ?? toValidDate(doc.createdAt)
    const dec = toValidDate(doc.decidedAt) ?? eff
    const exp = toValidDate(doc.expiresAt) ?? (eff ? new Date(eff.getTime() + durationDays * ONE_DAY_MS) : null)

    const existing = byIncident.get(incidentId)
    if (!existing) {
      byIncident.set(incidentId, {
        incidentId,
        penaltyPoints,
        durationDays,
        effectiveAt: eff,
        decidedAt: dec,
        expiresAt: exp,
        countsTowardK: Boolean(doc.countsTowardK),
      })
    } else {
      existing.penaltyPoints = Math.max(existing.penaltyPoints, penaltyPoints)
      existing.durationDays = Math.max(existing.durationDays, durationDays)
      existing.countsTowardK = existing.countsTowardK || Boolean(doc.countsTowardK)
      if (eff && (!existing.effectiveAt || eff.getTime() < existing.effectiveAt.getTime())) {
        existing.effectiveAt = eff
      }
      if (dec && (!existing.decidedAt || dec.getTime() < existing.decidedAt.getTime())) {
        existing.decidedAt = dec
      }
      if (exp && (!existing.expiresAt || exp.getTime() > existing.expiresAt.getTime())) {
        existing.expiresAt = exp
      }
    }
  }

  let basePenalty = 0
  let kCount = 0
  let nextRecalcMs = null
  const activePenalties = []

  const considerRecalc = (ms) => {
    if (Number.isFinite(ms) && ms > asOfMs && (nextRecalcMs === null || ms < nextRecalcMs)) {
      nextRecalcMs = ms
    }
  }

  for (const incident of byIncident.values()) {
    const effMs = incident.effectiveAt ? incident.effectiveAt.getTime() : 0
    const expMs = incident.expiresAt ? incident.expiresAt.getTime() : 0
    if (incident.penaltyPoints > 0 && effMs <= asOfMs && expMs > asOfMs) {
      basePenalty += incident.penaltyPoints
      activePenalties.push({
        incidentId: incident.incidentId,
        penaltyPoints: incident.penaltyPoints,
        effectiveAt: incident.effectiveAt,
        expiresAt: incident.expiresAt,
        countsTowardK: incident.countsTowardK,
      })
      considerRecalc(expMs)
    }

    if (incident.countsTowardK) {
      const kAnchorMs = (incident.effectiveAt ?? incident.decidedAt)?.getTime() ?? 0
      if (kAnchorMs > 0 && kAnchorMs <= asOfMs && kAnchorMs + NINETY_DAYS_MS > asOfMs) {
        kCount += 1
        considerRecalc(kAnchorMs + NINETY_DAYS_MS)
      }
    }
  }

  const surcharge = kCount < 2 ? 0 : kCount === 2 ? 5 : 10
  const penaltyPoints = basePenalty + surcharge

  return {
    D: penaltyPoints,
    penaltyPoints,
    basePenalty,
    K: kCount,
    surcharge,
    confirmedCount: byIncident.size,
    activePenalties,
    nextRecalcAt: nextRecalcMs !== null ? new Date(nextRecalcMs) : null,
  }
}

export function computeTutorStatsFromData({
  tutorId,
  reviews = [],
  teachingRecords = [],
  tokenLedger = [],
  moderationCases = [],
  asOf = new Date(),
  sourceVersion = 0,
}) {
  const asOfDate = toValidDate(asOf) ?? new Date()

  const refundedRefs = new Set()
  let purchasedTokens = 0
  for (const entry of tokenLedger) {
    if (!entry) continue
    if (entry.type === 'refund' && entry.reference) {
      refundedRefs.add(String(entry.reference))
    } else if (entry.type === 'purchase') {
      const qty = Number(entry?.delta?.purchased ?? entry?.delta?.available ?? 2)
      if (Number.isFinite(qty) && qty > 0) purchasedTokens += qty
    } else if (entry.type === 'purchase_reversal') {
      const qty = Math.abs(Number(entry?.delta?.purchased ?? entry?.quantity ?? 2))
      if (Number.isFinite(qty) && qty > 0) purchasedTokens -= qty
    }
  }
  const T = Math.max(0, purchasedTokens)

  const distinctParents = new Set()
  const activeMonths = new Set()

  const recordMonth = (dateVal) => {
    const d = toValidDate(dateVal)
    if (!d) return
    const { year, month } = getVietnamYearMonth(d)
    activeMonths.add(formatYearMonth(year, month))
  }

  for (const record of teachingRecords) {
    if (!record || record.fraud === true || record.invalidated === true) continue
    const ref = String(record.connectionId ?? record._id ?? '')
    if (ref && refundedRefs.has(ref)) continue
    if (record.parentId) distinctParents.add(String(record.parentId))
    recordMonth(record.confirmedAt ?? record.createdAt)
  }

  for (const review of reviews) {
    if (!review || review.removed || review.status !== 'SCORED' || !Number.isSafeInteger(review.scoreUnits)) {
      continue
    }
    recordMonth(review.submittedAt ?? review.periodEnd ?? review.createdAt)
  }

  const representativeReviews = selectRepresentativeReviews(reviews)
  const N = representativeReviews.length
  const sumUnits = representativeReviews.reduce((acc, doc) => acc + doc.scoreUnits, 0)
  const S = sumUnits / 60
  const G = representativeReviews.filter((doc) => doc.scoreUnits >= 240).length

  const H = distinctParents.size
  const M = activeMonths.size

  const Q = (S + 20) / (N + 5)
  const B =
    6 * Math.min(H / 12, 1)
    + 4 * Math.min(G / 10, 1)
    + 3 * Math.min(M / 12, 1)
    + 2 * Math.min(T / 20, 1)

  const penalties = computeTutorPenalties(moderationCases, asOfDate)
  const D = penalties.penaltyPoints

  const P = Math.max(0, Math.min(100, 17 * Q + B - D))
  const tier = tierForPriorityScore(P)
  const ratingAvg = N > 0 ? S / N : null
  const positiveRate = N > 0 ? (100 * G) / N : null
  const criteriaSummary = computeCriteriaSummary(representativeReviews)

  return {
    _id: String(tutorId),
    tutorId: String(tutorId),
    S,
    N,
    G,
    H,
    M,
    T,
    Q,
    B,
    D,
    K: penalties.K,
    P,
    penaltyPoints: D,
    basePenalty: penalties.basePenalty,
    surcharge: penalties.surcharge,
    confirmedCount: penalties.confirmedCount,
    activePenalties: penalties.activePenalties,
    ratingAvg,
    ratingCount: N,
    positiveRate,
    priorityScore: P,
    tier,
    criteriaSummary,
    policyVersion: RANKING_POLICY_VERSION,
    sourceVersion,
    computedAt: asOfDate,
    nextRecalcAt: penalties.nextRecalcAt,
  }
}

export function computeParentStatsFromData({ parentId, moderationCases = [], asOf = new Date() }) {
  const asOfDate = toValidDate(asOf) ?? new Date()
  const asOfMs = asOfDate.getTime()
  const byIncident = new Map()

  for (const doc of scoringCases(moderationCases, 'parent', asOfDate)) {
    if (!doc || doc.subjectRole !== 'parent' || doc.decision !== 'confirmed') continue
    const incidentId = String(doc.incidentId ?? doc._id)
    const penaltyPoints = Number(doc.penaltyPoints) || 0
    const durationDays = Number(doc.durationDays) || 0
    const eff = toValidDate(doc.effectiveAt) ?? toValidDate(doc.decidedAt) ?? toValidDate(doc.createdAt)
    const exp = toValidDate(doc.expiresAt) ?? (eff ? new Date(eff.getTime() + durationDays * ONE_DAY_MS) : null)

    const existing = byIncident.get(incidentId)
    if (!existing) {
      byIncident.set(incidentId, { penaltyPoints, effectiveAt: eff, expiresAt: exp })
    } else {
      existing.penaltyPoints = Math.max(existing.penaltyPoints, penaltyPoints)
      if (eff && (!existing.effectiveAt || eff.getTime() < existing.effectiveAt.getTime())) {
        existing.effectiveAt = eff
      }
      if (exp && (!existing.expiresAt || exp.getTime() > existing.expiresAt.getTime())) {
        existing.expiresAt = exp
      }
    }
  }

  let penaltyPoints = 0
  let nextRecalcMs = null
  for (const incident of byIncident.values()) {
    const effMs = incident.effectiveAt ? incident.effectiveAt.getTime() : 0
    const expMs = incident.expiresAt ? incident.expiresAt.getTime() : 0
    if (incident.penaltyPoints > 0 && effMs <= asOfMs && expMs > asOfMs) {
      penaltyPoints += incident.penaltyPoints
      if (nextRecalcMs === null || expMs < nextRecalcMs) {
        nextRecalcMs = expMs
      }
    }
  }

  const C = Math.max(0, 100 - penaltyPoints)
  return {
    _id: String(parentId),
    parentId: String(parentId),
    C,
    penaltyPoints,
    confirmedCount: byIncident.size,
    requiresPostModeration: C < 80,
    policyVersion: RANKING_POLICY_VERSION,
    computedAt: asOfDate,
    nextRecalcAt: nextRecalcMs !== null ? new Date(nextRecalcMs) : null,
  }
}

export async function ingestFinalReviewInputs(tutorId, session = null) {
  const id = String(tutorId)
  const opts = session ? { session } : undefined
  const inputs = await collection('finalReviewInputs').find({ tutorId: id }, opts).toArray()
  let inserted = 0

  for (const doc of inputs) {
    const teachingId = String(doc.teachingId ?? doc._id)
    const parentId = String(doc.parentId || '')
    if (!parentId) continue
    const reviewId = `${teachingId}:${parentId}:FINAL`
    const existing = await collection('reviews').findOne({ _id: reviewId }, opts)
    if (existing) continue

    const scored = scoreReviewPayload(doc)
    await collection('reviews').insertOne(
      {
        _id: reviewId,
        schemaVersion: 2,
        formVersion: doc.formVersion || 'criteria-v2',
        teachingId,
        parentId,
        tutorId: id,
        periodKey: 'FINAL',
        periodEnd: doc.submittedAt ?? new Date(),
        answers: doc.answers ?? null,
        comment: doc.comment || '',
        explanation: doc.explanation || '',
        noLesson: doc.noLesson === true,
        shareComment: Boolean(doc.shareComment),
        commentModerationStatus: doc.shareComment ? classifyPublicComment(doc.comment).status : 'private',
        commentModerationReason: doc.shareComment ? classifyPublicComment(doc.comment).reason : '',
        moderationFlags: doc.shareComment ? classifyPublicComment(doc.comment).reason : '',
        scoreUnits: scored.scoreUnits,
        status: scored.status,
        removed: false,
        submittedAt: doc.submittedAt ?? new Date(),
        createdAt: doc.submittedAt ?? new Date(),
      },
      opts,
    )
    inserted += 1
  }

  if (inserted) await refreshTutorRating(id, session)
  return inserted
}

// Rating is always current; this does not enable or modify the ranking policy.
export async function refreshTutorRating(tutorId, session = null) {
  const options = session ? { session } : {}
  const reviews = await collection('reviews').find({ tutorId: String(tutorId) }, options).toArray()
  const representative = selectRepresentativeReviews(reviews)
  const N = representative.length
  const S = representative.reduce((sum, row) => sum + row.scoreUnits, 0) / 60
  const G = representative.filter(row => row.scoreUnits >= 240).length
  await collection('tutorStats').updateOne({ _id: String(tutorId) }, { $set: {
    N, S, G, ratingCount: N, ratingAvg: N ? S / N : null, positiveRate: N ? 100 * G / N : null,
    criteriaSummary: computeCriteriaSummary(representative), ratingComputedAt: new Date(),
  } }, { upsert: true, ...options })
}

export async function recalculateTutorStats(
  tutorId,
  { trigger = 'manual', asOf = new Date(), expectedRevision = null, claimedJob } = {},
) {
  const id = String(tutorId)
  const asOfDate = toValidDate(asOf) ?? new Date()

  return transaction(async (session) => {
    const job = await collection('rankingJobs').findOne({ _id: claimedJob?._id ?? `tutor:${id}` }, { session })
    if ((claimedJob && job?.leaseUntil?.getTime() !== claimedJob.leaseUntil.getTime())
      || (expectedRevision !== null && job?.revision !== expectedRevision)) {
      return {
        skipped: true,
        reason: 'stale_revision',
        currentRevision: job.revision ?? 0,
      }
    }

    await ingestFinalReviewInputs(id, session)
    const reviews = await collection('reviews').find({ tutorId: id }, { session }).toArray()
    const teachingRecords = await collection('teachingRecords').find({ tutorId: id }, { session }).toArray()
    const tokenLedger = await collection('tokenLedger').find({ tutorId: id }, { session }).toArray()
    const moderationCases = await collection('moderationCases')
      .find({ subjectAccountId: id, subjectRole: { $ne: 'parent' } }, { session })
      .toArray()
    const prevStats = await collection('tutorStats').findOne({ _id: id }, { session })

    const expired = job?.nextRecalcAt && job.nextRecalcAt <= asOfDate
    const currentRev = (job?.revision ?? 0) + (expired && job.processedRevision === job.revision ? 1 : 0)
    const nextStats = computeTutorStatsFromData({
      tutorId: id,
      reviews,
      teachingRecords,
      tokenLedger,
      moderationCases,
      asOf: asOfDate,
      sourceVersion: currentRev,
    })

    await collection('tutorStats').replaceOne({ _id: id }, nextStats, { upsert: true, session })

    const lastHistory = await collection('rankingHistory')
      .find({ tutorId: id }, { session })
      .sort({ revision: -1 })
      .limit(1)
      .toArray()
    const lastRev = lastHistory[0]?.revision ?? 0
    const scoreChanged = !prevStats || prevStats.priorityScore !== nextStats.priorityScore
    const historyRev = currentRev > lastRev
      ? currentRev
      : (scoreChanged ? lastRev + 1 : 0)

    if (historyRev > 0) {
      await collection('rankingHistory').updateOne(
        { _id: `${id}:${historyRev}` },
        {
          $setOnInsert: {
            tutorId: id,
            revision: historyRev,
            policyVersion: RANKING_POLICY_VERSION,
            trigger,
            oldScore: prevStats?.priorityScore ?? DEFAULT_PRIORITY_SCORE,
            newScore: nextStats.priorityScore,
            oldTier: prevStats?.tier ?? tierForPriorityScore(prevStats?.priorityScore ?? DEFAULT_PRIORITY_SCORE),
            newTier: nextStats.tier,
            changedAt: asOfDate,
          },
        },
        { upsert: true, session },
      )
    }

    if (job) {
      await collection('rankingJobs').updateOne(
        { _id: job._id },
        {
          $set: {
            revision: currentRev,
            processedRevision: currentRev,
            processedAt: asOfDate,
            leaseUntil: null,
            nextRecalcAt: nextStats.nextRecalcAt,
            lastError: null,
          },
        },
        { session },
      )
    }

    return {
      skipped: false,
      stats: nextStats,
    }
  })
}

export async function recalculateParentStats(parentId, { asOf = new Date() } = {}) {
  const id = String(parentId)
  const asOfDate = toValidDate(asOf) ?? new Date()

  return transaction(async (session) => {
    const cases = await collection('moderationCases')
      .find({ subjectAccountId: id, subjectRole: 'parent' }, { session })
      .toArray()
    const stats = computeParentStatsFromData({ parentId: id, moderationCases: cases, asOf: asOfDate })
    await collection('parentStats').replaceOne({ _id: id }, stats, { upsert: true, session })
    return stats
  })
}

export async function processPendingRankingJobs({ limit = 20, asOf = new Date() } = {}) {
  const asOfDate = toValidDate(asOf) ?? new Date()
  const due = {
    $and: [
      { $or: [{ subjectRole: 'tutor' }, { subjectRole: { $exists: false } }] },
      { $or: [{ leaseUntil: null }, { leaseUntil: { $lte: asOfDate } }] },
      { $or: [{ dueAt: null }, { dueAt: { $lte: asOfDate } }] },
      { $or: [
        { processedRevision: { $exists: false } },
        { $expr: { $gt: ['$revision', '$processedRevision'] } },
        { nextRecalcAt: { $lte: asOfDate } },
      ] },
    ],
  }
  const dueJobs = await collection('rankingJobs')
    .find(due)
    .sort({ dueAt: 1, _id: 1 })
    .limit(limit)
    .toArray()

  const results = []
  let processed = 0
  let skipped = 0
  let failed = 0

  for (const job of dueJobs) {
    const tutorId = String(job.accountId || String(job._id).replace(/^tutor:/, ''))
    const leaseUntil = new Date(asOfDate.getTime() + LEASE_DURATION_MS)
    const claimed = await collection('rankingJobs').findOneAndUpdate(
      {
        ...due,
        _id: job._id,
        revision: job.revision ?? null,
      },
      { $set: { leaseUntil } },
      { returnDocument: 'after' },
    )
    if (!claimed) {
      skipped += 1
      results.push({ tutorId, status: 'skipped', reason: 'lease_conflict' })
      continue
    }

    try {
      const res = await recalculateTutorStats(tutorId, {
        trigger: job.reason || 'job',
        asOf: asOfDate,
        expectedRevision: claimed.revision,
        claimedJob: claimed,
      })
      if (res.skipped) {
        skipped += 1
        results.push({ tutorId, status: 'skipped', reason: res.reason })
      } else {
        processed += 1
        results.push({ tutorId, status: 'processed', priorityScore: res.stats.priorityScore })
      }
    } catch (error) {
      failed += 1
      await collection('rankingJobs').updateOne(
        { _id: job._id, leaseUntil, revision: claimed.revision ?? null },
        {
          $inc: { attempts: 1 },
          $set: {
            leaseUntil: null,
            dueAt: new Date(asOfDate.getTime() + LEASE_DURATION_MS),
            lastError: error?.message || 'Ranking calculation error',
          },
        },
      )
      results.push({ tutorId, status: 'failed', error: error?.message || 'Error' })
    }
  }

  return { processed, skipped, failed, results }
}

export async function getTutorRankingView(tutorId, { includeHistory = true, requireUser = false, autoRefresh = false } = {}) {
  const id = String(tutorId || '').trim()
  if (requireUser) {
    ensure(isObjectIdOrHexString(id), 404, 'Không tìm thấy gia sư.')
    const user = await User.findById(id).select('_id role').lean()
    ensure(user && user.role !== 'admin', 404, 'Không tìm thấy tài khoản gia sư.')
  }

  const now = new Date()
  const [existingStats, job, finalCount, reviewFinalCount] = await Promise.all([
    collection('tutorStats').findOne({ _id: id }),
    collection('rankingJobs').findOne({ _id: `tutor:${id}` }),
    collection('finalReviewInputs').countDocuments({ tutorId: id }),
    collection('reviews').countDocuments({ tutorId: id, periodKey: 'FINAL' }),
  ])

  const jobDue = Boolean(
    job && (
      (job.processedRevision ?? 0) < (job.revision ?? 0)
      || (job.nextRecalcAt && new Date(job.nextRecalcAt).getTime() <= now.getTime())
    ),
  )
  const needsRecalc = !existingStats
    || jobDue
    || (existingStats.nextRecalcAt && new Date(existingStats.nextRecalcAt).getTime() <= now.getTime())
    || finalCount > reviewFinalCount

  let stats = existingStats
  if (needsRecalc && autoRefresh) {
    const res = await recalculateTutorStats(id, { trigger: 'on_demand', asOf: now })
    stats = res.stats
  }

  const history = includeHistory
    ? await collection('rankingHistory')
        .find({ tutorId: id })
        .sort({ revision: -1, changedAt: -1 })
        .limit(30)
        .toArray()
    : []

  return {
    stats,
    history,
    pendingRefresh: Boolean(needsRecalc && !autoRefresh),
  }
}
