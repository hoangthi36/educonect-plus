import { randomUUID } from 'node:crypto'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { activeRolesOf } from '../utils/safeUser.js'
import { afterCommit, collection, ensure, requiredText, transaction, scheduleRankRefresh, notify } from './domain.js'
import { postTokens } from './tokens.js'
import { verifiedTutor } from './verification.js'
import { activeConnectionFilter } from './connectionPairs.js'

export function hasContact(value) {
  const text = value.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\p{M}\p{Cf}]/gu, '')
  const compact = text.replace(/[\s_()\-.,:/]+/g, '')
  const mobile = /(?:\d[\d\s()\-.,:/]*\d)/g
  const hasMobile = [...text.matchAll(mobile)].some(([part]) => /^(?:0|84)[35789]\d{8}$/.test(part.replace(/\D/g, '')))
  const numbers = text.replace(/\b(?:[01]?\d|2[0-3])[:h][0-5]\d\b/g, ' gio ')
    .replace(/\b(\d[\d.,]*(?:\s\d{3})*)\s*(?:đ(?:ong)?|dong|vnd|k)(?=$|[\s,.;/])/g,
      (match, amount) => amount.replace(/\D/g, '').length < 9 ? ' hoc phi ' : match)
  return hasMobile || /(?:\p{Nd}[^\p{L}\p{Nd}]*){9}/u.test(numbers) || /@|https?:|www\s*\.|\bfb\b|\bface\s*book\b|\bzalo\b/.test(text)
    || /facebook|zalo|fbcom/.test(compact)
    || /[\p{L}\d-]+\.[a-z]{2,}(?:\b|\/)|\b\w+\s*\.\s*(?:com|vn|net|org|io|me|edu|app|co)\b/u.test(text)
}

const normalizeChat = value => value.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\p{M}\p{Cf}]/gu, '').replace(/đ/g, 'd')

