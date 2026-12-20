import { localOcr } from './services/localOcr.js'
import http from 'node:http'
import { attachRealtime } from './realtime.js'
import { createApp } from './app.js'
import { connectDatabase, disconnectDatabase } from './config/database.js'
import { readConfig } from './config/env.js'
import { startReviewWorker } from './services/reviewWorker.js'

const config = readConfig()
await connectDatabase(config.mongoUri, { maxPoolSize: config.mongoMaxPoolSize })

const app = createApp({ config, postOcrAdapter: localOcr })
const server = http.createServer(app)
const io = await attachRealtime(server, app, config)

let stopWorker
server.listen(config.port, '0.0.0.0', () => {
  stopWorker = startReviewWorker()
  console.log(`Educonect+ server listening on port ${config.port}.`)
})

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down.`)
  const drained = stopWorker?.()
  io.close(async () => {
    await drained
    await disconnectDatabase()
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
