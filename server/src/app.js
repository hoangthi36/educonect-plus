import { moderationRouter } from './routes/moderation.js'
import { directoryRouter } from './routes/directory.js'
import { getQuestions, replyToSupport } from './services/helpdesk.js'
import { mountDiscovery } from './routes/discovery.js'
import { teachingRouter } from './routes/teaching.js'
import { connectionsRouter } from './routes/connections.js'
import { postsRouter } from './routes/posts.js'
import { tokenRouter } from './routes/tokens.js'
import { tutorsRouter } from './routes/tutors.js'
import { verificationRouter } from './routes/verification.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import MongoStore from 'connect-mongo'
import express from 'express'
import session from 'express-session'
import helmet from 'helmet'
import { getDatabaseClient, isDatabaseReady } from './config/database.js'
import { errorHandler, notFoundApi } from './middleware/errorHandler.js'
import { asyncHandler } from './middleware/asyncHandler.js'
import { requireAuth, requireRole } from './middleware/auth.js'
import { createMutationProtection } from './middleware/security.js'
import { createAdminRouter } from './routes/adminRoutes.js'
import { createAuthRouter } from './routes/authRoutes.js'
import { createProfileRouter } from './routes/profileRoutes.js'
import { getTutorRankingView } from './services/ranking.js'
import { submitSupportTicket } from './services/adminSupport.js'
import { collection } from './services/domain.js'
import { reviewsRouter } from './routes/reviews.js'
import { reportsRouter } from './routes/reports.js'
import { sandboxReceiver } from './services/payments.js'
import { notificationsRouter } from './routes/notifications.js'
import { createLogger } from './utils/logger.js'
import { requestLogger } from './middleware/requestLogger.js'
import { createPayosClient, receivePayosWebhook } from './services/payos.js'
import { createGmailDelivery } from './services/gmail.js'

const currentDirectory = path.dirname(fileURLToPath(import.meta.url))
const defaultClientDirectory = path.resolve(currentDirectory, '../../client/dist')