export function hasDetailedAddress(value) {
  const text = normalizeChat(value).replace(/\s+/g, ' ')
  return /\b(?:so nha|ngo|ngach|hem|toa|chung cu|can ho)\b\s*[:.,-]?\s*[a-z0-9]/.test(text)
    || /\bdia chi\s*[:.,-]?\s*(?!(?:phuong|quan|huyen|thi xa|thanh pho|tinh)\b)[a-z0-9]/.test(text)
    || /\b(?:so|phong|toa)\s*(?:so\s*)?[:#.-]?\s*\d+[a-z0-9/-]*\b/.test(text)
    || /\b(?:phong|toa)\s+[a-z](?:\d+)?\b/.test(text)
    || /\b(?:duong|pho)\s+(?!(?:thang|tron|cong|kinh|cao|cheo|trung|phan|gap|parabol|hyperbol|elip)\b)[a-z0-9]/.test(text)
    || /\b\d+[a-z]?(?:\/\d+[a-z]?)*\s+(?:nguyen|tran|le|pham|hoang|huynh|phan|vo|vu|dang|bui|do|dinh|ly)\s+[a-z]+\b/.test(text)
}

function phoneFragment(value) {
  const text = normalizeChat(value).replace(/^(?:(?:so dien thoai|dien thoai|sdt|lien he|so cua (?:minh|toi|em|anh|chi))\s*(?:la\s*)?[:=-]?\s*)/, '')
  // A fragment must contain only digits/separators. Class, schedule and fee text
  // breaks the chain rather than contributing unrelated numbers to a phone.
  if (!/^\+?[\d\s().,/_-]+$/.test(text)) return null
  return text.replace(/\D/g, '') || null
}

export function hasSplitPhone(value, recent = []) {
  let digits = phoneFragment(value)
  if (!digits) return false
  for (const previous of recent) {
    const fragment = phoneFragment(previous.text ?? '')
    if (!fragment) break
    digits = fragment + digits
    if (/^(?:0|84)[35789]\d{8}$/.test(digits)) return true
    if (digits.length > 11) break
  }
  return false
}

function filtered(value, field, limit = 1000) {
  const text = requiredText(value, field, limit)
  ensure(!hasContact(text), 400, 'Hãy bỏ số điện thoại, email, đường dẫn hoặc tài khoản mạng xã hội.')
  ensure(!hasDetailedAddress(text), 400, 'Không chia sẻ địa chỉ chi tiết trước khi xác nhận học. Chỉ ghi phường/quận.')
  return text
}

export function participant(req) {
  return { [req.activeRole + 'Id']: req.authUser.id }
}

export async function getConnection(req, session) {
  const record = await collection('connections').findOne({ _id: req.params.id, ...participant(req) }, { session })
  ensure(record, 404, 'Không tìm thấy kết nối.')
  return record
}

export async function checkPair(pair, session) {
  const parent = await User.findById(pair.parentId).session(session)
  ensure(parent?.accountStatus === 'active' && activeRolesOf(parent).includes('parent'), 404, 'Hồ sơ không khả dụng.')
  ensure(await verifiedTutor(pair.tutorId, session), 403, 'Chưa đủ quyền mở kết nối. Kiểm tra xác minh gia sư.')
}

export function sendRequest(req) {
  const target = req.body?.targetId
  const senderId = req.authUser.id
  ensure(typeof target === 'string' && isObjectIdOrHexString(target) && target.toLowerCase() !== senderId, 400, 'Kiểm tra lại mã tài khoản.')
  const pair = { ...participant(req), [req.activeRole === 'parent' ? 'tutorId' : 'parentId']: target.toLowerCase() }
  const key = pair.parentId + ':' + pair.tutorId
  const requestId = requiredText(req.body.requestId, 'requestId', 100)
  ensure(/^[a-zA-Z0-9_-]{1,64}$/.test(requestId), 400, 'Mã yêu cầu không hợp lệ.')
  // Old clients can still reference migrated posts; all writes use one schema.
  const sourcePostId = req.sourcePostId ?? req.body?.postId
  const postVersion = req.sourcePostVersion ?? req.body?.postVersion
  if (sourcePostId !== undefined) ensure(typeof sourcePostId === 'string' && Number.isSafeInteger(postVersion), 400)
  else ensure(postVersion === undefined, 400)
  const targetRole = req.activeRole === 'parent' ? 'tutor' : 'parent'
  const keyId = senderId + ':' + req.activeRole + ':' + requestId
  return transaction(async session => {
    const requests = collection('connections')
    const receipts = collection('connectionRequests')
    const old = await receipts.findOne({ _id: keyId }, { session })
    if (old) {
      ensure(old.pairKey === key && (old.sourcePostId ?? old.postId) === sourcePostId && old.postVersion === postVersion)
      return requests.findOne({ _id: old.connectionId }, { session })
    }
    const source = sourcePostId ? { sourcePostId, postVersion } : {}
    const existing = await requests.findOne({ ...pair, ...activeConnectionFilter }, { session, sort: { createdAt: 1, _id: 1 } })
    if (existing) {
      await receipts.insertOne({ _id: keyId, pairKey: key, connectionId: existing._id, ...source }, { session })
      return existing
    }
    const id = randomUUID()
    // Bind the receipt and the author to the exact post the sender saw.
    if (sourcePostId !== undefined) {
      const filter = { _id: sourcePostId, authorId: target.toLowerCase(), authorRole: targetRole, status: 'published', deletedAt: null }
      if (postVersion !== undefined) filter.version = postVersion
      const result = await collection('posts').updateOne(filter, { $inc: { interests: 1 } }, { session })
      ensure(result.modifiedCount, 409, 'Bài đã thay đổi hoặc đóng. Hãy xem lại bảng tin.')
    }
    await receipts.insertOne({ _id: keyId, pairKey: key, connectionId: id, ...source }, { session })
    await checkPair(pair, session)
    const record = { _id: id, ...source, ...pair, pairKey: key, senderId, status: 'pending', version: 0, createdAt: new Date() }
    // Retain the unique reservation on installations awaiting manual duplicate review.
    // Reuse a stale reservation only after its former connection has ended.
    const reservation = await collection('activePairs').findOne({ _id: key }, { session })
    if (reservation) {
      ensure(!await requests.findOne({ _id: reservation.connectionId, ...activeConnectionFilter }, { session }))
      await collection('activePairs').updateOne({ _id: key, connectionId: reservation.connectionId }, { $set: { connectionId: id } }, { session })
    } else await collection('activePairs').insertOne({ _id: key, connectionId: id }, { session })
    await requests.insertOne(record, { session })
    await notify('request:' + id, target.toLowerCase(), 'request', id, session, targetRole)
    afterCommit(session, 'connection:changed', record)
    return record
  }).catch(async error => {
    if (error.code !== 'CONFLICT') throw error
    // A simultaneous request in either direction won the unique pair reservation.
    const existing = await collection('connections').findOne({ ...pair, ...activeConnectionFilter }, { sort: { createdAt: 1, _id: 1 } })
    if (!existing) throw error
    // Record this request's receipt as well; future retries keep its original result.
    return sendRequest(req)
  })
}

export function transition(req) {
  const actor = req.authUser.id
  const { action, version, content, schedule, fee } = req.body ?? {}
  return transaction(async session => {
    const c = await getConnection(req, session)
    const posting = type => postTokens({ tutorId: c.tutorId, parentId: c.parentId, reference: c._id, type }, session)
    const next = { version: c.version + 1 }
    const other = actor === c.parentId ? c.tutorId : c.parentId
    ensure(c.version === version)
    if (action === 'accept' || action === 'decline') {
      ensure(c.senderId !== actor, 403, 'Chỉ người nhận được phản hồi.')
      ensure(c.status === 'pending')
      if (action === 'accept') {
        await checkPair(c, session)
        await posting('hold')
        next.status = 'chat'
      } else next.status = 'declined'
    } else {
      ensure(c.status === 'chat')
      if (action !== 'close') await checkPair(c, session)
      if (action === 'close') {
        await posting('release')
        next.status = 'closed'
        next.proposal = null
      } else if (action === 'propose') {
        ensure(Number.isSafeInteger(fee) && fee > 0 && !hasContact(String(fee)), 400, 'Học phí không hợp lệ.')
        filtered(requiredText(content, 'content') + ' ' + requiredText(schedule, 'schedule'), 'proposal', 2001)
        next.proposal = { id: randomUUID(), author: actor, content: filtered(content, 'content'),
          schedule: filtered(schedule, 'schedule'), fee }
      } else {
        ensure(['revise', 'confirm'].includes(action) && c.proposal && c.proposal.id === req.body.proposalId)
        ensure(c.proposal.author !== actor, 403, 'Chỉ người nhận được xác nhận.')
        if (action === 'revise') next.proposal = null
        else {
          await posting('consume')
          next.status = 'confirmed'
          next.confirmedAt = new Date()
          await collection('teachingRecords').insertOne({
            _id: c._id, connectionId: c._id, parentId: c.parentId, tutorId: c.tutorId,
            status: 'active', confirmedAt: next.confirmedAt, proposal: c.proposal,
          }, { session })
          await scheduleRankRefresh(c.tutorId, 'confirmed', session)
        }
      }
    }
    if (['declined', 'closed'].includes(next.status)) {
      await collection('activePairs').deleteOne({ _id: c.pairKey, connectionId: c._id }, { session })
    }
    const updated = await collection('connections').findOneAndUpdate({ _id: c._id, version },
      { $set: next }, { session, returnDocument: 'after' })
    ensure(updated)
    afterCommit(session, ['propose', 'revise'].includes(action) ? 'proposal:changed' : 'connection:changed', updated)
    if (action === 'confirm') afterCommit(session, 'teaching:changed', updated)
    await notify('connection:' + c._id + ':' + next.version, other, action, c._id, session, other === c.tutorId ? 'tutor' : 'parent')
    return updated
  })
}

export function sendMessage(req, attachment) {
  return transaction(async session => {
    const c = await getConnection(req, session)
    const confirmed = c.status === 'confirmed'
    ensure(confirmed || c.status === 'chat', 403, 'Chat đang khóa.')
    await checkPair(c, session)
    const senderId = req.authUser.id
    const key = requiredText(attachment ? req.get('x-request-id') : req.body?.requestId, 'requestId', 100)
    ensure(/^[a-zA-Z0-9_-]+$/.test(key), 400)
    const receipts = collection('messageRequests')
    const keyId = c._id + ':' + senderId + ':' + key
    const prior = await receipts.findOne({ _id: keyId }, { session })
    if (!attachment) ensure(Object.keys(req.body).every(k => ['text','requestId'].includes(k)), 400, 'Chỉ gửi văn bản.')
    if (prior) {
      const saved = await collection('messages').findOne({ _id: prior.messageId }, { session })
      if (attachment) {
        const original = await collection('chatFiles').findOne({ _id: prior.messageId }, { session })
        ensure(original && attachment.bytes.equals(Buffer.from(original.bytes.buffer)))
      } else {
        ensure(typeof req.body.text === 'string' && saved?.text === req.body.text.trim(), 409, 'Mã gửi đã dùng cho nội dung khác.')
      }
      return saved
    }
    const id = randomUUID()
    await receipts.insertOne({ _id: keyId, messageId: id }, { session })
    const message = { _id: id, connectionId: c._id, senderId, sentAt: new Date() }
    if (attachment) {
      ensure(confirmed, 403, 'Tệp chỉ mở sau xác nhận học.')
      await collection('chatFiles').insertOne({ _id: id, connectionId: c._id, ...attachment }, { session })
      message.mime = attachment.mime
    } else {
      message.text = confirmed ? requiredText(req.body.text, 'text') : filtered(req.body.text, 'text')
      if (!confirmed) {
        const recent = await collection('messages').find({ connectionId: c._id, senderId }, { session, projection: { text: 1 } })
          .sort({ sequence: -1 }).limit(12).toArray()
        ensure(!hasSplitPhone(message.text, recent), 400, 'Không chia số điện thoại thành nhiều tin trước khi xác nhận học.')
      }
    }
    const updated = await collection('connections').findOneAndUpdate({ _id: c._id, status: c.status },
      { $inc: { messageCount: 1 } }, { session, returnDocument: 'after' })
    ensure(updated)
    message.sequence = updated.messageCount
    await collection('messages').insertOne(message, { session })
    const recipientRole = req.activeRole === 'parent' ? 'tutor' : 'parent'
    const recipientId = recipientRole === 'tutor' ? c.tutorId : c.parentId
    await notify('message:' + id, recipientId, 'messageReceived', c._id, session, recipientRole)
    afterCommit(session, 'message:created', message)
    return message
  })
}
