import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { profileOf } from '../utils/safeUser.js'
import User from '../models/User.js'
import { collection, ensure, scheduleRankRefresh } from './domain.js'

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
  if (!user || user.accountStatus !== 'active' || user.tutorIncidents.length >= 4) return null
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

export const requiredKinds = ['portrait','identity','identityBack','cv']
export const extras = ['student','degree','certificate']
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
