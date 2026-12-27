import { randomUUID } from 'node:crypto'
import { isObjectIdOrHexString } from 'mongoose'
import User from '../models/User.js'
import { activeRolesOf } from '../utils/safeUser.js'
import { afterCommit, collection, ensure, requiredText, transaction, scheduleRankRefresh, notify } from './domain.js'
import { postTokens } from './tokens.js'
import { verifiedTutor } from './verification.js'

export function hasContact(value) {
  const text = value.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\p{M}\p{Cf}]/gu, '')
  const compact = text.replace(/[\s_()\-.,:/]+/g, '')
  return /(?:\p{Nd}[^\p{L}\p{Nd}]*){9}/u.test(text) || /@|https?:|www\s*\.|\bfb\b|\bface\s*book\b|\bzalo\b/.test(text)
    || /facebook|zalo|fbcom/.test(compact)
    || /[\p{L}\d-]+\.[a-z]{2,}(?:\b|\/)|\b\w+\s*\.\s*(?:com|vn|net|org|io|me|edu|app|co)\b/u.test(text)
}

function filtered(value, field) {
  const text = requiredText(value, field)
  ensure(!hasContact(text), 400, 'Hãy bỏ số điện thoại, email, đường dẫn hoặc tài khoản mạng xã hội.')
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
  const keyId = senderId + ':' + req.activeRole + ':' + requestId
  return transaction(async session => {
    const requests = collection('connections')
    const receipts = collection('connectionRequests')
    const old = await receipts.findOne({ _id: keyId }, { session })
    if (old) {
      ensure(old.pairKey === key && old.sourcePostId === req.sourcePostId)
      return requests.findOne({ _id: old.connectionId }, { session })
    }
    const id = randomUUID()
    // Only the post controller supplies this property, never the request body.
    const source = req.sourcePostId ? { sourcePostId: req.sourcePostId } : {}
    if (source.sourcePostId) {
      const post = await collection('posts').findOne({
        _id: source.sourcePostId, authorId: target, status: 'published', deletedAt: null,
      }, { session, projection: { _id: 1 } })
      ensure(post, 409, 'Bài đăng không còn công khai.')
    }
    await receipts.insertOne({ _id: keyId, pairKey: key, connectionId: id, ...source }, { session })
    await checkPair(pair, session)
    const record = { _id: id, ...source, ...pair, pairKey: key, senderId, status: 'pending', version: 0, createdAt: new Date() }
    await collection('activePairs').insertOne({ _id: key, connectionId: id }, { session })
    await requests.insertOne(record, { session })
    afterCommit(session, 'connection:changed', record)
    return record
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
    }
    const updated = await collection('connections').findOneAndUpdate({ _id: c._id, status: c.status },
      { $inc: { messageCount: 1 } }, { session, returnDocument: 'after' })
    ensure(updated)
    message.sequence = updated.messageCount
    await collection('messages').insertOne(message, { session })
    afterCommit(session, 'message:created', message)
    return message
  })
}
