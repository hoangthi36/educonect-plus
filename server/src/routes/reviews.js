import { Router } from 'express'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import {
  getTeachingReviewForm,
  listMyReviews,
  listPublicTutorReviews,
  submitPeriodicReview,
  reportPublicReview,
  updateOwnReviewComment,
} from '../services/reviews.js'

export function reviewsRouter(protect) {
  const router = Router()

  router.get('/tutor/:tutorId', asyncHandler(async (req, res) => {
    res.json(await listPublicTutorReviews(req.params.tutorId, req.query))
  }))

  router.get('/mine', requireAuth, requireRole('parent', 'tutor'), asyncHandler(async (req, res) => {
    res.json(await listMyReviews(req.authUser, req.activeRole))
  }))

  router.patch('/:id/comment', requireAuth, requireRole('parent'), protect, asyncHandler(async (req, res) => {
    res.json(await updateOwnReviewComment(req.params.id, req.body, req.authUser))
  }))

  router.post('/tutor/:tutorId/comments/:publicId/report', requireAuth, requireRole('parent', 'tutor'), protect, asyncHandler(async (req, res) => {
    res.json(await reportPublicReview(req.params.tutorId, req.params.publicId, req.body, req.authUser, req.activeRole))
  }))
  return router
}

// Mounted inside teachingRouter after authentication and the client role check.
export function teachingReviewsRouter(protect) {
  const router = Router()

  router.get('/:id/review-form', requireRole('parent'), asyncHandler(async (req, res) => {
    res.json(await getTeachingReviewForm(req.params.id, req.authUser))
  }))

  router.put('/:id/reviews/:periodKey', requireRole('parent'), protect, asyncHandler(async (req, res) => {
    res.json(await submitPeriodicReview(req.params.id, req.params.periodKey, req.body, req.authUser, {
      autoRefresh: req.app.locals.reviewWorker,
    }))
  }))

  return router
}
