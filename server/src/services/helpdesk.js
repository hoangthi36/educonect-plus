import { randomUUID } from 'node:crypto'
import { afterCommit, collection, ensure, requiredText, transaction } from './domain.js'
import { recordAdminAudit } from './adminAudit.js'
import { defaultQuestions } from './questions.js'

export async function getQuestions(session) {
  return await collection('faq').findOne({ _id: 'public' }, { session }) ?? {
    _id: 'public', version: 0, items: defaultQuestions.map(([role, title, answer], i) => ({
      id: 'default-' + i, role, title, answer,
    })),
  }
}

export function saveQuestion(body, actorId) {
  return transaction(async session => {
    const previous = await getQuestions(session)
    ensure(body?.version === previous.version, 409, 'FAQ đã thay đổi. Hãy tải lại danh sách.')
    const before = previous.items.find(item => item.id === body.id)
    ensure(before || (!body.id && !body.remove), 404, 'Không tìm thấy câu hỏi.')
    const id = before?.id ?? randomUUID()
    let after = null
    if (!body.remove) {
      ensure(['all', 'parent', 'tutor'].includes(body.role), 400, 'Chọn đúng nhóm người đọc.')
      after = {
        id, role: body.role, title: requiredText(body.title, 'title', 200),
        answer: requiredText(body.answer, 'answer', 2000),
      }
    }
    const items = before ? previous.items.map(item => item.id === id ? after : item).filter(Boolean)
      : [...previous.items, after]
    const next = { _id: 'public', version: previous.version + 1, items }
    await collection('faq').replaceOne({ _id: 'public' }, next, { session, upsert: true })
    await recordAdminAudit({
      actorId, targetType: 'faq', targetId: id, action: !after ? 'delete' : before ? 'edit' : 'create',
      reason: 'Cập nhật hướng dẫn công khai', before: before ?? null, after,
    }, session)
    return next
  })
}

export function replyToSupport(id, body, user, role) {
  const text = requiredText(body?.text, 'text', 2000)
  const requestId = requiredText(body.requestId, 'requestId', 80)
  return transaction(async session => {
    const tickets = collection('supportTickets')
    const query = { _id: id, requesterId: user.id, requesterRole: role }
    const ticket = await tickets.findOne(query, { session })
    ensure(ticket, 404, 'Không tìm thấy yêu cầu hỗ trợ.')
    const prior = ticket.messages?.find(message => message.requestId === requestId)
    if (prior) {
      ensure(prior.text === text)
      return
    }
    ensure(ticket.status !== 'closed', 409, 'Yêu cầu đã đóng.')
    const now = new Date()
    await tickets.updateOne(query, {
      $push: { messages: { id: randomUUID(), requestId, senderId: user.id, senderRole: role, senderName: user.name, text, createdAt: now } },
      $set: { updatedAt: now, resolvedAt: null, status: ticket.assigneeId ? 'in_progress' : 'open' },
      $inc: { version: 1 },
    }, { session })
    afterCommit(session, 'support:changed', { recipientId: user.id, recipientRole: role })
  })
}
