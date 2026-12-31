import { computeParentStatsFromData, computeTutorPenalties } from '../src/services/ranking.js'
import { committed } from '../src/services/domain.js'
import { incidentTotals } from '../src/services/incidents.js'
import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { mayRemind } from '../src/services/teaching.js'
import { createOrder, reconcileTransfer } from '../src/services/payments.js'
import { postTokens, refundApprovedCase, readWallet } from '../src/services/tokens.js'
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import request from 'supertest'
import { connectDatabase, disconnectDatabase, getDatabaseClient } from '../src/config/database.js'
import { migrateLegacyPosts } from '../src/services/postMigration.js'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/utils/password.js'
import User from '../src/models/User.js'
import { transaction, collection } from '../src/services/domain.js'
import { applyTutorIncident } from '../src/services/verification.js'

let repl, app, hash
const origin = 'http://127.0.0.1:5173'
const password = randomUUID()
before(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  await connectDatabase(repl.getUri('workflow'))
  hash = await hashPassword(password)
  app = createApp({ config: { nodeEnv:'test', sessionSecret: randomUUID(), sessionTtlHours: 1, appOrigin: origin,
    sessionCookieName: 'qa.sid', loginRateLimitMax: 100, registerRateLimitMax: 100 } })
})
after(async () => { await disconnectDatabase(); await repl?.stop() })

async function actor(role, adminPermissions = []) {
  const email = randomUUID() + '@example.test'
  const user = await User.create({ emailVerifiedAt: new Date(), name: 'QA ' + role, role, emailNormalized: email, passwordHash: hash,
    adminPermissions, profile: { location: 'QA', offers: [{ subject: 'A', level: '1', fee: 350000, minutes: 90 }] } })
  const agent = request.agent(app)
  let token = (await agent.get('/api/auth/csrf')).body.csrfToken
  const post = (path, body) => agent.post('/api/' + path).set('Origin', origin).set('x-csrf-token', token)
    .type(Buffer.isBuffer(body) ? 'application/octet-stream' : 'json').send(body)
  await post('auth/login', { email, password }).expect(200)
  token = (await agent.get('/api/auth/csrf')).body.csrfToken
  const remove = (path, body) => agent.delete('/api/' + path).set('Origin', origin).set('x-csrf-token', token).send(body)
  const put = (path, body) => agent.put('/api/' + path).set('Origin', origin).set('x-csrf-token', token).send(body)
  const patch = (path, body) => agent.patch('/api/' + path).set('Origin', origin).set('x-csrf-token', token).send(body)
  return { id: user.id, post, put, patch, remove, get: path => agent.get('/api/' + path) }
}

test('UC8: private files, scope, stale decision, reversal and disabled sessions', async () => {
  const owner = await actor('tutor')
  const other = await actor('tutor')
  const reviewer = await actor('admin', ['verification'])
  await (await actor('admin')).get('verification/queue').expect(403)
  const pdf=await PDFDocument.create()
  pdf.addPage()
  const image=await sharp({create:{width:30,height:30,channels:3,background:'white'}}).png().toBuffer()
  await owner.post('verification/files/cv',image).expect(400)
  const files=[]
  for (const kind of ['portrait','identity','identityBack','cv']){
    const bytes=kind==='cv'?Buffer.from(await pdf.save()):image
    files.push((await owner.post('verification/files/'+kind,bytes).expect(201)).body.id)
  }
  const file=files[0]
  const body={files,version:0}
  await owner.post('verification',{files:[file],version:0}).expect(400)
  await other.post('verification', body).expect(400)
  await owner.post('verification', body).expect(201)
  await owner.get('verification/files/' + file).expect(200)
  await other.get('verification/files/' + file).expect(404)
  await reviewer.get('verification/files/' + file).expect(404)
  const consolePath='admin/verifications/'+owner.id
  await reviewer.post(consolePath+'/decision',{version:1,status:'verified',documents:[]}).expect(409)
  await reviewer.post(consolePath+'/claim',{version:1}).expect(200)
  await reviewer.get('verification/files/'+file).expect(200)
  await reviewer.post(consolePath+'/unclaim',{version:1}).expect(200)
  await reviewer.get('verification/files/'+file).expect(404)
  await reviewer.post('verification/'+owner.id+'/claim',{version:1}).expect(200)
  await (await actor('admin',['verification'])).post('verification/'+owner.id+'/claim',{version:1}).expect(409)
  await reviewer.get('verification/files/' + file).expect(200)
  const decision = { version: 1, status: 'verified', portraitChecked:true, documents: files.map(id=>({id,status:'verified'})) }
  const path = 'verification/' + owner.id + '/decision'
  await reviewer.post(path, { ...decision, status: 'supplement' }).expect(400)
  await reviewer.post(consolePath+'/decision',{...decision,portraitChecked:false}).expect(400)
  await reviewer.post(consolePath+'/decision',{...decision,documents:decision.documents.slice(1)}).expect(400)
  await reviewer.post(path, decision).expect(200)
  const publicCard=(await other.get('tutors/'+owner.id).expect(200)).body
  assert.ok(!publicCard.verifiedDocuments.some(kind=>kind.startsWith('identity')))
  assert.equal(publicCard.avatar,'/api/tutors/'+owner.id+'/portrait')
  await other.get('tutors/'+owner.id+'/portrait').expect(200)
  await reviewer.post(path, decision).expect(409)
  await reviewer.get('verification/files/' + file).expect(404)
  assert.equal(await collection('verificationHistory').countDocuments({ owner: owner.id }), 1)
  for (let i = 1; i <= 4; i++) await transaction(s => applyTutorIncident(owner.id, String(i), 1, true, s))
  await owner.get('verification').expect(403)
  await transaction(s => applyTutorIncident(owner.id, '4', 2, false, s))
  await transaction(s => applyTutorIncident(owner.id, '4', 1, true, s))
  await owner.get('verification').expect(200)
  await User.updateOne({ _id: owner.id }, { accountStatus: 'disabled' })
  await owner.get('verification').expect(403)
})

test('UC5: rollback, contention, duplicate consumption, refund and ownership', async () => {
  const t = await actor('tutor')
  const p = await actor('parent')
  const post = (type, reference) => transaction(session => postTokens({
    type, reference, tutorId: t.id, parentId: type === 'purchase' ? undefined : p.id,
  }, session))
  await assert.rejects(transaction(async session => {
    await postTokens({ type: 'purchase', reference: 'abort', tutorId: t.id }, session)
    throw new Error('rollback')
  }))
  assert.equal((await readWallet(t.id)).available, 0)
  await post('purchase', 'buy')
  await post('purchase', 'buy')
  await post('hold', 'first')
  const race = await Promise.allSettled([post('hold', 'left'), post('hold', 'right')])
  assert.equal(race.filter(x => x.status === 'fulfilled').length, 1)
  const winner = race.find(x => x.status === 'fulfilled').value.reference
  await post('release', winner)
  await post('release', winner)
  await assert.rejects(post('consume', winner))
  await post('consume', 'first')
  await post('consume', 'first')
  const refund = id => transaction(session => refundApprovedCase(id, session))
  await assert.rejects(refund('case'))
  await collection('teachingRecords').insertOne({ _id: 'class', connectionId: 'first', tutorId: t.id, parentId: p.id })
  for (const id of ['case','repeat']) {
    await collection('moderationCases').insertOne({ _id: id, teachingId: 'class', refundApproved: true,
      parentConfirmed: true, tutorConfirmed: true, evidenceVerified: true })
  }
  await refund('case')
  await refund('case')
  await assert.rejects(refund('repeat'))
  const { wallet, items } = (await t.get('tokens').expect(200)).body
  assert.deepEqual([wallet.available, wallet.held, wallet.used, wallet.refunded], [2,0,1,1])
  assert.equal(items.length, 6)
  await p.get('tokens').expect(403)
  assert.equal((await (await actor('tutor')).get('tokens?reference=first')).body.items.length, 0)
  await t.get('tokens/audit?code=case').expect(403)
  const admin = await actor('admin', ['tokens'])
  assert.equal((await admin.get('tokens/audit?code=case')).body.items.length, 1)
})

