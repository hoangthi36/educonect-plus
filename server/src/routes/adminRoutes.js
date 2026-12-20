import { saveQuestion } from '../services/helpdesk.js'
import { randomUUID } from 'node:crypto'
import { isObjectIdOrHexString } from 'mongoose'
import { requirePermission } from '../middleware/auth.js'
import { rolesOf } from '../utils/safeUser.js'
import { normalizeEmail } from '../utils/validation.js'
import { collection, ensure, requiredText, transaction, scheduleRankRefresh } from '../services/domain.js'
import { Router } from 'express'
import User from '../models/User.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { listAdminAudit } from '../services/adminAudit.js'
import {
  createAdminAccount,
  getAdminAccount,
  listAdminAccounts,
  restoreAdminAccountRole,
  softDeleteAdminAccountRole,
  updateAdminAccount,
} from '../services/adminAccounts.js'
import { getAdminDashboard, getAdminQueueBadges } from '../services/adminDashboard.js'
import {
  createAdminPost,
  getAdminPost,
  listAdminPosts,
  restoreAdminPost,
  retryAdminPostImageOcr,
  reviewAdminPostImage,
  softDeleteAdminPost,
  updateAdminPost,
} from '../services/adminPosts.js'
import {
  createDraftPolicy,
  getReportPolicy,
  listReportPolicies,
  publishReportPolicy,
  retireReportPolicy,
  updateDraftPolicy,
} from '../services/reportPolicies.js'
import {
  assignAdminCase,
  createAdminCase,
  decideAdminCase,
  getAdminCase,
  listAdminCases,
  mergeDuplicateCase,
  previewCaseImpact,
  requestCaseSupplement,
  reverseAdminCase,
} from '../services/adminCases.js'
import {
  approveRefundRequest,
  createRefundRequest,
  executeRefundRequest,
  getAdminRefund,
  listAdminRefunds,
  rejectRefundRequest,
} from '../services/adminRefunds.js'
import {
  claimAdminVerification,
  decideAdminVerification,
  getAdminVerification,
  listAdminVerifications,
  unclaimAdminVerification,
} from '../services/adminVerifications.js'
import { getAdminConnection, listAdminConnections } from '../services/adminConnections.js'
import { listAdminLedger, listAdminPayments } from '../services/adminTokens.js'
import { confirmManualPayment } from '../services/payments.js'
import { getTutorRankingView, recalculateTutorStats } from '../services/ranking.js'
import { listAdminReviews, moderateAdminReview } from '../services/reviews.js'
import {
  assignAdminSupportTicket,
  createAdminSupportTicket,
  escalateAdminSupportTicket,
  getAdminSupportTicket,
  listAdminSupportTickets,
  replyAdminSupportTicket,
} from '../services/adminSupport.js'

