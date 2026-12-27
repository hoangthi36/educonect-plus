export function createLogger({ enabled = true, secrets = [], sink = console } = {}) {
  const privateValues = secrets.filter(value => typeof value === 'string' && value.length > 0)
  function redact(value) {
    let text = value
    for (const secret of privateValues) text = text.split(secret).join('[REDACTED]')
    return text.replace(/mongodb(?:\+srv)?:\/\/[^\s"']+/gi, 'mongodb://[REDACTED]')
      .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[REDACTED]@')
  }
  function write(level, message, { error, ...context } = {}) {
    if (!enabled) return
    if (error) {
      context.errorName = error.name ?? 'Error'
      if (error.code !== undefined) context.errorCode = error.code
    }
    const fields = Object.keys(context).length ? ` ${JSON.stringify(context)}` : ''
    const stack = error ? `\n${error.stack ?? String(error)}` : ''
    sink[level](redact(`${new Date().toISOString()} [${level.toUpperCase()}] ${message}${fields}${stack}`))
  }
  return {
    info: (message, context) => write('info', message, context),
    warn: (message, context) => write('warn', message, context),
    error: (message, context) => write('error', message, context),
  }
}
