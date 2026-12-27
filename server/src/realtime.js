import { Server } from 'socket.io'
import { authenticate } from './middleware/auth.js'
import { checkPair, getConnection, sendMessage } from './services/connections.js'
import { collection, committed, ensure } from './services/domain.js'

const chatRoom = id => 'chat:' + id
const memberRoom = (role, id) => role + ':' + id

// Read the current session for each operation. The handshake snapshot can be stale.
async function identity(socket) {
  const { sessionStore, sessionID } = socket.request
  const session = await new Promise((resolve, reject) => {
    sessionStore.get(sessionID, (err, value) => err ? reject(err) : resolve(value))
  })
  ensure(session?.userId && new Date(session.cookie?.expires) > new Date(), 401)
  const req = { session, originalUrl: '/socket.io', get: () => socket.data.role }
  await authenticate(req)
  if (socket.nsp.name === '/support-admin') {
    ensure(req.activeRole === 'admin' && req.authUser.adminPermissions.includes('support'), 403)
  } else ensure(['parent', 'tutor', 'admin'].includes(req.activeRole), 403)
  ensure(!socket.data.id || socket.data.id === req.authUser.id, 401)
  return req
}

async function authorize(socket) {
  try { return await identity(socket) }
  catch (error) {
    socket.disconnect(true)
    throw error
  }
}

async function roomAccess(req, id) {
  ensure(['parent', 'tutor'].includes(req.activeRole), 403)
  ensure(typeof id === 'string' && id.length > 0 && id.length <= 128, 400)
  req.params = { id }
  const record = await getConnection(req)
  ensure(['chat', 'confirmed', 'closed'].includes(record.status), 403, 'Chat đang khóa.')
  await checkPair(record, null)
  return record
}

async function deliver(socket, room, event, data) {
  const req = await authorize(socket)
  if (event === 'message:created') await roomAccess(req, data.connectionId)
  if (socket.connected && socket.rooms.has(room)) {
    // Never broadcast a connection record, wallet, request ID or file bytes.
    socket.emit(event, event === 'message:created' ? data : {})
  }
}