test('UC4: pending, wrong reference/amount, concurrent callbacks, no public credit', async () => {
  const t = await actor('tutor')
  const order = await createOrder(t.id, 'req')
  assert.equal((await createOrder(t.id, 'req'))._id, order._id)
  const event = { transferId: 'pay', code: order._id, amount: 300000, currency: 'VND', confirmed: true }
  assert.equal((await reconcileTransfer({ ...event, code: null, transferId: 'missing' })).status, 'review')
  assert.equal((await reconcileTransfer({ ...event, amount: 1, transferId: 'wrong' })).status, 'review')
  assert.equal((await reconcileTransfer({ ...event, confirmed: false })).status, 'reconciling')
  assert.equal((await readWallet(t.id)).available, 0)
  await Promise.all([reconcileTransfer(event), reconcileTransfer(event)])
  await reconcileTransfer({ ...event, transferId: 'different' })
  assert.equal((await readWallet(t.id)).available, 2)
  assert.equal(await collection('tokenLedger').countDocuments({ reference: order._id }), 1)
  assert.equal((await t.get('tokens/orders/' + order._id)).body.order.status, 'paid')
  await (await actor('tutor')).get('tokens/orders/' + order._id).expect(404)
  await t.post('tokens/orders', event).expect(404)
  assert.equal((await t.get('tokens/package')).body.enabled, false)
})

async function verifiedPair() {
  const t = await actor('tutor')
  const p = await actor('parent')
  await collection('verification').insertOne({ _id: t.id, status: 'verified', name: 'QA',
    profile: { location: 'QA', offers: [], phone: 'private' } })
  return { t, p }
}

async function openChat(t, p, initiatedBy = p) {
  const recipient = initiatedBy === p ? t : p
  const request = { targetId: recipient.id, requestId: randomUUID() }
  const record = (await initiatedBy.post('connections', request).expect(201)).body
  const path = 'connections/' + record._id
  await recipient.post(path + '/actions', { action: 'accept', version: 0 }).expect(200)
  return path
}

test('UC2: both directions, regex, ownership, versions, files, single consume and class', async () => {
  const { t, p } = await verifiedPair()
  const outsider = await actor('parent')
  await p.post('connections', { targetId: p.id, requestId: 'self' }).expect(400)
  const send = (from, to) => from.post('connections', { targetId: to.id, requestId: 'privateRequestKey' })
  const race = await Promise.all([send(p,t), send(t,p)])
  assert.deepEqual(race.map(r => r.status).sort(), [201,201])
  assert.equal(race[0].body._id, race[1].body._id)
  const record = race.find(r => r.status === 201).body
  const path = 'connections/' + record._id
  const [sender, receiver] = record.senderId === p.id ? [p,t] : [t,p]
  assert.equal(JSON.stringify(record).includes('privateRequestKey'), false)
  assert.equal((await send(sender, receiver)).body._id, record._id)
  const action = (a, action, version, data) => a.post(path + '/actions', { action, version, ...data })
  await action(sender, 'accept', 0).expect(403)
  await action(receiver, 'accept', 0).expect(409)
  assert.equal((await readWallet(t.id)).held, 0)
  await transaction(s => postTokens({ type: 'purchase', tutorId: t.id, reference: randomUUID() }, s))
  await action(receiver, 'accept', 0).expect(200)
  await action(receiver, 'accept', 0).expect(409)
  await outsider.get(path + '/messages').expect(404)
  for (const text of ['０１２ ３４５ ６７８９', 'a@example.test', 'https://example.test', 'Z a l o', 'facebook']) {
    await p.post(path + '/messages', { text, requestId: randomUUID() }).expect(400)
  }
  const plain = { text: 'Học Toán. Hẹn gặp thứ ba', requestId: randomUUID() }
  await t.post(path + '/messages', plain).expect(200)
  await t.post(path + '/messages', plain).expect(200)
  await t.post(path+'/messages',{...plain,text:'Nội dung khác'}).expect(409)
  const delivered = (await p.get(path + '/messages')).body.items
  assert.equal(delivered.length, 1)
  assert.equal(JSON.stringify(delivered).includes(plain.requestId), false)
  await t.post(path + '/files', Buffer.from('%PDF-1.4 fixture')).expect(403)
  const terms = { content: 'Toán', schedule: 'Thứ ba', fee: 300000 }
  await action(t, 'propose', 1, { ...terms, schedule: 'zalo' }).expect(400)
  const old = (await action(t, 'propose', 1, terms).expect(200)).body.proposal.id
  await action(p, 'revise', 2, { proposalId: old }).expect(200)
  const proposalId = (await action(p, 'propose', 3, terms).expect(200)).body.proposal.id
  await action(t, 'confirm', 4, { proposalId: old }).expect(409)
  await action(p, 'confirm', 4, { proposalId }).expect(403)
  await action(t, 'confirm', 4, { proposalId }).expect(200)
  await action(t, 'confirm', 4, { proposalId }).expect(409)
  await t.post(path + '/messages', { text: 'a@example.test', requestId: randomUUID() }).expect(200)
  await p.post(path+'/files',Buffer.from('%PDF-1.4 fixture')).set('x-request-id',randomUUID()).expect(400)
  const pdf=await PDFDocument.create()
  pdf.addPage()
  const document=Buffer.from(await pdf.save())
  const key=randomUUID()
  const file = await p.post(path + '/files',document).set('x-request-id',key).expect(200)
  const retry=await p.post(path+'/files',document).set('x-request-id',key).expect(200)
  assert.equal(retry.body.id,file.body.id)
  await t.get(path + '/files/' + file.body.id).expect(200)
  await outsider.get(path + '/files/' + file.body.id).expect(404)
  assert.equal((await readWallet(t.id)).used, 1)
  assert.equal(await collection('teachingRecords').countDocuments({ connectionId: record._id }), 1)
  const next = await openChat(t, outsider, t)
  const offer = (await t.post(next + '/actions', { action: 'propose', version: 1, ...terms })).body.proposal
  const finish = await Promise.all([t.post(next + '/actions', { action: 'close', version: 2 }),
    outsider.post(next + '/actions', { action: 'confirm', version: 2, proposalId: offer.id })])
  assert.deepEqual(finish.map(r => r.status).sort(), [200,409])
  assert.equal((await readWallet(t.id)).held, 0)
})

