import { afterCommit, collection, ensure, notify, requiredText, transaction } from './domain.js'

const active = ['open', 'in_review', 'pending_supplement']
const participants = { parent: 'parentId', tutor: 'tutorId' }

export async function listActions(id, role) {
  const [cases, refunds] = await Promise.all([
    collection('moderationCases').find({ primaryGroup: { $exists: true }, subjectAccountId: id, subjectRole: role })
      .sort({ createdAt: -1 }).toArray(),
    collection('refundRequests').find({ [participants[role]]: id, status: { $in: ['pending', 'pending_execution'] } })
      .sort({ createdAt: -1 }).toArray(),
  ])
  // Never expose the reporter, private notes, uploaded files or internal decision data.
  return {
    cases: cases.map(c => ({
      id: c._id, status: c.status, open: active.includes(c.status), createdAt: c.createdAt,
      items: (c.items || []).map(({ itemId, reasonCode, label, description }) => ({ itemId, reasonCode, label, description })),
      replies: c.replies ?? [], result: c.publicConclusion || '',
    })),
    refunds: refunds.map(r => ({
      id: r._id, teachingId: r.teachingId, caseId: r.caseId, confirmed: Boolean(r[role + 'ConfirmedAt']),
    })),
  }
}

export function replyToCase(caseId, id, role, body) {
  const text = requiredText(body?.text, 'text', 2000)
  const requestId = requiredText(body.requestId, 'requestId', 80)
  const itemId = requiredText(body.itemId, 'itemId', 100)
  const fileId = body.fileId ? requiredText(body.fileId, 'fileId', 100) : null
  return transaction(async session => {
    const cases = collection('moderationCases')
    const doc = await cases.findOne({ primaryGroup: { $exists: true }, _id: caseId, subjectAccountId: id, subjectRole: role }, { session })
    ensure(doc, 404, 'Không tìm thấy vụ việc.')
    const prior = doc.replies?.find(r => r.requestId === requestId)
    if (prior) {
      ensure(prior.text === text && prior.itemId === itemId && prior.fileId === fileId)
      return prior
    }
    ensure(active.includes(doc.status), 409, 'Vụ việc đã đóng.')
    ensure(doc.items.some(i => i.itemId === itemId), 400, 'Chọn đúng mục cần giải trình.')
    if (fileId) {
      const file = await collection('reportEvidence').updateOne(
        { _id: fileId, uploaderId: id, uploaderRole: role, caseId: null },
        { $set: { caseId, kind: 'reply' } }, { session })
      ensure(file.modifiedCount, 400, 'Tệp không hợp lệ hoặc đã sử dụng.')
    }
    const reply = { requestId, itemId, text, fileId, createdAt: new Date() }
    await cases.updateOne({ _id: caseId }, {
      $push: { replies: reply }, $inc: { version: 1 }, $set: { updatedAt: reply.createdAt },
    }, { session })
    afterCommit(session, 'report:changed', { recipientId: id, recipientRole: role })
    return reply
  })
}

export function confirmRefund(requestId, id, role) {
  return transaction(async session => {
    const table = collection('refundRequests')
    const r = await table.findOne({ _id: requestId, [participants[role]]: id }, { session })
    ensure(r, 404, 'Không tìm thấy yêu cầu.')
    const key = role + 'Confirmed'
    if (r[key + 'At']) return
    ensure(['pending', 'pending_execution'].includes(r.status), 409, 'Yêu cầu đã đóng.')
    const now = new Date()
    const legacy = !r.requiresConsent
    const patch = { [key]: true, [key + 'At']: now, updatedAt: now, requiresConsent: true, status: 'pending' }
    if (legacy) patch[role === 'parent' ? 'tutorConfirmed' : 'parentConfirmed'] = false
    await table.updateOne({ _id: requestId }, { $set: patch, $inc: { version: 1 } }, { session })
    afterCommit(session, 'report:changed', { recipientId: id, recipientRole: role })
  })
}

export async function inviteSubject(doc, session) {
  await notify('reply:' + doc._id, doc.subjectAccountId, 'caseReplyRequested', doc._id, session, doc.subjectRole)
}
