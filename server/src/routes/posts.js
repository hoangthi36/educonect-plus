import { Router, raw } from 'express'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import User from '../models/User.js'
import {
  closeClientPost,
  connectFromPost,
  createClientPost,
  deletePostImage,
  getPostById,
  listMyPosts,
  listPublicPosts,
  readPostImage,
  updateClientPost,
  uploadPostImage,
} from '../services/posts.js'
import { rolesOf } from '../utils/safeUser.js'

const optionalAuth = asyncHandler(async (req, _res, next) => {
  if (!req.session?.userId) return next()
  const user = await User.findById(req.session.userId)
  if (!user || (req.session.version ?? 0) !== user.sessionVersion || user.accountStatus !== 'active') {
    return next()
  }
  const activeRole = req.session.activeRole ?? user.role
  if (!rolesOf(user).includes(activeRole)) return next()
  req.authUser = user
  req.activeRole = activeRole
  return next()
})

export function postsRouter(protect, { postOcrAdapter = null } = {}) {
  const router = Router()
  const clientRole = requireRole('parent', 'tutor')

  router.get('/', asyncHandler(async (req, res) => {
    res.json(await listPublicPosts(req.query))
  }))

  router.get('/mine', requireAuth, clientRole, asyncHandler(async (req, res) => {
    res.json(await listMyPosts(req.query, req.authUser, req.activeRole))
  }))

  router.get('/:id', optionalAuth, asyncHandler(async (req, res) => {
    res.json(await getPostById(req.params.id, req.authUser || null, req.activeRole || null))
  }))

  router.post('/', requireAuth, clientRole, protect, asyncHandler(async (req, res) => {
    res.status(201).json(await createClientPost(req.body, req.authUser, req.activeRole))
  }))

  router.patch('/:id', requireAuth, clientRole, protect, asyncHandler(async (req, res) => {
    res.json(await updateClientPost(req.params.id, req.body, req.authUser, req.activeRole))
  }))

  router.post('/:id/close', requireAuth, clientRole, protect, asyncHandler(async (req, res) => {
    res.json(await closeClientPost(req.params.id, req.body, req.authUser))
  }))

  router.post('/:id/connect', requireAuth, clientRole, protect, asyncHandler(async (req, res) => {
    res.status(201).json(await connectFromPost(req))
  }))

  router.post(
    '/:id/images',
    requireAuth,
    clientRole,
    protect,
    raw({ type: 'application/octet-stream', limit: '3mb' }),
    asyncHandler(async (req, res) => {
      const caption = typeof req.query.caption === 'string' ? req.query.caption : ''
      res.status(201).json(await uploadPostImage(req.params.id, req.body, { caption }, req.authUser, postOcrAdapter))
    }),
  )

  router.get('/:id/images/:imageId', optionalAuth, asyncHandler(async (req, res) => {
    const file = await readPostImage(req.params.id, req.params.imageId, req.authUser || null, req.activeRole || null)
    res.type(file.mime).set('X-Content-Type-Options', 'nosniff').send(file.bytes)
  }))

  router.delete('/:id/images/:imageId', requireAuth, clientRole, protect, asyncHandler(async (req, res) => {
    res.json(await deletePostImage(req.params.id, req.params.imageId, req.authUser))
  }))

  return router
}
