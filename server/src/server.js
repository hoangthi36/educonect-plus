import { localOcr } from './services/localOcr.js'
import http from 'node:http'
import { attachRealtime } from './realtime.js'
import { createApp } from './app.js'
import { connectDatabase, disconnectDatabase } from './config/database.js'
import { readConfig } from './config/env.js'
import { startReviewWorker } from './services/reviewWorker.js'
import { createLogger } from './utils/logger.js'

let logger = createLogger()
let stage = 'configuration'
let io
let stopWorker
let shuttingDown = false

try {
  const config = readConfig()
  logger = createLogger({ secrets: [config.mongoUri, config.sessionSecret, config.gmail?.appPassword] })
  logger.info('Server starting', { environment: config.nodeEnv, port: config.port })
  stage = 'MongoDB connection'
  logger.info('Connecting to MongoDB')
  const connection = await connectDatabase(config.mongoUri, { maxPoolSize: config.mongoMaxPoolSize })
  logger.info('MongoDB connected')
  connection.on('error', error => logger.error('MongoDB connection error', { error }))
  connection.on('disconnected', () => logger.warn('MongoDB disconnected'))
  connection.on('reconnected', () => logger.info('MongoDB reconnected'))

  stage = 'Express initialization'
  const app = createApp({ config, postOcrAdapter: localOcr, logger })
  const server = http.createServer(app)
  stage = 'Socket.IO initialization and indexes'
  logger.info('Initializing Socket.IO and database indexes')
  io = await attachRealtime(server, app, config)
  stage = 'HTTP listen'
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(config.port, '0.0.0.0', () => {
      server.off('error', reject)
      resolve()
    })
  })
  server.on('error', error => {
    logger.error('HTTP server error', { error })
    void shutdown('HTTP server error', 1)
  })
  if (config.reviewWorker) stopWorker = startReviewWorker()
  logger.info('Educonnect+ server listening', { port: config.port, reviewWorker: config.reviewWorker })
} catch (error) {
  logger.error('Server startup failed', { stage, error })
  await shutdown('startup failure', 1)
}

async function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return
  shuttingDown = true
  logger.info('Server shutting down', { signal })
  const timeout = setTimeout(() => {
    logger.error('Server shutdown timed out')
    process.exit(1)
  }, 10_000).unref()
  try {
    const drained = stopWorker?.()
    if (io) await new Promise(resolve => io.close(resolve))
    await drained
    await disconnectDatabase()
  } catch (error) {
    logger.error('Server shutdown failed', { error })
    exitCode = 1
  }
  clearTimeout(timeout)
  process.exit(exitCode)
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