test('UC6: owner only, no lesson, late final, single end and no automatic refund', async () => {
  const { t, p } = await verifiedPair()
  const other = await actor('parent')
  const review = { formVersion: 'criteria-v2', noLesson: true, explanation: 'Chưa học',
    answers: { clarity: null, preparation: null, commitment: null, support: null, progress: null } }
  const create = async () => {
    const id = randomUUID()
    await collection('teachingRecords').insertOne({ _id: id, connectionId: id, parentId: p.id,
      tutorId: t.id, status: 'active', confirmedAt: new Date(), nextReminderAt: new Date() })
    return 'teaching/' + id
  }
  const a = await create()
  const id = a.slice('teaching/'.length)
  assert.equal(await mayRemind(id), true)
  await other.post(a + '/end', { review }).expect(404)
  await t.post(a + '/end', {}).expect(400)
  await p.post(a + '/end', { review: { ...review, answers: {} } }).expect(400)
  await p.post(a + '/end', { review }).expect(200)
  await p.post(a + '/end', { review }).expect(200)
  assert.equal(await mayRemind(id), false)
  assert.equal(await collection('finalReviewInputs').countDocuments({ _id: id }), 1)
  const b = await create()
  await t.post(b + '/end', { reason: 'Riêng tư' }).expect(200)
  await other.post(b + '/final', review).expect(404)
  await p.post(b + '/final', review).expect(204)
  await p.post(b + '/final', review).expect(409)
  assert.equal((await p.get('teaching')).body.items.some(item => 'privateReason' in item), false)
  const c = await create()
  const results = await Promise.all([t.post(c + '/end', { reason: 'Thay đổi lịch' }), p.post(c + '/end', { review })])
  assert.equal(results[0].status, 200)
  assert.deepEqual(results[0].body, results[1].body)
  assert.equal(await collection('notifications').countDocuments({ type: 'teachingEnded', reference: c.slice(9) }), 1)
  assert.equal((await readWallet(t.id)).refunded, 0)
})

test('UC8: account decisions require permission, audit and revoke sessions even after reopening', async () => {
  const admin = await actor('admin', ['accounts'])
  const client = await actor('parent')
  const path = 'admin/accounts/' + client.id + '/status'
  const input = { version: 0, status: 'disabled', reason: 'QA' }
  await (await actor('admin')).post(path, input).expect(403)
  await admin.post('admin/accounts/' + admin.id + '/status', input).expect(403)
  await admin.post(path, { ...input, reason: '' }).expect(400)
  await admin.post(path, input).expect(200)
  await admin.post(path, input).expect(409)
  await client.get('auth/me').expect(401)
  await admin.post(path, { ...input, version: 1, status: 'active' }).expect(200)
  await client.get('auth/me').expect(401)
  const response = await admin.get('admin/accounts?q=' + client.id).expect(200)
  assert.equal(response.body.items[0].history.length, 2)
})

test('UC3/9: one offer must match, private fields stay private, tickets isolated by owner', async()=>{
  const tutor=await actor('tutor')
  const parent=await actor('parent')
  await parent.get('tutors/'+tutor.id).expect(404)
  await User.updateOne({_id:tutor.id},{$push:{'profile.offers':{subject:'Toán',level:'9',fee:200000,minutes:60}}})
  await collection('verification').insertOne({_id:tutor.id,status:'verified'})
  assert.equal((await parent.get('tutors?subject=A&level=1&maxPrice=250000')).body.items.some(x=>x.id===tutor.id),false)
  const detail=(await parent.get('tutors/'+tutor.id).expect(200)).body
  assert.equal(detail.rate,200000)
  assert.equal(detail.emailNormalized,undefined)
  assert.equal(detail.phone,undefined)
  const ticket={requestId:randomUUID(),body:'help'}
  const path='support'
  await parent.post(path,ticket).expect(200)
  await parent.post(path,ticket).expect(200)
  assert.equal((await parent.get(path)).body.items.length,1)
  assert.equal((await tutor.get(path)).body.items.length,0)
})

test('UC7: post authority, contact filter, old version, both role directions',async()=>{
  const {t,p}=await verifiedPair()
  const content={title:'Môn học',content:'Cần học ôn tập môn Toán',subject:'Toán',level:'9',location:'Hà Nội',schedule:'Thứ hai',fee:200000}
  await (await actor('tutor')).post('posts',content).expect(400)
  await p.post('posts',{...content,title:'zalo'}).expect(400)
  for (const [author,reader] of [[p,t],[t,p]]){
    const post=(await author.post('posts',content).expect(201)).body.post
    assert.ok((await reader.get('posts?location=ha')).body.items.some(i=>i.id===post._id))
    const path='posts/'+post._id+'/connect'
    const send={version:1,requestId:randomUUID()}
    await reader.post(path,{...send,version:2}).expect(409)
    const r=(await reader.post(path,send).expect(201)).body
    assert.equal(r.sourcePostId,post._id)
    await author.post('connections/'+r._id+'/actions',{action:'decline',version:0}).expect(200)
    await collection('posts').updateOne({_id:post._id},{$set:{status:'closed'}})
    await reader.post(path,{...send,requestId:randomUUID()}).expect(409)
  }
})

test('UC7: migrate quick posts once, preserve lifecycle and old connection receipts in the unified feed',async()=>{
  const {p,t}=await verifiedPair()
  const admin=await actor('admin',['posts','connections'])
  const publishedAt=new Date('2026-12-01T12:00:00Z')
  const source={owner:p.id,role:'parent',title:'Nhu cầu học từ bài cũ',description:'Cần gia sư ôn tập môn Toán',
    subject:'Toán',level:'9',area:'Hà Nội',schedule:'Thứ hai',budget:200000,version:3,
    firstPublishedAt:publishedAt,createdAt:publishedAt,updatedAt:publishedAt,actorId:p.id}
  const ids=['open','pending','hidden','closed','deleted'].map(()=>randomUUID())
  await collection('posts').insertMany(['open','pending','hidden','closed','deleted'].map((status,i)=>({
    ...source,_id:ids[i],status,...(status==='deleted'?{deletedFrom:'pending'}:{})})))
  const oldConnection={_id:randomUUID(),postId:ids[0],parentId:p.id,tutorId:t.id,status:'closed'}
  await collection('connections').insertOne(oldConnection)
  const db=getDatabaseClient().db()
  assert.equal(await migrateLegacyPosts(db),5)
  assert.equal(await migrateLegacyPosts(db),0)
  for(const [index,status] of ['published','pending','hidden','closed','pending'].entries()){
    const post=await collection('posts').findOne({_id:ids[index]})
    assert.equal(post.status,status)
    assert.equal(post.version,3)
    assert.equal(+post.firstPublishedAt,+publishedAt)
    assert.equal(post.authorId,p.id)
    assert.equal(post.content,source.description)
    assert.equal(post.description,source.description)
    assert.equal(post.location,source.area)
    assert.equal(post.fee,source.budget)
    assert.equal(Boolean(post.deletedAt),index===4)
  }
  assert.deepEqual(await collection('connections').findOne({_id:oldConnection._id}),oldConnection)
  assert.equal((await admin.get('admin/connections/'+oldConnection._id).expect(200)).body.connection.sourcePostId,ids[0])
  const feed=(await t.get('posts?location=ha&subject=toan').expect(200)).body
  assert.ok(feed.items.some(post=>post._id===ids[0]))
  for(const id of ids.slice(1))assert.ok(!feed.items.some(post=>post._id===id))
  const mine=(await p.get('posts/mine').expect(200)).body
  assert.equal(mine.items.filter(post=>ids.includes(post._id)).length,4)
  assert.ok((await admin.get('admin/posts?status=deleted').expect(200)).body.items.some(post=>post._id===ids[4]))
  await t.patch('posts/'+ids[0],{version:3,title:'Sửa bài người khác'}).expect(403)
  const body={targetId:p.id,postId:ids[0],postVersion:3,requestId:randomUUID()}
  await t.post('connections',{...body,postVersion:2}).expect(409)
  const connection=(await t.post('connections',body).expect(201)).body
  assert.equal(connection.sourcePostId,ids[0])
  assert.equal((await t.post('posts/'+ids[0]+'/connect',{version:3,requestId:body.requestId}).expect(201)).body._id,connection._id)
  // A pre-upgrade receipt also remains repeatable, even after the source closes.
  await collection('connectionRequests').updateOne({_id:t.id+':tutor:'+body.requestId},{$set:{postId:ids[0]},$unset:{sourcePostId:''}})
  await p.post('posts/'+ids[0]+'/close',{version:3}).expect(200)
  assert.equal((await t.post('connections',body).expect(201)).body._id,connection._id)
  await t.post('posts/'+ids[0]+'/connect',{version:4,requestId:randomUUID()}).expect(409)
  assert.equal((await readWallet(t.id)).held,0)
  await p.post('posts',{...source}).expect(400)
  await admin.post('admin/posts/new/manage',{...source,action:'create',reason:'Không tạo bài nhanh'}).expect(403)
})

