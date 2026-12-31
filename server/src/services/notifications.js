import { afterCommit, collection, ensure } from './domain.js'

export function notificationScope(user, role) {
  const scope = { recipientId: user.id, recipientRole: role }
  if (role === 'admin') {
    const excluded = []
    if (!user.adminPermissions.includes('tokens')) excluded.push('paymentPaid', 'sandboxPaymentPaid')
    if (!user.adminPermissions.includes('cases')) excluded.push('reviewReported')
    if (excluded.length) scope.type = { $nin: excluded }
  }
  return scope
}

export async function listNotifications(user, role, query = {}) {
  const scope = notificationScope(user, role)
  const limit = Number(query.limit ?? 20)
  ensure(Number.isSafeInteger(limit) && limit >= 1 && limit <= 50, 400, 'Giới hạn thông báo không hợp lệ.')
  let position = {}
  if (query.cursor !== undefined) {
    ensure(typeof query.cursor === 'string' && query.cursor.length <= 1024, 400)
    let cursor
    try { cursor = JSON.parse(Buffer.from(query.cursor, 'base64url').toString('utf8')) } catch { ensure(false, 400) }
    ensure(typeof cursor?.id === 'string' && cursor.id.length <= 300 &&
      typeof cursor.createdAt === 'string' && Number.isFinite(Date.parse(cursor.createdAt)), 400, 'Mốc thông báo không hợp lệ.')
    const createdAt = new Date(cursor.createdAt)
    position = { $or: [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: cursor.id } }] }
  }
  const notices = collection('notifications')
  const [rows, unreadCount] = await Promise.all([
    notices.find({ ...scope, ...position }, { projection: { type: 1, reference: 1, createdAt: 1, readAt: 1 } })
      .sort({ createdAt: -1, _id: -1 }).limit(limit + 1).toArray(),
    notices.countDocuments({ ...scope, readAt: null }),
  ])
  const items = rows.slice(0, limit)
  const last = items.at(-1)
  return { items, unreadCount, nextCursor: rows.length > limit
    ? Buffer.from(JSON.stringify({ id: last._id, createdAt: last.createdAt })).toString('base64url') : null }
}

export async function markNotificationsRead(user, role, ids, session) {
  ensure(Array.isArray(ids) && ids.length > 0 && ids.length <= 50 &&
    ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 300), 400, 'Danh sách thông báo không hợp lệ.')
  const result = await collection('notifications').updateMany({
    ...notificationScope(user, role), _id: { $in: ids }, readAt: null,
  }, { $set: { readAt: new Date() } }, { session })
  if (result.modifiedCount) afterCommit(session, 'notification:changed', { recipientId: user.id, recipientRole: role })
  return { updated: result.modifiedCount }
}
