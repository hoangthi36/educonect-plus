import { before, after, afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import { collection, committed, transaction } from '../src/services/domain.js'
import { listNotifications } from '../src/services/notifications.js'
import { hasContact, hasDetailedAddress, hasSplitPhone, sendMessage, transition } from '../src/services/connections.js'
import { postTokens, readWallet } from '../src/services/tokens.js'

test('UC2: detailed address detection permits wards, districts and lesson numbers', () => {
  for (const text of ['Số nhà 12', 'so nha: 12/3', 'Số 25 Nguyễn Trãi', '12/3 Nguyễn Trãi',
    'Ngõ 15', 'ngách 4/2', 'hẻm 23', 'Đường Nguyễn Huệ', 'phố Lê Lợi', 'Tòa A', 'toà nhà Sunrise',
    'Phòng 501', 'phòng A1', 'Tòa Landmark 81', 'Căn hộ 203', 'Chung cư Bình Minh', 'ｓố ｎｈà １２', 'ngõ\u200b 12']) {
    assert.equal(hasDetailedAddress(text), true, text)
  }
  for (const text of ['Phường 12, Quận 3', 'Địa chỉ: phường 12, quận 3', 'phường Dịch Vọng, quận Cầu Giấy', 'Lớp 10 Toán',
    'Thứ 2, 4, 6 lúc 18:30 đến 20:00', 'Học phí 300.000 đ/buổi, 90 phút',
    'Bài tập đường tròn, đường thẳng, đường cao', 'Phòng học trực tuyến']) {
    assert.equal(hasDetailedAddress(text), false, text)
    assert.equal(hasContact(text), false, text)
  }
})

test('UC2: consecutive phone fragments do not combine lesson, time and fee numbers', () => {
  const recent = (...texts) => texts.map(text => ({ text })) // newest first
  assert.equal(hasSplitPhone('4567', recent('123', '090')), true)
  assert.equal(hasSplitPhone('６７８', recent('345', 'SĐT: 0912')), true)
  assert.equal(hasSplitPhone('4567', recent('123', '+84 90')), true)
  assert.equal(hasSplitPhone('300000', recent('18:30', 'Lớp 10')), false)
  assert.equal(hasSplitPhone('300.000 đ/buổi', recent('090', '123')), false)
  assert.equal(hasSplitPhone('4567', recent('Học thứ 2', '123', '090')), false)
  assert.equal(hasSplitPhone('6', recent('4', '2', '10')), false)
  assert.equal(hasSplitPhone('300000', recent('90', '200000')), false)
})

describe('UC2 pre-confirmation service guards', () => {
  let repl, parent, tutor, db
  before(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    db = (await connectDatabase(repl.getUri('uc2_guards'))).db
    parent = await User.create({ emailVerifiedAt: new Date(), name: 'Phụ huynh UC2', role: 'parent', emailNormalized: randomUUID() + '@example.test', passwordHash: 'test-only' })
    tutor = await User.create({ emailVerifiedAt: new Date(), name: 'Gia sư UC2', role: 'tutor', emailNormalized: randomUUID() + '@example.test', passwordHash: 'test-only',
      profile: { location: 'Quận 3', offers: [{ subject: 'Toán', level: '10', fee: 300000, minutes: 90 }] } })
    await collection('verification').insertOne({ _id: tutor.id, status: 'verified' })
  })
  after(async () => { await disconnectDatabase(); await repl?.stop() })
  afterEach(async () => { await collection('connections').updateMany({}, { $set: { endedAt: new Date() } }) })
  async function chat(otherTutor = false) {
    const _id = randomUUID()
    let tutorId = tutor.id
    if (otherTutor) {
      const other = await User.create({ emailVerifiedAt: new Date(), name: 'Gia sư khác', role: 'tutor', emailNormalized: randomUUID() + '@example.test', passwordHash: 'test-only',
        profile: { location: 'Quận 3', offers: [{ subject: 'Toán', level: '10', fee: 300000, minutes: 90 }] } })
      tutorId = other.id
      await collection('verification').insertOne({ _id: tutorId, status: 'verified' })
    }
    await collection('connections').insertOne({ _id, parentId: parent.id, tutorId, status: 'chat', version: 1, messageCount: 0 })
    return _id
  }
  const req = (id, user, body) => ({ params: { id }, authUser: { id: user.id }, activeRole: user.role, body })
  const send = (id, text, user = parent, requestId = randomUUID()) => sendMessage(req(id, user, { text, requestId }))
  const propose = (id, fields) => transition(req(id, tutor, { action: 'propose', version: 1,
    content: 'Toán lớp 10', schedule: 'Thứ 2, 4 lúc 18:30', fee: 300000, ...fields }))

  test('blocks details in chat and either proposal field, leaves state and Tokens unchanged', async () => {
    const id = await chat()
    const wallet = await readWallet(tutor.id)
    for (const text of ['Số nhà 12', 'ngõ 25', 'ngách 4', 'Đường Nguyễn Trãi', 'Tòa B', 'Phòng 501']) {
      await assert.rejects(send(id, text), { status: 400 })
      await assert.rejects(propose(id, { content: text }), { status: 400 })
      await assert.rejects(propose(id, { schedule: text }), { status: 400 })
    }
    await assert.rejects(propose(id, { content: 'Số nhà', schedule: '12' }), { status: 400 })
    assert.equal(await collection('messages').countDocuments({ connectionId: id }), 0)
    assert.equal(await collection('messageRequests').countDocuments(), 0)
    assert.equal((await collection('connections').findOne({ _id: id })).version, 1)
    assert.deepEqual(await readWallet(tutor.id), wallet)
    await send(id, 'Phường 12, Quận 3. Lớp 10, học 18:30, 300.000 đ/buổi')
    assert.equal((await propose(id, { schedule: 'Phường 12, Quận 3; 18:30 thứ 2' })).proposal.fee, 300000)
  })

  test('blocks the completing fragment, keeps idempotency and isolates users/connections', async () => {
    const id = await chat(), other = await chat(true)
    const key = randomUUID()
    const first = await send(id, '090', parent, key)
    assert.equal((await send(id, '090', parent, key))._id, first._id)
    await send(other, '123')
    await send(id, '123', tutor)
    await send(id, '123')
    await assert.rejects(send(id, '4567'), { status: 400 })
    assert.equal(await collection('messages').countDocuments({ connectionId: id, senderId: parent.id }), 2)
    assert.equal((await collection('connections').findOne({ _id: id })).messageCount, 3)
    await send(id, 'Lớp 10, giờ 18:30, học phí 300.000 đ')
    await send(id, '4567')
    await send(other, '090')
    await send(other, '4567')
  })

  test('concurrent fragments cannot bypass the transactional guard', async () => {
    const id = await chat()
    await send(id, '090')
    const results = await Promise.allSettled([send(id, '123'), send(id, '4567')])
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    assert.equal(results.find(result => result.status === 'rejected').reason.status, 400)
    assert.equal(await collection('messages').countDocuments({ connectionId: id }), 2)
  })

  test('confirmation still consumes one held Token and unlocks sharing', async () => {
    const id = await chat()
    await transaction(async session => {
      await postTokens({ type: 'purchase', tutorId: tutor.id, reference: randomUUID() }, session)
      await postTokens({ type: 'hold', tutorId: tutor.id, parentId: parent.id, reference: id }, session)
    })
    const proposed = await propose(id, {})
    await transition(req(id, parent, { action: 'confirm', version: 2, proposalId: proposed.proposal.id }))
    const shared = await send(id, 'Số nhà 12, đường Nguyễn Trãi; SĐT 0901234567')
    assert.ok(shared.text.includes('0901234567'))
    assert.equal((await readWallet(tutor.id)).used, 1)
    assert.equal(await collection('teachingRecords').countDocuments({ connectionId: id }), 1)
  })

  test('new messages notify only the other role, persist for offline recipients and do not repeat on retry', async () => {
    const id = await chat()
    const wallet = await readWallet(tutor.id)
    const requestId = randomUUID()
    const changes = []
    const listener = change => changes.push(change)
    committed.on('change', listener)
    try {
      const first = await send(id, 'Nội dung chỉ dành cho hội thoại.', parent, requestId)
      assert.equal((await send(id, first.text, parent, requestId))._id, first._id)
      assert.equal(await collection('notifications').countDocuments({ reference: id, type: 'messageReceived' }), 1)
      const notice = await collection('notifications').findOne({ _id: 'message:' + first._id })
      assert.deepEqual([notice.recipientId, notice.recipientRole, notice.reference, notice.type], [tutor.id, 'tutor', id, 'messageReceived'])
      assert.equal(notice.readAt, undefined)
      assert.equal(notice.text, undefined)
      const page = await listNotifications({ id: tutor.id }, 'tutor')
      assert.ok(page.items.some(item => item._id === notice._id))
      assert.ok(page.unreadCount > 0)
      assert.equal((await listNotifications({ id: tutor.id }, 'parent')).items.some(item => item._id === notice._id), false)
      assert.equal((await listNotifications({ id: parent.id }, 'parent')).items.some(item => item._id === notice._id), false)
      assert.equal(JSON.stringify(page).includes(first.text), false)
      const reply = await send(id, 'Mình đã nhận được tin nhắn.', tutor)
      const replyNotice = await collection('notifications').findOne({ _id: 'message:' + reply._id })
      assert.deepEqual([replyNotice.recipientId, replyNotice.recipientRole], [parent.id, 'parent'])
      assert.equal(changes.filter(change => change.event === 'notification:changed').length, 2)
      assert.equal(changes.filter(change => change.event === 'message:created').length, 2)
      assert.deepEqual(changes.filter(change => change.event === 'notification:changed').map(change => change.data), [
        { recipientRole: 'tutor', recipientId: tutor.id }, { recipientRole: 'parent', recipientId: parent.id },
      ])
      assert.deepEqual(await readWallet(tutor.id), wallet)
    } finally { committed.off('change', listener) }
  })

  test('blocked messages do not create notifications or emit changes', async () => {
    const id = await chat()
    const changes = []
    const listener = change => changes.push(change)
    committed.on('change', listener)
    try {
      await assert.rejects(send(id, 'Liên hệ 0912345678'), { status: 400 })
      await assert.rejects(send(id, 'Nội dung người ngoài', { id: 'not-a-participant', role: 'parent' }), { status: 404 })
      assert.equal(await collection('notifications').countDocuments({ reference: id }), 0)
      assert.equal(await collection('messages').countDocuments({ connectionId: id }), 0)
      assert.deepEqual(changes, [])
    } finally { committed.off('change', listener) }
  })

  test('notification write failure rolls back the message, receipt and sequence, with no emitted event', async () => {
    const id = await chat()
    const requestId = randomUUID()
    await collection('notifications').updateOne({ _id: 'notification-validator-fixture' }, { $set: { type: 'test' } }, { upsert: true })
    await db.command({ collMod: 'notifications', validator: { type: { $ne: 'messageReceived' } }, validationLevel: 'strict' })
    const changes = []
    const listener = change => changes.push(change)
    committed.on('change', listener)
    try {
      await assert.rejects(send(id, 'Tin nhắn kiểm tra giao dịch.', parent, requestId))
      assert.equal(await collection('messages').countDocuments({ connectionId: id }), 0)
      assert.equal(await collection('messageRequests').countDocuments({ _id: id + ':' + parent.id + ':' + requestId }), 0)
      assert.equal((await collection('connections').findOne({ _id: id })).messageCount, 0)
      assert.equal(await collection('notifications').countDocuments({ reference: id }), 0)
      assert.deepEqual(changes, [])
    } finally {
      committed.off('change', listener)
      await db.command({ collMod: 'notifications', validator: {} })
      await collection('notifications').deleteOne({ _id: 'notification-validator-fixture' })
    }
    const saved = await send(id, 'Tin nhắn kiểm tra giao dịch.', parent, requestId)
    assert.equal(saved.sequence, 1)
    assert.ok(await collection('notifications').findOne({ _id: 'message:' + saved._id }))
  })
})
