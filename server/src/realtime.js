import { Server } from 'socket.io'
import { authenticate } from './middleware/auth.js'
import { committed, ensure } from './services/domain.js'

const memberRoom = (role, id) => role + ':' + id

// Read the current session for each operation. The handshake snapshot can be stale.
async function identity(socket) {
  const { sessionStore, sessionID } = socket.request
  const session = await new Promise((resolve, reject) => {
    sessionStore.get(sessionID, (err, value) => err ? reject(err) : resolve(value))
  })
  const req = { session, originalUrl: '/socket.io', get: () => socket.data.role }
  await authenticate(req)
  if (socket.nsp.name === '/support-admin') {
    ensure(req.activeRole === 'admin' && req.authUser.adminPermissions.includes('support'), 403)
  } else ensure(['parent', 'tutor'].includes(req.activeRole), 403)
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

async function deliver(socket, room, event) {
  await authorize(socket)
  if (socket.connected && socket.rooms.has(room)) {
    // Never broadcast a connection record, wallet, request ID or file bytes.
    socket.emit(event, {})
  }
}

export async function attachRealtime(server, app, config) {
  const io = new Server(server, {
    transports: ['websocket'], maxHttpBufferSize: 16 * 1024,
    allowRequest: (req, done) => done(null, req.headers.origin === config.appOrigin),
  })
  io.engine.use(app.locals.sessionMiddleware)
  io.use(async (socket, next) => {
    try {
      const req = await identity(socket)
      const { expectedRole, expectedId } = socket.handshake.auth
      if (expectedRole || expectedId) ensure(expectedRole === req.activeRole && expectedId === req.authUser.id, 409)
      socket.data = { id: req.authUser.id, role: req.activeRole }
      next()
    } catch {
      next(new Error('Phiên đăng nhập không hợp lệ.'))
    }
  })

  const support = io.of('/support-admin')
  support.use(async (socket, next) => {
    try {
      const req = await identity(socket)
      socket.data = { id: req.authUser.id, role: req.activeRole }
      next()
    } catch { next(new Error('Không có quyền hỗ trợ.')) }
  })
  const sockets = io.of('/').sockets
  app.locals.invalidateSockets = (sessionId, role) => {
    for (const socket of sockets.values()) {
      if (socket.request.sessionID === sessionId && socket.data.role !== role) socket.disconnect(true)
    }
  }
  function publish({ event, data }) {
    if (event === 'support:changed') {
      for (const socket of support.sockets.values()) {
        authorize(socket).then(() => socket.emit(event, {})).catch(() => {})
      }
    }
    const rooms = []
    if (data.recipientId) rooms.push(memberRoom(data.recipientRole, data.recipientId))
    else {
      if (data.parentId) rooms.push(memberRoom('parent', data.parentId))
      if (data.tutorId) rooms.push(memberRoom('tutor', data.tutorId))
    }
    for (const room of rooms) {
      for (const id of io.of('/').adapter.rooms.get(room) ?? []) {
        const socket = sockets.get(id)
        if (socket) deliver(socket, room, event).catch(() => socket.leave(room))
      }
    }
  }
  committed.on('change', publish)
  const cleanup = setInterval(() => {
    for (const socket of [...sockets.values(), ...support.sockets.values()]) authorize(socket).catch(() => {})
  }, 30_000)
  cleanup.unref()
  server.once('close', () => {
    clearInterval(cleanup)
    committed.off('change', publish)
    delete app.locals.invalidateSockets
  })

  io.on('connection', socket => {
    socket.join(memberRoom(socket.data.role, socket.data.id))
  })
  return io
}