test('Admin: scoped dashboard, dual roles, net verified purchases, soft-delete and restore',async()=>{
  const a=await actor('admin',['accounts','tokens','dashboard','posts','audit'])
  const b=await actor('admin',['dashboard'])
  await b.get('admin/tutors').expect(403)
  assert.equal((await b.get('admin/dashboard')).body.revenue,undefined)
  const dashboard=async()=> (await a.get('admin/dashboard').expect(200)).body
  const before=await dashboard()
  const p=await actor('parent')
  await p.post('me/profile/roles',{role:'tutor',profile:{location:'Area',offers:[{subject:'A',level:'1',fee:100000,minutes:60}]}}).expect(201)
  const d=await dashboard()
  assert.equal(d.stats.parents,before.stats.parents+1)
  assert.equal(d.stats.tutors,before.stats.tutors+1)
  assert.equal(d.stats.unique,before.stats.unique+1)
  assert.equal(d.revenue.length,12)
  for(let i=0;i<3;i++){
    const order=await createOrder(p.id,randomUUID())
    if(i===2)continue
    const event={code:order._id,amount:300000,currency:'VND',confirmed:true,transferId:randomUUID()}
    await reconcileTransfer(event)
    await reconcileTransfer(event)
  }
  assert.equal((await dashboard()).revenue.at(-1).amount-d.revenue.at(-1).amount,600000)
  const path='admin/parents/'+p.id+'/manage'
  const input={action:'delete',version:0,reason:'test'}
  await a.post(path,input).expect(200)
  await a.post(path,input).expect(409)
  assert.equal((await dashboard()).stats.unique,d.stats.unique)
  await a.post(path,{...input,version:1,action:'restore'}).expect(200)
  assert.equal((await a.get('admin/audit?q='+p.id).expect(200)).body.total,2)
})

test('UC10: evidence owner, two confirmations, decision, retry and ledger',async()=>{
  const {t,p}=await verifiedPair()
  await transaction(s=>postTokens({type:'purchase',reference:randomUUID(),tutorId:t.id},s))
  const path=await openChat(t,p)
  const proposal=(await t.post(path+'/actions',{version:1,action:'propose',content:'Toán',schedule:'Thứ hai',fee:200000})).body.proposal
  await p.post(path+'/actions',{version:2,action:'confirm',proposalId:proposal.id}).expect(200)
  const link='reports/'+path.split('/')[1]
  const image=await sharp({create:{width:20,height:20,channels:3,background:'white'}}).png().toBuffer()
  const evidenceId=(await t.post(link+'/evidence',image).expect(201)).body.id
  const body={evidenceId,reasonCode:'OTHER',description:'Kiểm thử',refund:true,occurredAt:new Date()}
  await p.post(link,body).expect(403)
  await t.post(link,body).expect(200)
  const reviewer=await actor('admin',['refunds'])
  const url='admin/refunds/'+evidenceId+'/manage'
  const approval={action:'approve',reason:'Kiểm thử',evidenceVerified:true,version:1}
  await reviewer.post(url,approval).expect(409)
  await p.post('reports/'+evidenceId+'/respond',{action:'confirm',version:1}).expect(200)
  await reviewer.post(url,{...approval,version:2}).expect(200)
  assert.equal((await readWallet(t.id)).refunded,0)
  for(let i=0;i<2;i++)await reviewer.post(url,{...approval,action:'execute',version:3}).expect(200)
  assert.equal((await readWallet(t.id)).refunded,1)
  await p.get('admin/refunds').expect(403)
})

test('UC10: public profile, per-item evidence, no refund without class, stale decisions',async()=>{
  await collection('reportPolicies').insertMany(['T01','T02'].map((code,i)=>({_id:'uc10-profile-policy-'+code,code,subjectRole:'tutor',status:'published',
    effectiveAt:new Date('2020-01-01'),points:i?10:5,days:i?60:30})))
  const {p,t}=await verifiedPair()
  const admin=await actor('admin',['cases'])
  const link='reports/profile:'+t.id
  const file=await sharp({create:{width:20,height:20,channels:3,background:'white'}}).png().toBuffer()
  const evidenceId=(await p.post(link+'/evidence',file).expect(201)).body.id
  const items=['T01','T02'].map(reasonCode=>({reasonCode,description:'Kiểm thử',occurredAt:new Date(),evidenceId}))
  await p.post(link,{items,refund:true}).expect(400)
  await p.post(link,{items}).expect(200)
  const path='admin/cases/'+evidenceId
  const reason='Kiểm tra'
  await admin.get(path+'/evidence').expect(403)
  await admin.post(path+'/manage',{action:'claim',version:1,reason}).expect(200)
  await admin.get(path+'/evidence?item=1').expect(200)
  const decision={action:'individual',version:2,reason,verdicts:['uphold','reject']}
  await admin.post(path+'/manage',decision).expect(200)
  await admin.post(path+'/manage',decision).expect(409)
  const row=(await t.get('reports')).body.items[0]
  assert.deepEqual(row.verdicts,decision.verdicts)
  assert.equal(row.points,5)
  assert.equal(row.internalNote,undefined)
  await collection('reportPolicies').deleteMany({_id:{$in:['uc10-profile-policy-T01','uc10-profile-policy-T02']}})
})

