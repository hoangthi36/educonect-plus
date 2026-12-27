import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'

export function requestLogger(logger) {
  return (req, res, next) => {
    const started = performance.now()
    // Generate our own ID; do not trust arbitrary values supplied by clients.
    req.id = randomUUID()
    const context = { requestId: req.id, method: req.method, path: req.path }
    req.logContext = context
    res.setHeader('X-Request-Id', req.id)
    logger.info('HTTP request started', context)
    let logged = false
    function complete() {
      if (logged) return
      logged = true
      const aborted = !res.writableFinished
      const status = res.statusCode
      const level = aborted || status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info'
      logger[level](aborted ? 'HTTP request aborted' : 'HTTP request completed', {
        ...context, status, durationMs: Math.round((performance.now() - started) * 100) / 100,
        ...(res.locals.errorCode ? { code: res.locals.errorCode } : {}),
      })
    }
    res.once('finish', complete)
    res.once('close', complete)
    next()
  }
}
