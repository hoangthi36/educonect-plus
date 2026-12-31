import { operations, member, audit as auditAccount, dashboard } from './operations.js'
import { moderationAdminRouter } from './moderation.js'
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
import { searchReportAccounts } from '../services/reportAccountSearch.js'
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
  applyReportPolicy,
  getReportPolicy,
  publishReportPolicy,
  retireReportPolicy,
  updateDraftPolicy,
} from '../services/reportPolicies.js'
import {
  assignAdminCase,
  createAdminCase,
  decideAdminCase,
  getAdminCase,
  mergeDuplicateCase,
  requestCaseSupplement,
  reverseAdminCase,
} from '../services/adminCases.js'
import {
  approveRefundRequest,
  createRefundRequest,
  executeRefundRequest,
  getAdminRefund,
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
import { readTokenPackage, updateTokenPricing } from '../services/tokenPricing.js'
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

export function createAdminRouter(protect, { postOcrAdapter = null, payosConfigured = false } = {}) {
  const router = Router()

  router.use(requireAuth, requireRole('admin'))

  router.get('/summary', requirePermission('accounts'), asyncHandler(async (_req, res) => {
    const parent=await User.countDocuments(member('parent'))
    const tutor=await User.countDocuments(member('tutor'))
    const total=await User.countDocuments({$or:[member('parent'),member('tutor')]})
    res.json({ users:{total,parent,tutor,admin:await User.countDocuments({role:'admin'})} })
  }))

  const overview = asyncHandler(async (req, res) => {
    ensure(req.authUser.adminPermissions.some(key => ['dashboard', 'accounts', 'tokens', 'cases'].includes(key)), 403)
    const result = await getAdminDashboard(req.query, req.authUser)
    if (result.revenue && !result.revenue.restricted) result.revenue.integrationStatus = {
      reconciliationConfigured: payosConfigured,
      message: payosConfigured ? 'PayOS tự động đối soát. Doanh thu tính theo các đơn đã ghi có; đơn miễn phí có giá trị 0đ.'
        : 'Chưa cấu hình PayOS. Doanh thu chỉ tính các đơn đã xác thực trong hệ thống; đơn miễn phí có giá trị 0đ.',
    }
    res.json(result)
  })
  router.get('/overview', requirePermission('dashboard'), overview)
  router.get('/dashboard', (req, res, next) => {
    if (req.authUser.adminPermissions.includes('dashboard')) return dashboard(req, res).catch(next)
    if (req.query.view === 'operations') return res.sendStatus(403)
    return overview(req, res, next)
  })

  router.get('/badges', asyncHandler(async (req, res) => {
    res.json(await getAdminQueueBadges(req.authUser))
  }))

  const accounts = requirePermission('accounts')
  router.get('/report-accounts', requirePermission('cases'), asyncHandler(async (req, res) => {
    res.json(await searchReportAccounts(req.query))
  }))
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
      await auditAccount(req,'accounts',id,'status',note,target.accountStatus,status,session)
      target.accountStatus = status
      target.sessionVersion++
      await target.save({ session })
      await collection('accountDecisions').insertOne({ _id: randomUUID(), accountId: target.id,
        actorId: req.authUser.id, status, reason: note, createdAt: new Date(), version: target.sessionVersion }, { session })
      if (rolesOf(target).includes('tutor')) await scheduleRankRefresh(target.id, 'account', session)
      return { status, version: target.sessionVersion }
    })
    req.app.locals.realtime?.revoke(id)
    res.json(result)
  })

  // Offset-based operations and cursor-based console lists share one auth boundary.
  router.use(moderationAdminRouter(protect))
  router.use(operations(protect))

  const refreshAccount = (req, res, next) => {
    const id = req.params.id
    res.once('finish', () => {
      if (res.statusCode < 300) {
        req.app.locals.realtime?.revoke(id)
        req.app.locals.realtime?.postsChanged()
      }
    })
    next()
  }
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
    router.patch(`/${segment}/:id`, accounts, protect, refreshAccount, asyncHandler(async (req, res) => {
      res.json(await updateAdminAccount(accountRole, req.params.id, req.body, req.authUser))
    }))
    router.delete(`/${segment}/:id`, accounts, protect, refreshAccount, asyncHandler(async (req, res) => {
      res.json(await softDeleteAdminAccountRole(accountRole, req.params.id, req.body, req.authUser))
    }))
    router.post(`/${segment}/:id/restore`, accounts, protect, refreshAccount, asyncHandler(async (req, res) => {
      res.json(await restoreAdminAccountRole(accountRole, req.params.id, req.body, req.authUser))
    }))
  }

  const ranking = requirePermission('ranking')
  router.get('/tutors/:id/ranking', accounts, ranking, asyncHandler(async (req, res) => {
    ensure(isObjectIdOrHexString(req.params.id) && await User.exists({ _id: req.params.id, ...member('tutor') }), 404)
    const view = await getTutorRankingView(req.params.id, { includeHistory: true })
    if (view.stats && !req.authUser.adminPermissions.includes('tokens')) delete view.stats.T
    res.json(view)
  }))
  router.post('/tutors/:id/recalculate-ranking', accounts, ranking, protect, asyncHandler(async (req, res) => {
    const targetId = String(req.params.id || '').trim()
    ensure(isObjectIdOrHexString(targetId), 404, 'Không tìm thấy gia sư.')
    const target = await User.findOne({ _id: targetId, ...member('tutor') })
    ensure(target, 404, 'Không tìm thấy tài khoản gia sư.')
    const result = await recalculateTutorStats(targetId, { trigger: 'admin_manual' })
    if (result.stats && !req.authUser.adminPermissions.includes('tokens')) delete result.stats.T
    res.json(result)
  }))

  const posts = requirePermission('posts')
  router.use('/posts', (req, res, next) => {
    if (req.method !== 'GET' && !req.path.endsWith('/manage')) res.once('finish', () => {
      if (res.statusCode < 300) req.app.locals.realtime?.postsChanged()
    })
    next()
  })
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
  router.post('/report-policies/apply', policies, protect, asyncHandler(async (req, res) => {
    res.json({ policy: await applyReportPolicy(req.body, req.authUser) })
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
  router.post('/cases/:id/decide', cases, protect, asyncHandler(async (req, res) => {
    const result = await decideAdminCase(req.params.id, req.body, req.authUser)
    if (result.case.subjectRole === 'tutor' && await User.exists({ _id: result.case.subjectAccountId, 'tutorIncidents.3': { $exists: true } })) {
      req.app.locals.realtime?.revoke(result.case.subjectAccountId)
    }
    req.app.locals.realtime?.postsChanged()
    res.json(result)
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
    res.json(await moderateAdminReview(req.params.id, req.body, req.authUser, {
      autoRefresh: req.app.locals.reviewWorker,
    }))
  }))

  const refunds = requirePermission('refunds')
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
    const result = await decideAdminVerification(req.params.id, req.body, req.authUser)
    req.app.locals.realtime?.postsChanged()
    res.json(result)
  }))

  const connections = requirePermission('connections')
  router.get('/connections', connections, asyncHandler(async (req, res) => {
    res.json(await listAdminConnections(req.query))
  }))
  router.get('/connections/:id', connections, asyncHandler(async (req, res) => {
    res.json(await getAdminConnection(req.params.id, req.authUser))
  }))

  const tokens = requirePermission('tokens')
  router.get('/tokens/pricing', tokens, asyncHandler(async (_req, res) => {
    res.json({ package: await readTokenPackage(), payosConfigured })
  }))
  router.patch('/tokens/pricing', tokens, protect, asyncHandler(async (req, res) => {
    res.json({ package: await updateTokenPricing(req.body, req.authUser.id), payosConfigured })
  }))
  router.post('/tokens/payments/:code/confirm', tokens, protect, asyncHandler(async (req, res) => {
    const order = await confirmManualPayment(req.params.code, req.body, req.authUser.id)
    res.json({ status: order.status, code: order._id })
  }))
  router.get('/tokens/payments', tokens, asyncHandler(async (req, res) => {
    const result = await listAdminPayments(req.query)
    result.integrationStatus.reconciliationConfigured = payosConfigured
    res.json(result)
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