test('UC10: reference one text message, private review, classify OTHER using the incident date',async()=>{
  await collection('reportPolicies').insertOne({_id:'uc10-message-policy',code:'T01',subjectRole:'tutor',status:'published',effectiveAt:new Date('2020-01-01'),points:5,days:30})
  const {p,t}=await verifiedPair()
  await transaction(s=>postTokens({type:'purchase',reference:randomUUID(),tutorId:t.id},s))
  const room=await openChat(t,p)
  const other=await actor('parent')
  const second=await openChat(t,other)
  const message=(await t.post(room+'/messages',{requestId:randomUUID(),text:'Tin đã chọn'}).expect(200)).body
  const body={messageId:message._id}
  const path=room.replace('connections','reports')
  await other.post(path+'/message',body).expect(404)
  await other.post(second.replace('connections','reports')+'/message',body).expect(404)
  const evidenceId=(await p.post(path+'/message',body).expect(201)).body.id
  const input={reasonCode:'OTHER',description:'Phản ánh',occurredAt:new Date(),evidenceId}
  await p.post(path,input).expect(200)
  const admin=await actor('admin',['cases'])
  const url='admin/cases/'+evidenceId
  const reason='Đã kiểm tra'
  await admin.post(url+'/manage',{action:'claim',version:1,reason}).expect(200)
  assert.match((await admin.get(url+'/evidence').expect(200)).text,/Tin đã chọn/)
  await (await actor('admin',['cases'])).get(url+'/evidence').expect(403)
  const decision={action:'individual',version:2,verdicts:['uphold'],reason}
  await admin.post(url+'/manage',{...decision,codes:['P02']}).expect(400)
  await admin.post(url+'/manage',{...decision,codes:['T01']}).expect(200)
  await p.post(path,input).expect(200)
  const result=(await admin.get('admin/cases?q='+evidenceId)).body
  assert.equal(result.items[0].items[0].originalCode,'OTHER')
  assert.equal(result.items[0].points,5)
  assert.equal(result.summary[0]._id,'T01')
  assert.equal(result.summary[0].confirmed,1)
  await collection('reportPolicies').deleteOne({_id:'uc10-message-policy'})
})

test('Admin: archived roles, refund in progress, unique list, scoped summary and legacy tutor list',async()=>{
  const admin=await actor('admin',['accounts','dashboard'])
  await (await actor('admin',['support'])).get('admin/summary').expect(403)
  const {t,p}=await verifiedPair()
  const before=(await admin.get('admin/dashboard')).body.stats.unique
  const cas={_id:randomUUID(),tutorId:t.id,parentId:p.id,subjectAccountId:t.id,status:'done',refundStatus:'executing'}
  await collection('moderationCases').insertOne(cas)
  const path='admin/tutors/'+t.id+'/manage'
  const del={action:'delete',version:0,reason:'Kiểm tra'}
  await admin.post(path,del).expect(409)
  await collection('moderationCases').updateOne({_id:cas._id},{$set:{refundStatus:'done'}})
  await admin.post(path,del).expect(200)
  assert.equal((await admin.get('admin/clients')).body.total,before-1)
  assert.equal((await admin.get('admin/summary')).body.users.total,before-1)
  assert.equal((await p.get('connections/tutors').expect(200)).body.items.some(item=>item.id===t.id),false)
  await admin.post(path,{...del,action:'restore',version:1}).expect(200)
  assert.equal((await p.get('connections/tutors').expect(200)).body.items.some(item=>item.id===t.id),true)
  const list=(await admin.get('admin/clients?q='+t.id).expect(200)).body.items
  assert.equal(list.length,1)
  assert.equal(list[0].passwordHash,undefined)
  assert.equal(list[0].otherProfile,undefined)
})

test('Admin: month boundary in Vietnam and purchase drilldown, exclude pending',async()=>{
  const a=await actor('admin',['dashboard','tokens'])
  const tutor=await actor('tutor')
  for(const [date,status] of [['2021-02-28T16:59:59.999Z','paid'],['2021-02-28T17:00:00Z','paid'],['2021-03-02T17:00:00Z','pending']]){
    await collection('payments').insertOne({_id:randomUUID(),amount:300000,currency:'VND',tutorId:tutor.id,status,updatedAt:new Date(date)})
  }
  const dashboard=(await a.get('admin/dashboard?from=2021-02&to=2021-04').expect(200)).body
  assert.deepEqual(dashboard.revenue.map(d=>[d._id,d.amount]),[['2021-02',300000],['2021-03',300000],['2021-04',0]])
  assert.equal((await a.get('admin/payments?status=paid&from=2021-03&to=2021-03')).body.total,1)
})

test('Admin: a pending post cannot bypass approval through delete/restore, retain publication time',async()=>{
  const a=await actor('admin',['posts'])
  const p=await actor('parent')
  const content={title:'Lớp học',content:'Ôn tập kiến thức môn Toán',subject:'Toán',level:'9',location:'Hà Nội',schedule:'Thứ hai',fee:200000}
  const post=(await a.post('admin/posts',{...content,kind:'parent_need',authorId:p.id,status:'pending'}).expect(201)).body.post
  assert.equal(post.status,'pending')
  const path='admin/posts/'+post._id
  const cmd=(action,version)=>action==='delete'?a.remove(path,{version,reason:'Kiểm tra'}):action==='restore'
    ?a.post(path+'/restore',{version,reason:'Kiểm tra'})
    :a.patch(path,{version,status:action==='approve'?'published':'hidden',reason:'Kiểm tra'})
  const current=()=>collection('posts').findOne({_id:post._id})
  await cmd('restore',1).expect(409)
  await cmd('delete',1).expect(200)
  await cmd('hide',2).expect(409)
  await cmd('restore',2).expect(200)
  assert.equal((await current()).status,'pending')
  await cmd('approve',3).expect(200)
  const initial=await current()
  assert.equal(initial.status,'published')
  await cmd('hide',4).expect(200)
  await cmd('delete',5).expect(200)
  await cmd('restore',6).expect(200)
  assert.equal((await current()).status,'hidden')
  await cmd('approve',7).expect(200)
  assert.equal(+(await current()).firstPublishedAt,+initial.firstPublishedAt)
})

test('UC10: impact uses distinct incidents, expiry edges and only qualifying T02',()=>{
  const at=new Date('2026-01-01')
  const row=(id,code,points,days,stopped)=>({_id:id,decidedAt:at,items:[{reasonCode:code,points,days,policyId:'policy',stopped}],
    verdicts:['uphold'],upheld:true})
  const cases=[row('one','T02',10,60,true),row('two','T02',10,60,true),row('three','T02',10,60,false),row('four','T01',5,30,false)]
  const atDay=n=>incidentTotals(cases,'tutor',new Date(+at+n*86400000)).summary
  assert.deepEqual(atDay(0),{K:2,D:40,count:4,locked:true})
  assert.equal(atDay(30).D,35)
  assert.equal(atDay(60).D,5)
  assert.equal(atDay(90).D,0)
  assert.equal(atDay(90).locked,true)
  assert.deepEqual(incidentTotals(cases,'parent',at).summary,{C:65})
})

