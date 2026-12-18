import mongoose from 'mongoose'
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

export async function transaction(work) {
  const session = await mongoose.startSession()
  try {
    return await session.withTransaction(() => work(session))
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'CONFLICT', 'Sự kiện đã được xử lý.')
    if (error.code === 20) throw new HttpError(503, 'TRANSACTIONS_REQUIRED', 'Cần MongoDB hỗ trợ giao dịch.')
    throw error
  } finally { await session.endSession() }
}

export async function scheduleRankRefresh(tutorId, reason, session) {
  await collection('rankingJobs').updateOne({ _id: 'tutor:' + tutorId }, {
    $inc: { revision: 1 }, $set: { accountId: tutorId, subjectRole: 'tutor', reason, dueAt: new Date() },
  }, { upsert: true, session })
}

export async function notify(key, recipientId, type, reference, session, recipientRole) {
  await collection('notifications').insertOne({
    _id: key, recipientId, recipientRole, type, reference, createdAt: new Date(),
  }, { session })
}
