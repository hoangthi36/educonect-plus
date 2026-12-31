import { afterCommit, collection, ensure, notify, requiredText, scheduleRankRefresh, transaction } from './domain.js'
import { participant } from './connections.js'
import { ingestFinalReviewInputs } from './ranking.js'

const criteria = ['clarity', 'preparation', 'commitment', 'support', 'progress']

// Rating is recorded immediately; only exceptional public text needs moderation.
export function finalResponse(input) {
  ensure(input?.formVersion === 'criteria-v2', 409, 'Biểu mẫu đã thay đổi.')
  const answers = input.answers
  ensure(answers && typeof answers === 'object' && !Array.isArray(answers) &&
    Object.keys(answers).length === criteria.length && criteria.every(key => {
      const value = answers[key]
      return value === null || (Number.isInteger(value) && value >= 1 && value <= 5)
    }), 400, 'Trả lời đủ 5 tiêu chí bằng sao hoặc chọn chưa đủ cơ sở.')
  ensure(!input.noLesson || criteria.every(key => answers[key] === null), 400, 'Chưa học thì chưa thể chấm sao.')
  const comment = input.comment ? requiredText(input.comment, 'comment') : ''
  const explanation = input.explanation ? requiredText(input.explanation, 'explanation') : ''
  const scoredCount = criteria.filter(key => Number.isInteger(answers[key])).length
  ensure(scoredCount >= 3 || comment || explanation, 400, 'Cần nhận xét hoặc lý do chưa thể đánh giá.')
  return { formVersion: 'criteria-v2', answers, comment, explanation, noLesson: input.noLesson === true,
    shareComment: Boolean(comment && input.shareComment === true) }
}

async function queueFinal(record, input, session) {
  const response = finalResponse(input)
  await collection('finalReviewInputs').insertOne({
    _id: record._id, teachingId: record._id, parentId: record.parentId, tutorId: record.tutorId,
    periodKey: 'FINAL', submittedAt: new Date(), ...response,
  }, { session })
  await scheduleRankRefresh(record.tutorId, 'final_review', session)
  await ingestFinalReviewInputs(record.tutorId, session)
}

export function endTeaching(req) {
  const actor = req.authUser.id
  const byParent = req.activeRole === 'parent'
  return transaction(async session => {
    const table = collection('teachingRecords')
    const record = await table.findOne({ _id: req.params.id, ...participant(req) }, { session })
    ensure(record, 404, 'Không tìm thấy lớp.')
    if (record.status === 'ended') return { status: record.status, endedAt: record.endedAt, endedBy: record.endedBy }
    ensure(record.status === 'active')
    const endedAt = new Date()
    const end = { status: 'ended', endedAt, endedBy: actor }
    const reason = byParent ? '' : requiredText(req.body?.reason, 'reason')
    if (byParent) await queueFinal(record, req.body?.review, session)
    const result = await table.updateOne({ _id: record._id, status: 'active' }, {
      $set: { ...end, privateReason: reason, finalRequested: !byParent },
      $unset: { nextReminderAt: '' },
    }, { session })
    ensure(result.modifiedCount === 1)
    afterCommit(session, 'teaching:changed', record)
    await collection('connections').updateOne({ _id: record.connectionId }, { $set: { endedAt } }, { session })
    await collection('activePairs').deleteOne({ _id: record.parentId + ':' + record.tutorId, connectionId: record.connectionId }, { session })
    await notify('end:' + record._id, byParent ? record.tutorId : record.parentId, 'teachingEnded', record._id, session, byParent ? 'tutor' : 'parent')
    if (!byParent) await notify('final:' + record._id, record.parentId, 'finalReviewRequested', record._id, session, 'parent')
    return end
  })
}

export function submitFinal(req) {
  return transaction(async session => {
    const record = await collection('teachingRecords').findOne({ _id: req.params.id, parentId: req.authUser.id }, { session })
    ensure(record, 404, 'Không tìm thấy lớp.')
    ensure(record.status === 'ended' && record.finalRequested)
    await queueFinal(record, req.body, session)
    afterCommit(session, 'teaching:changed', record)
    await collection('teachingRecords').updateOne({ _id: record._id }, { $set: { finalRequested: false } }, { session })
  })
}

export async function mayRemind(teachingId, session) {
  return Boolean(await collection('teachingRecords').findOne({ _id: teachingId, status: 'active' },
    { projection: { _id: 1 }, session }))
}