test('UC10: preview never writes, shared incident strongest wins, partial decision and reversal',async()=>{
  const {t,p}=await verifiedPair()
  const review=await actor('admin',['cases'])
  const report=async codes=>{
    const id=randomUUID()
    const items=[]
    for(const code of codes){
      const policyId=randomUUID(),points=code==='T01'?5:10,days=code==='T01'?30:60
      await collection('reportPolicies').insertOne({_id:policyId,code,subjectRole:'tutor',status:'published',effectiveAt:new Date('2020-01-01'),points,days})
      items.push({reasonCode:code,days,points,policyId})
    }
    await collection('moderationCases').insertOne({_id:id,parentId:p.id,tutorId:t.id,subjectRole:'tutor',subjectAccountId:t.id,reporterId:p.id,
      status:'processing',assignee:review.id,version:2,reasonCode:codes[0],items})
    return 'admin/cases/'+id
  }
  const first=await report(['T01','T02'])
  const input={version:2,reason:'Đã kiểm tra',action:'individual',verdicts:['uphold','reject']}
  await review.post(first+'/preview',{...input,stopped:[true,false]}).expect(400)
  const preview=(await review.post(first+'/preview',input).expect(200)).body
  assert.equal(preview.after.D,5)
  assert.equal((await User.findById(t.id)).tutorIncidents.length,0)
  await review.post(first+'/manage',input).expect(200)
  const original=first.split('/').at(-1)
  const second=await report(['T02','T01'])
  const merged={...input,links:[original,'separate'],verdicts:['uphold','uphold'],stopped:[true,false]}
  const outcome=(await review.post(second+'/preview',merged).expect(200)).body
  assert.deepEqual(outcome.after,{count:2,K:1,D:15,locked:false})
  await review.post(second+'/manage',merged).expect(200)
  assert.equal((await User.findById(t.id)).tutorIncidents.length,2)
  const totals=(await review.get('admin/cases?subjectAccountId='+t.id).expect(200)).body.summary
  assert.equal(totals.reduce((sum,d)=>sum+d.confirmed,0),2)
  await review.post(first+'/manage',{action:'reverse',version:3,reason:'Đảo vụ gốc'}).expect(200)
  assert.equal((await User.findById(t.id)).tutorIncidents.length,2)
  const reverse={action:'reverse',version:3,reason:'Đảo'}
  const result=(await review.post(second+'/preview',reverse).expect(200)).body
  assert.equal(result.after.count,0)
  await review.post(second+'/manage',reverse).expect(200)
  await review.post(second+'/manage',reverse).expect(409)
  assert.equal((await User.findById(t.id)).tutorIncidents.length,0)
  const mine=(await p.get('reports')).body.items
  assert.equal(mine[0].impact,undefined)
  assert.equal(mine[0].items[0].incidentId,undefined)
})

test('UC10: supplement linked to the right respondent, audit and case, including appeal',async()=>{
  const policyId=randomUUID()
  await collection('reportPolicies').insertOne({_id:policyId,code:'T01',subjectRole:'tutor',status:'published',effectiveAt:new Date('2020-01-01'),points:5,days:30})
  const {t,p}=await verifiedPair()
  const a=await actor('admin',['cases'])
  const other=await actor('parent')
  const image=await sharp({create:{width:20,height:20,channels:3,background:'white'}}).png().toBuffer()
  const link='reports/profile:'+t.id
  const evidenceId=(await p.post(link+'/evidence',image).expect(201)).body.id
  const body={reasonCode:'T01',description:'Kiểm tra',occurredAt:new Date(),evidenceId}
  await p.post(link,body).expect(200)
  await p.post(link,{...body,refund:true}).expect(409)
  const path='reports/'+evidenceId
  const url='admin/cases/'+evidenceId
  const reason='Đối chiếu'
  await a.post(url+'/manage',{action:'claim',version:1,reason}).expect(200)
  await a.post(url+'/manage',{action:'supplement',version:2,reason}).expect(200)
  await other.post(path+'/supplement',image).expect(404)
  const extra=(await t.post(path+'/supplement',image).expect(201)).body.id
  const answer={action:'supplement',version:3,evidenceId:extra,description:'Bổ sung'}
  await p.post(path+'/respond',answer).expect(403)
  await t.post(path+'/respond',answer).expect(200)
  await t.post(path+'/respond',answer).expect(409)
  const item=(await a.get('admin/cases?q='+evidenceId)).body.items[0]
  assert.equal(item.responses.length,1)
  assert.equal(item.responses[0].hasFile,true)
  await a.get(url+'/evidence?response='+encodeURIComponent(item.responses[0]._id)).expect(200)
  await a.post(url+'/manage',{action:'reject',version:4,reason}).expect(200)
  await p.post(path+'/respond',{action:'appeal',version:5,description:'Xem lại'}).expect(200)
  assert.equal(await collection('caseResponses').countDocuments({caseId:evidenceId}),2)
  await collection('reportPolicies').deleteOne({_id:policyId})
})

test('UC8/10: tutor role lock preserves only own appeal, support and account history',async()=>{
  const policyId=randomUUID()
  await collection('reportPolicies').insertOne({_id:policyId,code:'T01',subjectRole:'tutor',status:'published',effectiveAt:new Date('2020-01-01'),points:5,days:30})
  const {p,t}=await verifiedPair()
  const outsider=await actor('tutor')
  const reviewer=await actor('admin',['cases'])
  const image=await sharp({create:{width:20,height:20,channels:3,background:'white'}}).png().toBuffer()
  const source='reports/profile:'+t.id
  const evidenceId=(await p.post(source+'/evidence',image).expect(201)).body.id
  await p.post(source,{reasonCode:'T01',description:'Kiểm tra',occurredAt:new Date(),evidenceId}).expect(200)
  const path='admin/cases/'+evidenceId+'/manage'
  await reviewer.post(path,{action:'claim',reason:'Xét vụ',version:1}).expect(200)
  await reviewer.post(path,{action:'reject',reason:'Thiếu căn cứ',version:2}).expect(200)
  for(const u of [t,outsider]){
    for(let i=1;i<=4;i++)await transaction(session=>applyTutorIncident(u.id,String(i),1,true,session))
    assert.equal((await u.get('auth/me')).body.user.tutorLocked,true)
    for(const url of ['connections','tokens/package','verification','posts/mine','teaching'])await u.get(url).expect(403)
    await u.post('connections',{targetId:p.id,requestId:randomUUID()}).expect(403)
    await u.post('posts',{}).expect(403)
    await u.get('tokens?reference=mine').expect(200)
    await u.get('teaching/notifications').expect(200)
  }
  assert.equal((await outsider.get('reports')).body.items.length,0)
  assert.equal((await t.get('reports')).body.items[0]._id,evidenceId)
  const report='reports/'+evidenceId
  await outsider.post(report+'/supplement',image).expect(404)
  await t.post(report+'/respond',{action:'confirm',version:3}).expect(403)
  await t.post(report+'/evidence',image).expect(403)
  const extra=(await t.post(report+'/supplement',image).expect(201)).body.id
  const response={action:'appeal',version:3,description:'Xin xem lại',evidenceId:extra}
  await outsider.post(report+'/respond',response).expect(409)
  await t.post(report+'/respond',response).expect(200)
  await t.post(report+'/respond',response).expect(409)
  await t.post('support',{requestId:randomUUID(),body:'Về khiếu nại'}).expect(200)
  assert.equal((await outsider.get('support')).body.items.length,0)
  const reviewId = randomUUID()
  await collection('reviews').insertOne({ _id: reviewId, tutorId: t.id, parentId: p.id, shareComment: true, commentModerationStatus: 'approved', comment: 'Gia sư đến muộn và giảng bài quá nhanh.', status: 'SCORED', scoreUnits: 60 })
  const publicReview = (await p.get('reviews/tutor/' + t.id).expect(200)).body.items.find(item => item.comment === 'Gia sư đến muộn và giảng bài quá nhanh.')
  const commentPath = 'reviews/tutor/' + t.id + '/comments/' + publicReview.publicId + '/report'
  const proof = (await t.post('reports/evidence', image).expect(201)).body.id
  await t.get('reports/evidence/' + proof).expect(200)
  await outsider.get('reports/evidence/' + proof).expect(403)
  assert.ok((await t.get('reviews/mine').expect(200)).body.items.some(item => item.id === reviewId))
  const appeal = { kind: 'appeal', reason: 'Đề nghị đối chiếu lịch học.', evidenceIds: [proof] }
  await outsider.post(commentPath, appeal).expect(403)
  await t.post(commentPath, { reason: 'Báo cáo thông thường vẫn bị khóa.' }).expect(403)
  await t.post(commentPath, appeal).expect(200)
  assert.equal((await collection('reviews').findOne({ _id: reviewId })).commentModerationStatus, 'approved')
  await t.post('admin/reviews/' + reviewId + '/moderate', { decision: 'approved', reason: 'Không có quyền.' }).expect(403)
  await User.updateOne({_id:t.id},{accountStatus:'disabled'})
  for(const url of ['reports','support','tokens'])await t.get(url).expect(403)
  await t.post('support',{requestId:randomUUID(),body:'Về khiếu nại'}).expect(403)
  await collection('reportPolicies').deleteOne({_id:policyId})
})

