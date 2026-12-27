import { afterCommit, collection, ensure, requiredText, scheduleRankRefresh } from './domain.js'

const changes = {
  purchase: { available: 2, purchased: 2 },
  hold: { available: -1, held: 1 },
  release: { available: 1, held: -1 },
  consume: { held: -1, used: 1 },
  refund: { available: 1, refunded: 1 },
}

export async function readWallet(tutorId, session) {
  const current = await collection('tokenBalances').findOne({ _id: tutorId }, { session })
  return { available: 0, held: 0, used: 0, refunded: 0, purchased: 0, ...current }
}

// Source modules own authorization. The source transition and posting share a transaction.
export async function postTokens({ tutorId, type, reference, parentId, caseId }, session) {
  ensure(session?.inTransaction() && Object.hasOwn(changes, type), 400)
  requiredText(reference, 'reference', 128)
  requiredText(tutorId, 'tutorId', 64)
  const ledger = collection('tokenLedger')
  const key = type + ':' + reference
  const existing = await ledger.findOne({ _id: key }, { session })
  if (existing) {
    ensure(existing.tutorId === tutorId && existing.parentId === parentId && existing.caseId === caseId)
    return existing
  }
  if (type !== 'purchase') {
    requiredText(parentId, 'parentId', 64)
    ensure(parentId !== tutorId, 400)
    const holds = collection('tokenHolds')
    if (type === 'hold') {
      await holds.insertOne({ _id: reference, tutorId, parentId, state: 'held' }, { session })
    } else {
      const expected = type === 'refund' ? 'consume' : 'held'
      const result = await holds.updateOne({ _id: reference, tutorId, parentId, state: expected },
        { $set: { state: type } }, { session })
      ensure(result.modifiedCount === 1)
    }
  }
  const delta = changes[type]
  const filter = { _id: tutorId }
  if (delta.available < 0) filter.available = { $gte: 1 }
  if (delta.held < 0) filter.held = { $gte: 1 }
  const wallet = await collection('tokenBalances').findOneAndUpdate(filter, { $inc: delta },
    { upsert: type === 'purchase', session, returnDocument: 'after' })
  ensure(wallet, 409, 'Gia sư chưa đủ Token khả dụng để mở cuộc trao đổi.')
  const entry = { _id: key, tutorId, reference, type, delta, createdAt: new Date(), status: 'posted' }
  if (parentId) entry.parentId = parentId
  if (caseId) entry.caseId = caseId
  await ledger.insertOne(entry, { session })
  afterCommit(session, 'token:changed', { tutorId })
  if (type === 'purchase' || type === 'refund') await scheduleRankRefresh(tutorId, type, session)
  return entry
}

export async function refundApprovedCase(caseId, session) {
  requiredText(caseId, 'caseId', 128)
  const decision = await collection('moderationCases').findOne({
    _id: caseId, refundApproved: true, parentConfirmed: true, tutorConfirmed: true, evidenceVerified: true,
  }, { session })
  ensure(decision, 403, 'Chưa đủ điều kiện bồi hoàn.')
  const record = await collection('teachingRecords').findOne({ _id: decision.teachingId }, { session })
  ensure(record, 404)
  return postTokens({ type: 'refund', tutorId: record.tutorId, parentId: record.parentId,
    reference: record.connectionId, caseId }, session)
}
