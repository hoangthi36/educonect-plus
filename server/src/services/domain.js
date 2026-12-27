import mongoose from 'mongoose'
import { EventEmitter } from 'node:events'
import { HttpError, validationError } from '../utils/httpError.js'

export const collection = name => mongoose.connection.db.collection(name)

export function ensure(condition, status = 409, message = 'Trạng thái đã thay đổi. Vui lòng tải lại.') {
  if (!condition) throw new HttpError(status, 'DOMAIN_' + status, message)
}

export function requiredText(value, key, limit = 1000) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) {
    throw validationError({ [key]: 'Cần nội dung hợp lệ, tối đa ' + limit + ' ký tự.' })
  }
  return value.trim()
}

export const committed = new EventEmitter()
const pending = new WeakMap()

export function afterCommit(session, event, data) {
  pending.get(session)?.push({ event, data })
}

export function reportChanged(session, record) {
  if (record?.reporterId) afterCommit(session, 'report:changed', {
    recipientRole: record.reporterRole, recipientId: record.reporterId,
  })
}

export async function transaction(work) {
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(() => {
      // MongoDB may retry this callback. Discard events from aborted attempts.
      pending.set(session, [])
      return work(session)
    })
    for (const change of pending.get(session)) committed.emit('change', change)
    return result
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'CONFLICT', 'Sự kiện đã được xử lý.')
    if (error.code === 20) throw new HttpError(503, 'TRANSACTIONS_REQUIRED', 'Cần MongoDB hỗ trợ giao dịch.')
    throw error
  } finally {
    pending.delete(session)
    await session.endSession()
  }
}

export async function scheduleRankRefresh(tutorId, reason, session) {
  await collection('rankingJobs').updateOne({ _id: 'tutor:' + tutorId }, {
    $inc: { revision: 1 }, $set: { accountId: tutorId, subjectRole: 'tutor', reason, dueAt: new Date() },
  }, { upsert: true, session })
}

export async function notify(key, recipientId, type, reference, session, recipientRole) {
  afterCommit(session, 'notification:changed', { recipientRole, recipientId })
  await collection('notifications').insertOne({
    _id: key, recipientId, recipientRole, type, reference, createdAt: new Date(),
  }, { session })
}

export async function notifyCaseAdmins(caseId, session) {
  const admins = await collection('users').find({ role: 'admin', accountStatus: 'active' },
    { session, projection: { _id: 1 } }).toArray()
  for (const admin of admins) {
    const recipientId = String(admin._id)
    const result = await collection('notifications').updateOne({ _id: `case:${caseId}:admin:${recipientId}` }, {
      $setOnInsert: { recipientId, recipientRole: 'admin', type: 'caseOpened', reference: caseId, createdAt: new Date() },
    }, { upsert: true, session })
    if (result.upsertedCount) afterCommit(session, 'notification:changed', { recipientId, recipientRole: 'admin' })
  }
}