test('UC9: only the assigned agent can reply or close a ticket, each change notifies once',async()=>{
  const owner=await actor('parent')
  const unrelated=await actor('tutor')
  const a=await actor('admin',['support'])
  const b=await actor('admin',['support'])
  const code=(await owner.post('support',{body:'Trợ giúp',requestId:randomUUID()}).expect(200)).body.code
  const ticket=(await a.get('admin/support?q='+code)).body.items[0]
  const path='admin/support/'+ticket._id+'/manage'
  const claim={action:'claim',version:0,reason:'Kiểm tra'}
  await (await actor('admin',['dashboard'])).post(path,claim).expect(403)
  await a.post(path,claim).expect(200)
  await b.post(path,claim).expect(409)
  const reply={...claim,version:1,action:'reply',reply:'Đã xử lý yêu cầu'}
  await b.post(path,reply).expect(403)
  await a.post(path,reply).expect(200)
  await a.post(path,reply).expect(409)
  await a.post(path,{...claim,action:'finish',version:2}).expect(200)
  const data=(await owner.get('support')).body.items[0]
  assert.deepEqual(data.replies,[reply.reply])
  assert.equal(data.status,'done')
  const notifications=(await owner.get('teaching/notifications')).body.items
  assert.deepEqual(notifications.map(n=>n.type).sort(),['supportDone','supportReply'])
  assert.ok(notifications.every(n=>n.reference===code))
  assert.equal((await unrelated.get('teaching/notifications')).body.items.length,0)
  await a.get('admin/payments').expect(403)
  await a.get('admin/dashboard').expect(403)
})

test('Admin ranking reads saved metrics, pending jobs and current restrictions separately',async()=>{
  const tutor=await actor('tutor')
  const admin=await actor('admin',['ranking'])
  const owner=await actor('admin',['ranking','tokens','accounts'])
  const query='admin/ranking?q='+tutor.id
  await tutor.get(query).expect(403)
  await (await actor('admin',['accounts'])).get(query).expect(403)
  const initial=(await admin.get(query).expect(200)).body.items[0]
  assert.equal(initial.hasResult,false)
  assert.equal(initial.pending,false)
  assert.equal(initial.priorityScore,undefined)
  assert.equal(initial.name,undefined)
  await collection('tutorStats').insertOne({_id:tutor.id,N:4,G:3,T:2,ratingAvg:4,priorityScore:70,policyVersion:2,internalNote:'private'})
  await collection('rankingHistory').insertMany(Array.from({length:31},(_,i)=>({
    tutorId:tutor.id,revision:i,trigger:'review',changedAt:new Date(),oldScore:i,newScore:i+1,policyVersion:2,internalNote:'private'
  })))
  for(let i=1;i<=4;i++)await transaction(session=>applyTutorIncident(tutor.id,String(i),1,true,session))
  const restricted=(await admin.get(query+'&status=locked').expect(200)).body.items[0]
  assert.equal(restricted.pending,true)
  assert.equal(restricted.locked,true)
  assert.equal(restricted.incidents,4)
  assert.equal(restricted.priorityScore,70)
  assert.equal(restricted.history.length,30)
  assert.equal(restricted.history[0].revision,30)
  for(const key of ['T','emailNormalized','name','internalNote','tutorIncidents'])assert.equal(restricted[key],undefined)
  assert.equal(restricted.history[0].internalNote,undefined)
  assert.equal((await admin.get(query+'&status=unlocked')).body.total,0)
  const full=(await owner.get(query)).body.items[0]
  assert.equal(full.T,2)
  assert.equal(full.name,'QA tutor')
  await admin.get(query+'&status=invalid').expect(400)
  await transaction(session=>applyTutorIncident(tutor.id,'4',2,false,session))
  assert.equal((await admin.get(query+'&status=unlocked')).body.items[0].incidents,3)
  assert.equal(await collection('rankingHistory').countDocuments({tutorId:tutor.id}),31)
  assert.equal((await collection('tutorStats').findOne({_id:tutor.id})).priorityScore,70)
})

test('Admin creation receipts prevent duplicate FAQ and policy drafts, including after rollback',async()=>{
  const admin=await actor('admin',['policies','support','posts'])
  const denied=await actor('admin',['dashboard'])
  const key=randomUUID()
  const rows=[
    ['faq','faq',{action:'create',question:'Cách gửi yêu cầu',answer:'Mở kết nối'}],
    ['report-policies','reportPolicies',{action:'draft',subjectRole:'parent',code:'P91',label:'Kiểm tra',evidence:'Tệp riêng',points:5}]
  ]
  for(const [area,name,values] of rows){
    const url='admin/'+area+'/new/manage'
    const body={...values,reason:'Kiểm thử',requestId:key}
    const id=admin.id+':'+area+':'+key
    await denied.post(url,body).expect(403)
    await admin.post(url,{...body,requestId:''}).expect(400)
    const invalid=area==='faq'?{answer:''}:{points:11}
    await admin.post(url,{...body,...invalid}).expect(400)
    assert.equal(await collection('adminCreationRequests').findOne({_id:id}),null)
    const pair=await Promise.all([admin.post(url,body),admin.post(url,body)])
    const result=pair.find(r=>r.status===200)
    assert.ok(result&&pair.every(r=>[200,409].includes(r.status)))
    const retry=await admin.post(url,body).expect(200)
    assert.equal(retry.body.repeat,true)
    assert.equal(retry.body.id,result.body.id)
    await admin.post(url,{...body,reason:'Mục đích khác'}).expect(409)
    assert.equal(await collection(name).countDocuments({_id:result.body.id}),1)
    assert.equal(await collection('adminAudit').countDocuments({actorId:admin.id,area}),1)
    const receipt=await collection('adminCreationRequests').findOne({_id:id})
    assert.deepEqual(Object.keys(receipt).sort(),['_id','createdAt','digest','reference'])
    assert.equal(receipt.reference,result.body.id)
  }
  await admin.post('admin/posts/new/manage',{action:'create',reason:'Kiểm thử'}).expect(403)
  assert.equal(await collection('reportPolicies').countDocuments({code:'P91',status:'draft'}),1)
})

