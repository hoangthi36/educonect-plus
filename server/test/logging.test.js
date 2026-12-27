import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import express from 'express'
import session from 'express-session'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { requestLogger } from '../src/middleware/requestLogger.js'
import { errorHandler } from '../src/middleware/errorHandler.js'
import { HttpError } from '../src/utils/httpError.js'
import { createLogger } from '../src/utils/logger.js'

function capture() {
  const entries = []
  const logger = Object.fromEntries(['info', 'warn', 'error'].map(level => [
    level, (message, context) => entries.push({ level, message, ...context }),
  ]))
  return { logger, entries }
}

function fixture(error) {
  const { logger, entries } = capture()
  const app = express()
  app.locals.logger = logger
  app.use(requestLogger(logger))
  app.get('/failure', async () => { throw error })
  app.use(errorHandler)
  return { app, entries }
}

test('request logs include status, duration and generated request ID without query, headers or body', async () => {
  const { logger, entries } = capture()
  const app = createApp({ config: {
    nodeEnv: 'test', production: false, sessionTtlHours: 1,
    sessionSecret: 'fixture-session-secret-at-least-32-characters',
    sessionCookieName: 'test.sid', appOrigin: 'http://localhost',
  }, logger, sessionStore: new session.MemoryStore() })
  const response = await request(app).get('/api/health?token=query-private')
    .set('Authorization', 'Bearer header-private').set('X-Request-Id', 'untrusted-id')
    .expect(200, { status: 'ok' })
  assert.match(response.headers['x-request-id'], /^[a-f0-9-]{36}$/)
  assert.equal(entries.length, 2)
  assert.equal(entries[0].requestId, response.headers['x-request-id'])
  assert.equal(entries[1].requestId, entries[0].requestId)
  assert.equal(entries[1].status, 200)
  assert.equal(entries[1].path, '/api/health')
  assert.equal(typeof entries[1].durationMs, 'number')
  assert.doesNotMatch(JSON.stringify(entries), /query-private|header-private|untrusted-id/)

  entries.length = 0
  await request(app).post('/api/auth/login').set('Content-Type', 'application/json')
    .send('{"password":"body-private",').expect(400)
  assert.equal(entries.at(-1).level, 'warn')
  assert.equal(entries.at(-1).status, 400)
  assert.doesNotMatch(JSON.stringify(entries), /body-private/)
  entries.length = 0
  await request(app).get('/api/does-not-exist').expect(404)
  assert.equal(entries.at(-1).level, 'warn')
})

test('unexpected API errors log the original stack with the request ID but return a safe response', async () => {
  const error = new Error('fixture internal failure')
  const { app, entries } = fixture(error)
  const response = await request(app).get('/failure').expect(500)
  const failure = entries.find(entry => entry.message === 'HTTP request failed')
  assert.equal(failure.error, error)
  assert.match(failure.error.stack, /logging.test.js/)
  assert.equal(failure.requestId, response.headers['x-request-id'])
  assert.equal(entries.at(-1).level, 'error')
  assert.equal(response.body.error.code, 'INTERNAL_ERROR')
  assert.doesNotMatch(JSON.stringify(response.body), /fixture internal failure|stack/)
})

test('MongoDB outages log the cause and keep the existing 503 response', async () => {
  const error = Object.assign(new Error('fixture database unavailable'), { name: 'MongoNetworkError' })
  const { app, entries } = fixture(error)
  const response = await request(app).get('/failure').expect(503)
  assert.equal(response.body.error.code, 'DATABASE_UNAVAILABLE')
  assert.equal(entries.find(entry => entry.error)?.error, error)
})

test('expected API errors warn with their code while operational HttpErrors log a stack', async () => {
  for (const status of [403, 503]) {
    const { app, entries } = fixture(new HttpError(status, 'FIXTURE_ERROR', 'fixture message'))
    await request(app).get('/failure').expect(status)
    assert.equal(entries.at(-1).code, 'FIXTURE_ERROR')
    assert.equal(entries.at(-1).level, status === 403 ? 'warn' : 'error')
    assert.equal(entries.some(entry => entry.error), status === 503)
  }
})

test('aborted requests are logged once even when close is emitted again', () => {
  const { logger, entries } = capture()
  const req = { method: 'GET', path: '/slow' }
  const res = Object.assign(new EventEmitter(), {
    locals: {}, statusCode: 200, writableFinished: false, setHeader() {},
  })
  requestLogger(logger)(req, res, () => {})
  res.emit('close')
  res.emit('finish')
  assert.equal(entries.length, 2)
  assert.equal(entries[1].message, 'HTTP request aborted')
  assert.equal(entries[1].level, 'error')
})

test('logger prints timestamps and stack locations while redacting credentials and configured secrets', () => {
  const lines = []
  const sink = Object.fromEntries(['info', 'warn', 'error'].map(level => [level, line => lines.push(line)]))
  const logger = createLogger({ secrets: ['session-private'], sink })
  logger.error('Startup failed', { stage: 'MongoDB connection', error: new Error(
    'mongodb+srv://user:database-private@fixture.invalid/test https://user:http-private@fixture.invalid session-private',
  ) })
  assert.match(lines[0], /^\d{4}-\d{2}-\d{2}T.*\[ERROR\] Startup failed/)
  assert.match(lines[0], /MongoDB connection/)
  assert.match(lines[0], /logging.test.js/)
  assert.doesNotMatch(lines[0], /database-private|http-private|session-private/)
  createLogger({ enabled: false, sink }).info('suppressed')
  assert.equal(lines.length, 1)
})