export async function attachRealtime(server, app, config) {
  const logger = app.locals.logger
  function logSocketFailure(error, socket, event) {
    const context = { socketId: socket.id, namespace: socket.nsp.name, event, status: error.status ?? 500 }
    if (error.status && error.status < 500) logger?.warn('Socket.IO operation rejected', { ...context, code: error.code })
    else logger?.error('Socket.IO operation failed', { ...context, error })
  }
  await collection('notifications').createIndex({ recipientId: 1, recipientRole: 1, createdAt: -1, _id: -1 })
  const messages = collection('messages')
  const indexes = await messages.listIndexes().toArray().catch(error => {
    if (error.code === 26) return []
    throw error
  })
  // Existing installations can already have a full unique index on this pair.
  if (!indexes.some(index => index.unique && !index.partialFilterExpression &&
    JSON.stringify(index.key) === '{"connectionId":1,"sequence":1}')) await messages.createIndex({ connectionId: 1, sequence: 1 }, {
    unique: true, partialFilterExpression: { sequence: { $type: 'number' } },
  })
  const io = new Server(server, {
    transports: ['websocket'], maxHttpBufferSize: 16 * 1024,
    allowRequest: (req, done) => done(null, req.headers.origin === config.appOrigin),
  })
  io.engine.use(app.locals.sessionMiddleware)
  io.engine.on('connection_error', error => logger?.warn('Socket.IO handshake rejected', { code: error.code }))
  io.use(async (socket, next) => {
    try {
      const req = await identity(socket)
      const { expectedRole, expectedId } = socket.handshake.auth
      if (expectedRole || expectedId) ensure(expectedRole === req.activeRole && expectedId === req.authUser.id, 409)
      socket.data = { id: req.authUser.id, role: req.activeRole }
      next()
    } catch (error) {
      logSocketFailure(error, socket, 'authentication')
      next(new Error('Phiên đăng nhập không hợp lệ.'))
    }
  })

  const support = io.of('/support-admin')
  support.use(async (socket, next) => {
    try {
      const req = await identity(socket)
      socket.data = { id: req.authUser.id, role: req.activeRole }
      next()
    } catch (error) {
      logSocketFailure(error, socket, 'authentication')
      next(new Error('Không có quyền hỗ trợ.'))
    }
  })
  const sockets = io.of('/').sockets
  const clients = () => [...sockets.values(), ...support.sockets.values()]
  app.locals.realtime = {
    revoke(id, sessionId) {
      for (const socket of clients()) {
        if ((id && socket.data.id === id) || (sessionId && socket.request.sessionID === sessionId)) socket.disconnect(true)
      }
    },
    postsChanged: () => io.emit('posts:changed'),
  }
  app.locals.invalidateSockets = (sessionId, role) => {
    for (const socket of clients()) {
      if (socket.request.sessionID === sessionId && socket.data.role !== role) socket.disconnect(true)
    }
  }
  function publish({ event, data }) {
    if (event === 'support:changed') {
      for (const socket of support.sockets.values()) {
        authorize(socket).then(() => socket.emit(event, {})).catch(error => logSocketFailure(error, socket, event))
      }
    }
    const rooms = []
    if (event === 'message:created') rooms.push(chatRoom(data.connectionId))
    else if (data.recipientId) rooms.push(memberRoom(data.recipientRole, data.recipientId))
    else {
      if (data.parentId) rooms.push(memberRoom('parent', data.parentId))
      if (data.tutorId) rooms.push(memberRoom('tutor', data.tutorId))
    }
    for (const room of rooms) {
      for (const id of io.of('/').adapter.rooms.get(room) ?? []) {
        const socket = sockets.get(id)
        if (socket) deliver(socket, room, event, data).catch(error => {
          logSocketFailure(error, socket, event)
          socket.leave(room)
        })
      }
    }
  }
  committed.on('change', publish)
  const budgets = new Map()
  const cleanup = setInterval(() => {
    for (const [key, limit] of budgets) if (limit.until <= Date.now()) budgets.delete(key)
    for (const socket of [...sockets.values(), ...support.sockets.values()]) authorize(socket).catch(() => {})
  }, 30_000)
  cleanup.unref()
  server.once('close', () => {
    clearInterval(cleanup)
    committed.off('change', publish)
    delete app.locals.realtime
    delete app.locals.invalidateSockets
  })

  io.on('connection', socket => {
    logger?.info('Socket.IO connected', { socketId: socket.id, namespace: socket.nsp.name })
    socket.on('disconnect', reason => logger?.info('Socket.IO disconnected', { socketId: socket.id, reason }))
    socket.join(memberRoom(socket.data.role, socket.data.id))
    let selection = 0
    function handle(event, command) {
      socket.on(event, async (payload, ack) => {
        if (typeof ack !== 'function') return
        try {
          const key = socket.data.id + ':' + event
          const limit = budgets.get(key)
          if (!limit || limit.until <= Date.now()) budgets.set(key, { count: 1, until: Date.now() + 10_000 })
          else ensure(++limit.count <= 40, 429, 'Thao tác quá nhanh. Vui lòng thử lại sau.')
          // Record arrival order before asynchronous session and membership checks.
          const attempt = event === 'connection:join' ? ++selection : selection
          const req = await authorize(socket)
          ensure(payload && typeof payload.connectionId === 'string', 400)
          const result = await command(req, payload, attempt)
          ack({ ok: true, ...result })
        } catch (error) {
          logSocketFailure(error, socket, event)
          ack({ ok: false, code: error.code ?? 'INVALID', status: error.status || 500, error: error.status ? error.message : 'Không thể xử lý. Hãy thử lại.' })
        }
      })
    }
    handle('connection:join', async (req, { connectionId, afterSequence }, attempt) => {
      ensure(Number.isSafeInteger(afterSequence) && afterSequence >= 0, 400)
      await roomAccess(req, connectionId)
      ensure(attempt === selection && socket.connected)
      for (const room of socket.rooms) if (room.startsWith('chat:')) socket.leave(room)
      socket.join(chatRoom(connectionId))
      // Subscribe before taking the history watermark to avoid a gap.
      const current = await getConnection(req)
      ensure(attempt === selection && socket.connected)
      return { sequence: current.messageCount ?? 0, version: current.version }
    })
    socket.on('connection:leave', () => {
      selection++
      for (const room of socket.rooms) if (room.startsWith('chat:')) socket.leave(room)
    })
    handle('message:send', async (req, payload) => {
      const { connectionId, requestId, text } = payload
      ensure(Object.keys(payload).every(k => ['connectionId', 'requestId', 'text'].includes(k)), 400)
      ensure(socket.rooms.has(chatRoom(connectionId)), 403, 'Bạn chưa tham gia phòng này.')
      req.params = { id: connectionId }
      req.body = { requestId, text }
      const message = await sendMessage(req)
      return { message, messageId: message._id, sequence: message.sequence, createdAt: message.sentAt }
    })
  })
  return io
}