test('Merge UC1/8: deleted role can be restored only by an authorized admin, both APIs respect open refunds', async () => {
  const p = await actor('parent')
  const admin = await actor('admin', ['accounts'])
  const path = 'admin/parents/' + p.id
  const refund = { _id:randomUUID(), caseId:randomUUID(), parentId:p.id, status:'pending_execution' }
  await collection('refundRequests').insertOne(refund)
  const input = { version:0, reason:'Kiểm tra chặn xóa vai trò' }
  await admin.remove(path,input).expect(409)
  await admin.post(path+'/manage',{ ...input, action:'delete' }).expect(409)
  await collection('refundRequests').updateOne({_id:refund._id},{$set:{status:'completed'}})
  await admin.remove(path,input).expect(200)
  await p.get('auth/me').expect(401)
  const deleted = (await admin.get('admin/parents?status=deleted').expect(200)).body
  assert.ok(deleted.items.some(item=>item.id===p.id && item.isDeleted))
  await (await actor('admin',['support'])).post(path+'/restore',{...input,version:1}).expect(403)
  await admin.post(path+'/restore',{...input,version:1}).expect(200)
  await p.get('auth/me').expect(401)
  const restored=await User.findById(p.id)
  assert.deepEqual([...restored.deletedRoles],[])
  assert.equal(restored.sessionVersion,2)
})

test('Merge UC2/7: stale feed version, duplicate receipt and post-commit delivery', async () => {
  const {t,p}=await verifiedPair()
  const id = randomUUID()
  await collection('posts').insertOne({_id:id,authorId:p.id,authorRole:'parent',kind:'parent_need',status:'published',version:2})
  const path='posts/'+id+'/connect'
  const input={requestId:randomUUID(),version:2}
  const events=[]
  const listener=change=>events.push(change.event)
  committed.on('change',listener)
  try {
    await t.post(path,{...input,version:1}).expect(409)
    assert.deepEqual(events,[])
    const created=(await t.post(path,input).expect(201)).body
    const retry=(await t.post(path,input).expect(201)).body
    assert.equal(created._id,retry._id)
    assert.equal(created.sourcePostId,id)
    assert.equal((await collection('posts').findOne({_id:id})).interests,1)
    assert.equal(events.filter(name=>name==='connection:changed').length,1)
    assert.equal((await readWallet(t.id)).held,0)
  } finally { committed.off('change',listener) }
})

test('Merge UC10: combine decisions once, ignore reversed and expired penalties', () => {
  const at=new Date('2026-12-01T00:00:00Z')
  const legacy={_id:'ops',upheld:true,decidedAt:at,verdicts:['uphold','uphold'],
    items:[10,15].map(points=>({incidentId:'same',points,days:60,reasonCode:'T02',stopped:true,policyId:'policy'}))}
  const detail={_id:'console',primaryGroup:'T',decision:'confirmed',penaltyPoints:12,countsTowardK:true,
    decidedAt:at,durationDays:60}
  const rows=[legacy,detail,{...legacy,_id:'reversed',upheld:false,items:[]}]
  const stats=computeTutorPenalties(rows,at)
  assert.deepEqual([stats.basePenalty,stats.K,stats.D],[27,2,32])
  assert.equal(computeTutorPenalties(rows,new Date('2027-05-01')).D,0)
  const parent=computeParentStatsFromData({parentId:'p',asOf:at,moderationCases:rows.map(row=>({...row,subjectRole:'parent'}))})
  assert.equal(parent.C,73)
  assert.equal(parent.requiresPostModeration,true)
})

test('Merge UC6/10: one periodic review per parent and period, permission checks and controlled score refresh', async () => {
  const { t, p } = await verifiedPair()
  const stranger = await actor('parent')
  const id = randomUUID()
  const path = 'teaching/' + id
  await collection('teachingRecords').insertOne({ _id: id, connectionId: id, parentId: p.id,
    tutorId: t.id, status: 'active', confirmedAt: new Date() })
  await t.get(path + '/review-form').expect(403)
  await stranger.get(path + '/review-form').expect(403)
  const { formVersion, eligiblePeriodKey } = (await p.get(path + '/review-form').expect(200)).body
  assert.equal(eligiblePeriodKey, 'P1')
  const data = { formVersion, answers: { clarity: 5, preparation: 5, commitment: 5, support: 5, progress: 5 },
    shareComment: true, comment: 'Giải thích dễ hiểu' }
  const url = path + '/reviews/' + eligiblePeriodKey
  await stranger.put(url, data).expect(403)
  await t.put(url, data).expect(403)
  await p.put(path + '/reviews/P2', data).expect(409)
  const { review } = (await p.put(url, data).expect(200)).body
  assert.equal(review.rating, 5)
  assert.equal(review.commentModerationStatus, 'approved')
  assert.equal((await p.put(url, data).expect(200)).body.review.created, false)
  assert.equal(await collection('reviews').countDocuments({ teachingId: id }), 1)
  assert.ok(await collection('rankingJobs').findOne({ accountId: t.id }))
  assert.equal((await collection('tutorStats').findOne({ _id: t.id })).ratingAvg, 5)
  assert.equal((await collection('tutorStats').findOne({ _id: t.id })).priorityScore, undefined)
  const moderator = await actor('admin', ['cases'])
  const moderate = 'admin/reviews/' + encodeURIComponent(review.id) + '/moderate'
  const exclude = { decision: 'rejected', removeFromScore: true, invalidityReason: 'ineligible', reason: 'Kiểm tra phiếu' }
  await (await actor('admin',['support'])).post(moderate, exclude).expect(403)
  assert.equal((await moderator.post(moderate, exclude).expect(200)).body.scoreRecalculated, false)
  assert.equal((await collection('tutorStats').findOne({ _id: t.id })).N, 0)
  const previous = app.locals.reviewWorker
  try {
    app.locals.reviewWorker = true
    const restore = { decision: 'approved', restoreToScore: true, reason: 'Đã đối chiếu' }
    assert.equal((await moderator.post(moderate, restore).expect(200)).body.scoreRecalculated, true)
    assert.ok(await collection('tutorStats').findOne({ _id: t.id }))
  } finally {
    app.locals.reviewWorker = previous
  }
  await p.post(path + '/end', { review: data }).expect(200)
  await p.put(url, data).expect(409)
})
