import { uploadContextEvidence } from './moderation.js'
import { collection } from '../services/domain.js'
import { listActions, replyToCase, confirmRefund } from '../services/caseActions.js'
import { Router, raw } from 'express'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import {
  getClientReportPolicy,
  listMyReports,
  readReportEvidence,
  submitClientReport,
  uploadReportEvidence,
} from '../services/reports.js'

export function reportsRouter(protect) {
  const router = Router()
  const clientRole = requireRole('parent', 'tutor')

  router.get('/actions', requireAuth, clientRole, asyncHandler(async (req, res) => {
    res.json(await listActions(req.authUser.id, req.activeRole))
  }))
  router.post('/:id/replies', requireAuth, clientRole, protect, asyncHandler(async (req, res) => {
    res.json(await replyToCase(req.params.id, req.authUser.id, req.activeRole, req.body))
  }))
  router.post('/refunds/:id/confirm', requireAuth, clientRole, protect, asyncHandler(async (req, res) => {
    await confirmRefund(req.params.id, req.authUser.id, req.activeRole)
    res.sendStatus(204)
  }))

  router.get('/policy', requireAuth, clientRole, asyncHandler(async (req, res) => {
    res.json(await getClientReportPolicy(req.query, req.activeRole))
  }))

  router.get('/mine', requireAuth, clientRole, asyncHandler(async (req, res) => {
    res.json(await listMyReports(req.authUser, req.activeRole))
  }))

  router.post(
    '/evidence',
    requireAuth,
    clientRole,
    protect,
    raw({ type: 'application/octet-stream', limit: '3mb' }),
    asyncHandler(async (req, res) => {
      const filename = typeof req.query.filename === 'string' ? req.query.filename : ''
      const caption = typeof req.query.caption === 'string' ? req.query.caption : ''
      res.status(201).json(await uploadReportEvidence(req.body, { filename, caption }, req.authUser, req.activeRole))
    }),
  )

  router.get('/evidence/:evidenceId', requireAuth, requireRole('parent', 'tutor', 'admin'), asyncHandler(async (req, res) => {
    const file = await readReportEvidence(req.params.evidenceId, req.authUser, req.activeRole)
    res.type(file.mime).set('X-Content-Type-Options', 'nosniff').send(file.bytes)
  }))

  router.post(
    '/:id/evidence',
    requireAuth,
    clientRole,
    protect,
    raw({ type: 'application/octet-stream', limit: '3mb' }),
    asyncHandler(async (req, res) => {
      const record = await collection('moderationCases').findOne(
        { _id: req.params.id, primaryGroup: { $exists: true } }, { projection: { _id: 1 } })
      if (!record) return uploadContextEvidence(req, res)
      const filename = typeof req.query.filename === 'string' ? req.query.filename : ''
      const caption = typeof req.query.caption === 'string' ? req.query.caption : ''
      res.status(201).json(await uploadReportEvidence(
        req.body,
        { filename, caption, caseId: req.params.id },
        req.authUser,
        req.activeRole,
      ))
    }),
  )

  router.post('/', requireAuth, clientRole, protect, asyncHandler(async (req, res) => {
    const result = await submitClientReport(req.body, req.authUser, req.activeRole)
    res.status(result.idempotent ? 200 : 201).json(result)
  }))

  return router
}
