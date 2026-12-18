import { Router } from 'express'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { getPublicTutor, listFeaturedTutors, searchTutors } from '../services/tutors.js'

export function tutorsRouter() {
  const router = Router()

  // Khai báo /featured trước /:id để tránh bị khớp nhầm thành ID gia sư.
  router.get('/featured', asyncHandler(async (req, res) => {
    res.json(await listFeaturedTutors(req.query))
  }))

  router.get('/', asyncHandler(async (req, res) => {
    res.json(await searchTutors(req.query))
  }))

  router.get('/:id', asyncHandler(async (req, res) => {
    res.json(await getPublicTutor(req.params.id))
  }))

  return router
}