export function createAdminRouter(protect, { postOcrAdapter = null } = {}) {
  const router = Router()

  router.use(requireAuth, requireRole('admin'))

  router.get('/summary', asyncHandler(async (_req, res) => {
    const counts = await User.aggregate([
      { $group: { _id: '$role', count: { $sum: 1 }, dual: { $sum: { $cond: ['$otherProfile', 1, 0] } } } },
    ])
    const byRole = Object.fromEntries(counts.map((item) => [item._id, item.count]))
    res.json({
      users: {
        total: counts.reduce((total, item) => total + item.count, 0),
        parent: (byRole.parent ?? 0) + (counts.find(row => row._id === 'tutor')?.dual ?? 0),
        tutor: (byRole.tutor ?? 0) + (counts.find(row => row._id === 'parent')?.dual ?? 0),
        admin: byRole.admin ?? 0,
      },
    })
  }))

  router.get('/dashboard', asyncHandler(async (req, res) => {
    res.json(await getAdminDashboard(req.query, req.authUser))
  }))

  router.get('/badges', asyncHandler(async (req, res) => {
    res.json(await getAdminQueueBadges(req.authUser))
  }))

  const accounts = requirePermission('accounts')
  router.get('/accounts', accounts, async (req, res) => {
    const query = requiredText(req.query.q, 'q', 254)
    const filter = { role: { $ne: 'admin' }, $or: [{ emailNormalized: normalizeEmail(query) }, { name: query }] }
    if (isObjectIdOrHexString(query)) filter.$or.push({ _id: query })
    const users = await User.find(filter).limit(50)
    const history = await collection('accountDecisions').find({ accountId: { $in: users.map(u => u.id) } })
      .sort({ createdAt: -1 }).toArray()
    res.json({ items: users.map(user => ({
      id: user.id, name: user.name, roles: rolesOf(user), status: user.accountStatus,
      version: user.sessionVersion, incidents: user.tutorIncidents.length,
      history: history.filter(d => d.accountId === user.id),
    })) })
  })
  router.post('/accounts/:id/status', accounts, protect, async (req, res) => {
    const { status, version, reason } = req.body ?? {}
    const id = req.params.id
    ensure(isObjectIdOrHexString(id) && ['active','disabled'].includes(status) && Number.isSafeInteger(version), 400)
    const note = requiredText(reason, 'reason')
    const result = await transaction(async session => {
      const target = await User.findById(id).session(session)
      ensure(target && target.role !== 'admin', 403, 'Chỉ xử lý tài khoản Client.')
      ensure(target.sessionVersion === version && target.accountStatus !== status)
      target.accountStatus = status
      target.sessionVersion++
      await target.save({ session })
      await collection('accountDecisions').insertOne({ _id: randomUUID(), accountId: target.id,
        actorId: req.authUser.id, status, reason: note, createdAt: new Date(), version: target.sessionVersion }, { session })
      if (rolesOf(target).includes('tutor')) await scheduleRankRefresh(target.id, 'account', session)
      return { status, version: target.sessionVersion }
    })
    res.json(result)
  })

  for (const [segment, accountRole] of [['parents', 'parent'], ['tutors', 'tutor']]) {
    router.get(`/${segment}`, accounts, asyncHandler(async (req, res) => {
      res.json(await listAdminAccounts(accountRole, req.query, req.authUser))
    }))
    router.get(`/${segment}/:id`, accounts, asyncHandler(async (req, res) => {
      res.json({ account: await getAdminAccount(accountRole, req.params.id, req.authUser) })
    }))
    router.post(`/${segment}`, accounts, protect, asyncHandler(async (req, res) => {
      res.status(201).json(await createAdminAccount(accountRole, req.body, req.authUser))
    }))
    router.patch(`/${segment}/:id`, accounts, protect, asyncHandler(async (req, res) => {
      res.json(await updateAdminAccount(accountRole, req.params.id, req.body, req.authUser))
    }))
    router.delete(`/${segment}/:id`, accounts, protect, asyncHandler(async (req, res) => {
      res.json(await softDeleteAdminAccountRole(accountRole, req.params.id, req.body, req.authUser))
    }))
    router.post(`/${segment}/:id/restore`, accounts, protect, asyncHandler(async (req, res) => {
      res.json(await restoreAdminAccountRole(accountRole, req.params.id, req.body, req.authUser))
    }))
  }

  router.get('/tutors/:id/ranking', accounts, asyncHandler(async (req, res) => {
    res.json(await getTutorRankingView(req.params.id, { includeHistory: true, requireUser: true }))
  }))
  router.post('/tutors/:id/recalculate-ranking', accounts, protect, asyncHandler(async (req, res) => {
    const targetId = String(req.params.id || '').trim()
    ensure(isObjectIdOrHexString(targetId), 404, 'Không tìm thấy gia sư.')
    const target = await User.findById(targetId).select('_id role').lean()
    ensure(target && target.role !== 'admin', 404, 'Không tìm thấy tài khoản gia sư.')
    res.json(await recalculateTutorStats(targetId, { trigger: 'admin_manual' }))
  }))

  const posts = requirePermission('posts')
  router.get('/posts', posts, asyncHandler(async (req, res) => {
    res.json(await listAdminPosts(req.query))
  }))
  router.get('/posts/:id', posts, asyncHandler(async (req, res) => {
    res.json({ post: await getAdminPost(req.params.id) })
  }))
  router.post('/posts', posts, protect, asyncHandler(async (req, res) => {
    res.status(201).json({ post: await createAdminPost(req.body, req.authUser) })
  }))
  router.patch('/posts/:id', posts, protect, asyncHandler(async (req, res) => {
    res.json({ post: await updateAdminPost(req.params.id, req.body, req.authUser) })
  }))
  router.delete('/posts/:id', posts, protect, asyncHandler(async (req, res) => {
    res.json({ post: await softDeleteAdminPost(req.params.id, req.body, req.authUser) })
  }))
  router.post('/posts/:id/restore', posts, protect, asyncHandler(async (req, res) => {
    res.json({ post: await restoreAdminPost(req.params.id, req.body, req.authUser) })
  }))
  router.post('/posts/:id/images/:imageId/review', posts, protect, asyncHandler(async (req, res) => {
    res.json(await reviewAdminPostImage(req.params.id, req.params.imageId, req.body, req.authUser))
  }))
  router.post('/posts/:id/images/:imageId/retry-ocr', posts, protect, asyncHandler(async (req, res) => {
    res.json(await retryAdminPostImageOcr(req.params.id, req.params.imageId, req.authUser, postOcrAdapter))
  }))

  const policies = requirePermission('policies')
  router.get('/report-policies', policies, asyncHandler(async (req, res) => {
    res.json(await listReportPolicies(req.query))
  }))
  router.get('/report-policies/:id', policies, asyncHandler(async (req, res) => {
    res.json({ policy: await getReportPolicy(req.params.id) })
  }))
  router.post('/report-policies', policies, protect, asyncHandler(async (req, res) => {
    res.status(201).json({ policy: await createDraftPolicy(req.body, req.authUser) })
  }))
  router.patch('/report-policies/:id', policies, protect, asyncHandler(async (req, res) => {
    res.json({ policy: await updateDraftPolicy(req.params.id, req.body, req.authUser) })
  }))
  router.post('/report-policies/:id/publish', policies, protect, asyncHandler(async (req, res) => {
    res.json({ policy: await publishReportPolicy(req.params.id, req.body, req.authUser) })
  }))
  router.post('/report-policies/:id/retire', policies, protect, asyncHandler(async (req, res) => {
    res.json({ policy: await retireReportPolicy(req.params.id, req.body, req.authUser) })
  }))

  const cases = requirePermission('cases')
  router.get('/cases', cases, asyncHandler(async (req, res) => {
    res.json(await listAdminCases(req.query))
  }))
  router.get('/cases/:id', cases, asyncHandler(async (req, res) => {
    res.json(await getAdminCase(req.params.id))
  }))
  router.post('/cases', cases, protect, asyncHandler(async (req, res) => {
    res.status(201).json({ case: await createAdminCase(req.body, req.authUser) })
  }))
  router.post('/cases/:id/assign', cases, protect, asyncHandler(async (req, res) => {
    res.json({ case: await assignAdminCase(req.params.id, req.body, req.authUser) })
  }))
  router.post('/cases/:id/supplement', cases, protect, asyncHandler(async (req, res) => {
    res.json({ case: await requestCaseSupplement(req.params.id, req.body, req.authUser) })
  }))
  router.post('/cases/:id/preview', cases, protect, asyncHandler(async (req, res) => {
    res.json(await previewCaseImpact(req.params.id, req.body))
  }))
  router.post('/cases/:id/decide', cases, protect, asyncHandler(async (req, res) => {
    res.json(await decideAdminCase(req.params.id, req.body, req.authUser))
  }))
  router.post('/cases/:id/reverse', cases, protect, asyncHandler(async (req, res) => {
    res.json({ case: await reverseAdminCase(req.params.id, req.body, req.authUser) })
  }))
  router.post('/cases/:id/merge', cases, protect, asyncHandler(async (req, res) => {
    res.json(await mergeDuplicateCase(req.params.id, req.body, req.authUser))
  }))
  router.get('/reviews', cases, asyncHandler(async (req, res) => {
    res.json(await listAdminReviews(req.query))
  }))
  router.post('/reviews/:id/moderate', cases, protect, asyncHandler(async (req, res) => {
    res.json(await moderateAdminReview(req.params.id, req.body, req.authUser))
  }))

  const refunds = requirePermission('refunds')
  router.get('/refunds', refunds, asyncHandler(async (req, res) => {
    res.json(await listAdminRefunds(req.query))
  }))
  router.get('/refunds/:id', refunds, asyncHandler(async (req, res) => {
    res.json(await getAdminRefund(req.params.id))
  }))
  router.post('/refunds', refunds, protect, asyncHandler(async (req, res) => {
    res.status(201).json({ refund: await createRefundRequest(req.body, req.authUser) })
  }))
  router.post('/refunds/:id/approve', refunds, protect, asyncHandler(async (req, res) => {
    res.json({ refund: await approveRefundRequest(req.params.id, req.body, req.authUser) })
  }))
  router.post('/refunds/:id/execute', refunds, protect, asyncHandler(async (req, res) => {
    res.json(await executeRefundRequest(req.params.id, req.body, req.authUser))
  }))
  router.post('/refunds/:id/reject', refunds, protect, asyncHandler(async (req, res) => {
    res.json({ refund: await rejectRefundRequest(req.params.id, req.body, req.authUser) })
  }))

  const audit = requirePermission('audit')
  router.get('/audit', audit, asyncHandler(async (req, res) => {
    res.json(await listAdminAudit(req.query))
  }))

  const verifications = requirePermission('verification')
  router.get('/verifications', verifications, asyncHandler(async (req, res) => {
    res.json(await listAdminVerifications(req.query, req.authUser))
  }))
  router.get('/verifications/:id', verifications, asyncHandler(async (req, res) => {
    res.json(await getAdminVerification(req.params.id))
  }))
  router.post('/verifications/:id/claim', verifications, protect, asyncHandler(async (req, res) => {
    res.json(await claimAdminVerification(req.params.id, req.body, req.authUser))
  }))
  router.post('/verifications/:id/unclaim', verifications, protect, asyncHandler(async (req, res) => {
    res.json(await unclaimAdminVerification(req.params.id, req.body, req.authUser))
  }))
  router.post('/verifications/:id/decision', verifications, protect, asyncHandler(async (req, res) => {
    res.json(await decideAdminVerification(req.params.id, req.body, req.authUser))
  }))

  const connections = requirePermission('connections')
  router.get('/connections', connections, asyncHandler(async (req, res) => {
    res.json(await listAdminConnections(req.query))
  }))
  router.get('/connections/:id', connections, asyncHandler(async (req, res) => {
    res.json(await getAdminConnection(req.params.id, req.authUser))
  }))

  const tokens = requirePermission('tokens')
  router.post('/tokens/payments/:code/confirm', tokens, protect, asyncHandler(async (req, res) => {
    const order = await confirmManualPayment(req.params.code, req.body, req.authUser.id)
    res.json({ status: order.status, code: order._id })
  }))
  router.get('/tokens/payments', tokens, asyncHandler(async (req, res) => {
    res.json(await listAdminPayments(req.query))
  }))
  router.get('/tokens/ledger', tokens, asyncHandler(async (req, res) => {
    res.json(await listAdminLedger(req.query))
  }))

  const support = requirePermission('support')
  router.post('/faq', support, protect, asyncHandler(async (req, res) => {
    res.json(await saveQuestion(req.body, req.authUser.id))
  }))
  router.get('/support', support, asyncHandler(async (req, res) => {
    res.json(await listAdminSupportTickets(req.query, req.authUser))
  }))
  router.get('/support/:id', support, asyncHandler(async (req, res) => {
    res.json(await getAdminSupportTicket(req.params.id))
  }))
  router.post('/support', support, protect, asyncHandler(async (req, res) => {
    res.status(201).json(await createAdminSupportTicket(req.body, req.authUser))
  }))
  router.post('/support/:id/assign', support, protect, asyncHandler(async (req, res) => {
    res.json(await assignAdminSupportTicket(req.params.id, req.body, req.authUser))
  }))
  router.post('/support/:id/reply', support, protect, asyncHandler(async (req, res) => {
    res.json(await replyAdminSupportTicket(req.params.id, req.body, req.authUser))
  }))
  router.post('/support/:id/escalate', support, protect, asyncHandler(async (req, res) => {
    res.json(await escalateAdminSupportTicket(req.params.id, req.body, req.authUser))
  }))

  return router
}
