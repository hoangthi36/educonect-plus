import { Router } from 'express'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import {
  getTeachingReviewForm,
  listMyReviews,
  listPublicTutorReviews,
  submitPeriodicReview,
} from '../services/reviews.js'

export function reviewsRouter() {
  const router = Router()

  router.get('/tutor/:tutorId', asyncHandler(async (req, res) => {
    res.json(await listPublicTutorReviews(req.params.tutorId, req.query))
  }))

  router.get('/mine', requireAuth, requireRole('parent', 'tutor'), asyncHandler(async (req, res) => {
    res.json(await listMyReviews(req.authUser, req.activeRole))
  }))

  return router
}

export function teachingReviewsRouter(protect) {
  const router = Router()

  router.get('/:id/review-form', requireAuth, requireRole('parent'), asyncHandler(async (req, res) => {
    res.json(await getTeachingReviewForm(req.params.id, req.authUser))
  }))

  router.put('/:id/reviews/:periodKey', requireAuth, requireRole('parent'), protect, asyncHandler(async (req, res) => {
    res.json(await submitPeriodicReview(req.params.id, req.params.periodKey, req.body, req.authUser))
  }))

  return router
}
