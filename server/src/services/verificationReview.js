import { randomUUID } from 'node:crypto'
import { collection, ensure, requiredText, transaction, scheduleRankRefresh, notify } from './domain.js'
import { requiredKinds, extras, publishPortrait, lockRequiredVerification } from './verification.js'

const types = ['verified','supplement','rejected']
function table(group) {
  ensure(group==='main'||extras.includes(group),400)
  return collection(group==='main'?'verification':'additionalVerification')
}

async function logReview(row,actorId,action,before,session){
  await collection('adminAudit').insertOne({_id:randomUUID(),area:'verifications',reference:row._id,actorId,
    action,before,after:row.status,reason:row.reason??'',version:row.version,createdAt:new Date()},{session})
}

export function claimReview(id, group, version, actorId) {
  ensure(Number.isSafeInteger(version),400)
  return transaction(async session=>{
    if(group==='main')await lockRequiredVerification(id,session)
    const record=await table(group).findOneAndUpdate(
      {_id:id,status:'pending',version,$or:[{assigneeId:null},{assigneeId:actorId}]},
      {$set:{status:'processing',assignee:actorId,assigneeId:actorId,claimedAt:new Date(),assignedAt:new Date()}},
      {session,returnDocument:'after'})
    ensure(record)
    await logReview(record,actorId,'claim','pending',session)
    return record
  })
}

export function unclaimReview(id, version, actorId) {
  return transaction(async session=>{
    const record=await table('main').findOneAndUpdate(
      {_id:id,version,$or:[{status:'processing',assignee:actorId},{status:'pending',assigneeId:actorId}]},
      {$set:{status:'pending'},$unset:{assignee:1,assigneeId:1,assignedAt:1,claimedAt:1}},
      {session,returnDocument:'after'})
    ensure(record)
    await logReview(record,actorId,'unclaim','processing',session)
  })
}

export function decideReview(id, group, input, actorId) {
  const {version,status,documents,reason}=input??{}
  ensure(types.includes(status)&&Array.isArray(documents),400)
  const records=table(group)
  return transaction(async session=>{
    if(group==='main')await lockRequiredVerification(id,session)
    const record=await records.findOne({_id:id,status:'processing',assignee:actorId},{session})
    ensure(record&&record.version===version)
    ensure(record.documents.length===documents.length,400)
    const checked=record.documents.map(d=>{
      const item=documents.find(i=>i?.id===d.id)
      ensure(types.includes(item?.status)&&(status!=='verified'||item.status==='verified'),400,'Cần xét từng tài liệu.')
      return {...d,status:item.status,reason:item.status==='verified'?'':requiredText(item.reason,'reason')}
    })
    const owner=record.owner??record._id
    const decision={...record,owner,documents:checked,status,reviewer:actorId,decidedAt:new Date(),
      reason:status==='verified'?'':requiredText(reason,'reason')}
    if(group==='main'&&status==='verified'){
      ensure(requiredKinds.every(k=>checked.some(d=>d.kind===k))&&input.portraitChecked===true,400,'Kiểm tra đủ hồ sơ và ảnh không chứa liên hệ.')
      await publishPortrait(record,session)
      decision.avatar=true
    }
    await records.replaceOne({_id:record._id},decision,{session})
    const ref=record._id+':'+version
    await collection('verificationHistory').insertOne({...decision,_id:ref},{session})
    await logReview(decision,actorId,'decide','processing',session)
    await notify('verification:'+ref,owner,status,ref,session,'tutor')
    await scheduleRankRefresh(owner,'verification',session)
    return decision
  })
}