export function createApp({ config, deliverReset, deliverOtp, sessionStore, postOcrAdapter = null, payosClient = createPayosClient(config.payos), serveClient = config.production, clientDirectory = defaultClientDirectory, logger = createLogger({ enabled: config.nodeEnv !== 'test', secrets: [config.mongoUri, config.sessionSecret, config.gmail?.appPassword, ...Object.values(config.payos ?? {})] }) }) {
  const app = express()
  app.locals.logger = logger
  app.use(requestLogger(logger))
  const ttlSeconds = config.sessionTtlHours * 60 * 60
  const store = sessionStore ?? MongoStore.create({
    client: getDatabaseClient(),
    ttl: ttlSeconds,
    autoRemove: 'native',
  })
  store.on('error', error => logger.error('Session store error', { error }))

  app.locals.reviewWorker = config.reviewWorker === true
  app.disable('x-powered-by')
  if (config.production) app.set('trust proxy', 1)

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", config.appOrigin.replace(/^http/, 'ws')],
      },
    },
  }))
  app.use(express.json({ limit: '16kb' }))
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    next()
  })

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' })
  })
  app.get('/api/ready', (_req, res) => {
    const ready = isDatabaseReady()
    res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not_ready' })
  })

  app.post('/api/payments/payos/webhook', asyncHandler(async (req, res) => {
    await receivePayosWebhook(req.body, payosClient)
    res.json({ received: true })
  }))

  app.locals.sessionMiddleware = session({
    name: config.sessionCookieName,
    secret: config.sessionSecret,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: config.production,
      sameSite: 'lax',
      path: '/',
      maxAge: ttlSeconds * 1000,
    },
  })
  app.use(app.locals.sessionMiddleware)

  const mutationProtection = createMutationProtection(config.appOrigin)
  // Tạm ngắt gửi OTP/recovery; giữ adapter Gmail SMTP để bật lại sau.
  const gmail = config.emailOtpEnabled === true ? createGmailDelivery(config.gmail) : null
  app.use('/api/auth', createAuthRouter({ config, mutationProtection,
    deliverReset: deliverReset ?? gmail?.deliverReset,
    deliverOtp: deliverOtp ?? gmail?.deliverOtp,
  }))
  mountDiscovery(app, mutationProtection)
  app.use('/api/me/profile', createProfileRouter({ mutationProtection }))
  const supportClient = [requireAuth, requireRole('parent', 'tutor')]
  app.get('/api/faq', asyncHandler(async (_req, res) => {
    const faq = await getQuestions()
    const published = await collection('faq').find({ status: 'published', question: { $type: 'string' } },
      { projection: { question: 1, answer: 1, role: 1 } }).toArray()
    const extra = published.map(item => ({ ...item, id: item._id, title: item.question }))
    res.json({ ...faq, items: [...faq.items, ...extra], phone: config.supportPhone ?? '' })
  }))
  app.post('/api/me/support/:id/messages', ...supportClient, mutationProtection, asyncHandler(async (req, res) => {
    await replyToSupport(req.params.id, req.body, req.authUser, req.activeRole)
    res.sendStatus(204)
  }))
  app.get('/api/me/support', ...supportClient, asyncHandler(async (req, res) => {
    const items = await collection('supportTickets')
      .find({ requesterId: req.authUser.id, requesterRole: req.activeRole })
      .project({ subject: 1, status: 1, content: 1, 'messages.text': 1, 'messages.senderRole': 1 })
      .sort({ updatedAt: -1 }).limit(30).toArray()
    res.json({ items })
  }))
  app.post('/api/me/support', ...supportClient, mutationProtection, asyncHandler(async (req, res) => {
    res.status(201).json(await submitSupportTicket(req.body, req.authUser, req.activeRole))
  }))
  app.get('/api/me/tutor-ranking', requireAuth, requireRole('tutor'), asyncHandler(async (req, res) => {
    res.json(await getTutorRankingView(req.authUser.id, { includeHistory: true, autoRefresh: app.locals.reviewWorker }))
  }))
  app.use('/api/verification', verificationRouter(mutationProtection))
  const paymentSandbox = config.paymentSandbox === true && !config.production && config.nodeEnv !== 'production'
  app.use('/api/tokens', tokenRouter(mutationProtection, paymentSandbox ? sandboxReceiver : config.vietQR,
    !payosClient && paymentSandbox, { payos: payosClient, appOrigin: config.appOrigin }))
  app.use('/api/notifications', notificationsRouter(mutationProtection))
  app.use('/api/connections', connectionsRouter(mutationProtection))
  app.use('/api/teaching', teachingRouter(mutationProtection))
  app.use('/api/reviews', reviewsRouter(mutationProtection))
  app.use('/api/reports', reportsRouter(mutationProtection))
  app.use('/api/tutors', tutorsRouter())
  app.use('/api/posts', postsRouter(mutationProtection, { postOcrAdapter }))
  app.use('/api/admin', createAdminRouter(mutationProtection, { postOcrAdapter, payosConfigured: Boolean(payosClient) }))
  app.use('/api', moderationRouter(mutationProtection))
  app.use('/api', directoryRouter(mutationProtection))
  app.use('/api', notFoundApi)

  if (serveClient) {
    const indexPath = path.join(clientDirectory, 'index.html')
    if (!fs.existsSync(indexPath)) {
      throw new Error(`Không tìm thấy React build tại ${indexPath}. Hãy chạy npm run build.`)
    }

    app.use((req, res, next) => {
      const firstSegment = req.path.split('/').filter(Boolean)[0] || ''
      const blocked = firstSegment === 'server'
        || firstSegment === 'reference'
        || firstSegment === 'kem-ban-demo'
        || firstSegment === '.env'
        || firstSegment.startsWith('.env.')
      if (blocked) return res.status(404).send('Not found')
      return next()
    })
    app.use(express.static(clientDirectory, { index: false, fallthrough: true }))
    app.get(/.*/, (req, res, next) => {
      if (!req.accepts('html')) return next()
      return res.sendFile(indexPath)
    })
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy tài nguyên.' } })
  })
  app.use(errorHandler)

  return app
}
