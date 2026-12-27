import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { activeRolesOf, profileOf } from '../utils/safeUser.js'
import { HttpError } from '../utils/httpError.js'
import User from '../models/User.js'
import { collection, ensure, scheduleRankRefresh } from './domain.js'

export const requiredKinds = ['portrait', 'identity', 'identityBack', 'cv']
export const extras = ['student', 'degree', 'certificate']
export const REQUIRED_DOC_KINDS = new Set(requiredKinds)
export const OPTIONAL_DOC_KINDS = new Set(extras)

export async function tokenPurchaseEligibility(id, session, { enabled = true, required = false } = {}) {
  const user = await User.findById(id).session(session ?? null)
  const decision = await collection('verification').findOne({ _id: id, status: 'verified' }, { session })
  const missing = []
  if (!user || user.accountStatus !== 'active' || !activeRolesOf(user).includes('tutor'))
    missing.push({ code: 'account', label: 'Cần tài khoản gia sư đang hoạt động.', href: '/account/profile' })
  if (user?.tutorIncidents.length >= 4)
    missing.push({ code: 'restricted', label: 'Vai trò gia sư đang bị hạn chế.', href: '/support' })
  if (!decision) missing.push({ code: 'verification', label: 'Cần được duyệt bộ tài liệu bắt buộc.', href: '/tutor/dashboard' })
  if (!enabled) missing.push({ code: 'payment', label: 'Thanh toán chưa được cấu hình.', href: '/support' })
  if (required && missing.length) throw Object.assign(new HttpError(403, 'TOKEN_PURCHASE_INELIGIBLE', 'Chưa đủ điều kiện mua Token.'), { missing })
  return { eligible: missing.length === 0, missing }
}

// Upload, submission and approval contend on one owner lock, including retries.
export async function lockRequiredVerification(owner, session) {
  await collection('verificationLocks').updateOne({ _id: owner }, { $inc: { revision: 1 } }, { upsert: true, session })
  const approved = await collection('verification').findOne({ _id: owner, status: 'verified' }, { session })
    || await collection('verificationHistory').findOne({ owner, group: 'main', status: 'verified' }, { session })
  ensure(!approved, 409, 'Bộ tài liệu bắt buộc đã được duyệt; không được nộp hoặc duyệt lại.')
}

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
  const profile=profileOf(user,'tutor')
  return decision && profile?.location && profile.offers?.length ? user : null
}

export function checkFile(buffer) {
  ensure(Buffer.isBuffer(buffer) && buffer.length > 8, 400, 'Thiếu nội dung tệp.')
  const hex = buffer.subarray(0, 8).toString('hex')
  if (hex.startsWith('ffd8ff')) return 'image/jpeg'
  if (hex === '89504e470d0a1a0a') return 'image/png'
  if (hex.startsWith('255044462d')) return 'application/pdf'
  ensure(false, 400, 'Chỉ nhận JPG, PNG hoặc PDF.')
}

export async function validateDocument(kind, bytes) {
  const mime = checkFile(bytes)
  const pdf = mime==='application/pdf'
  if (requiredKinds.includes(kind)) ensure(pdf === (kind==='cv'),400,'CV phải là PDF, ảnh chân dung và CCCD phải là JPG/PNG.')
  try {
    if(pdf){
      const file=await PDFDocument.load(bytes,{throwOnInvalidObject:true,updateMetadata:false})
      ensure(file.getPageCount()>0,400)
    } else {
      await sharp(bytes,{limitInputPixels:25000000,failOn:'warning'}).resize(320).toBuffer()
    }
  } catch { ensure(false,400,'Tệp hỏng, quá lớn hoặc không đọc được.') }
  return mime
}

export async function publishPortrait(record,session) {
  const portrait=record.documents.find(d=>d.kind==='portrait')
  const source=await collection('verificationFiles').findOne({_id:portrait.id,owner:record._id},{session})
  ensure(source,404)
  const bytes=await sharp(Buffer.from(source.bytes.buffer),{limitInputPixels:25000000}).rotate().resize(320,320).jpeg().toBuffer()
  await collection('portraits').replaceOne({_id:record._id},{bytes,version:record.version},{upsert:true,session})
}
