import User from '../models/User.js'
import { collection, ensure, scheduleRankRefresh } from './domain.js'

export const REQUIRED_DOC_KINDS = new Set(['identity', 'portrait', 'cv'])
export const OPTIONAL_DOC_KINDS = new Set(['student', 'degree', 'certificate'])

export function hasRequiredDocuments(documents) {
  return [...REQUIRED_DOC_KINDS].every(kind => documents.some(doc => doc.kind === kind))
}

export function canApproveDocuments(documents) {
  return hasRequiredDocuments(documents) &&
    documents.every(doc => !REQUIRED_DOC_KINDS.has(doc.kind) || doc.status === 'verified')
}

// Internal UC10 contract. Serialize decisions on the user, including reversals.
export async function applyTutorIncident(tutorId, incidentId, revision, confirmed, session) {
  ensure(session?.inTransaction() && typeof confirmed === 'boolean' && typeof incidentId === 'string' &&
    incidentId.length && Number.isSafeInteger(revision) && revision > 0, 400)
  const key = tutorId + ':' + incidentId
  const previous = await collection('incidentEffects').findOne({ _id: key }, { session })
  if (previous && previous.revision >= revision) return false
  await collection('incidentEffects').updateOne({ _id: key }, { $set: { revision, confirmed } }, { session, upsert: true })
  const user = await User.findByIdAndUpdate(tutorId, {
    [confirmed ? '$addToSet' : '$pull']: { tutorIncidents: incidentId },
  }, { session, returnDocument: 'after' })
  ensure(user && user.role !== 'admin', 404)
  await scheduleRankRefresh(tutorId, 'incident', session)
  return true
}

export async function verifiedTutor(id, session) {
  const user = await User.findById(id).session(session ?? null)
  if (!user || user.accountStatus !== 'active' || user.tutorIncidents.length >= 4 || user.deletedRoles?.includes('tutor')) return null
  const decision = await collection('verification').findOne({ _id: id, status: 'verified' }, { session })
  return decision ? user : null
}

export function checkFile(buffer) {
  ensure(Buffer.isBuffer(buffer) && buffer.length > 8, 400, 'Thiếu nội dung tệp.')
  const hex = buffer.subarray(0, 8).toString('hex')
  if (hex.startsWith('ffd8ff')) return 'image/jpeg'
  if (hex === '89504e470d0a1a0a') return 'image/png'
  if (hex.startsWith('255044462d')) return 'application/pdf'
  ensure(false, 400, 'Chỉ nhận JPG, PNG hoặc PDF.')
}
