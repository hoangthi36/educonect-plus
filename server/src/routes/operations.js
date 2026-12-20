import { incidentSummary } from '../services/incidents.js'
import { Router } from 'express'
import { createHash, randomUUID } from 'node:crypto'
import User from '../models/User.js'
import { requirePermission } from '../middleware/auth.js'
import { rolesOf } from '../utils/safeUser.js'
import { collection, ensure, requiredText, transaction, scheduleRankRefresh, notify } from '../services/domain.js'
import { validateRegistration } from '../utils/validation.js'
import { hashPassword } from '../utils/password.js'
import { createPost, postFields, authorOf } from './posts.js'

const month=d=>new Date(+d+25200000).toISOString().slice(0,7)
function range(q){
  const today=month(new Date())
  const parse=s=>{
    ensure(/^\d{4}-(0[1-9]|1[012])$/.test(s),400)
    return new Date(s+'-01T00:00:00+07:00')
  }
  const to=parse(q.to||today)
  const from=q.from?parse(q.from):new Date(to)

  const months=[]
  const d=parse(month(from))
  while(d<=to && months.length<=120){
    months.push(month(d))
    d.setUTCDate(d.getUTCDate()+32)
    d.setTime(+parse(month(d)))
  }
  ensure(months.length>0&&months.length<=120,400,'Khoảng thời gian không hợp lệ.')
  return {months,limit:{$gte:parse(months[0]),$lt:d}}
}
export function monthRange(q){
  const end=q.to||month(new Date())
  ensure(/^\d{4}-(0[1-9]|1[012])$/.test(end),400)
  const start=new Date(end+'-01T00:00:00Z')
  start.setUTCMonth(start.getUTCMonth()-11)
  return range({...q,from:q.from||start.toISOString().slice(0,7)})
}
const permissions={clients:'accounts',parents:'accounts',tutors:'accounts',connections:'connections',posts:'posts',payments:'tokens',
  ledger:'tokens',support:'support',faq:'support',audit:'audit',ranking:'ranking',teaching:'connections'}
const tables={ledger:'tokenLedger',support:'tickets',audit:'adminAudit',teaching:'teachingRecords'}
const roles={parents:'parent',tutors:'tutor'}
const clients=()=>({$or:[member('parent'),member('tutor')]})
const other=role=>role==='parent'?'tutor':'parent'
export function member(role,deleted=false){
  return {role:{$ne:'admin'},$or:[{role},{role:other(role),otherProfile:{$exists:true}}],deletedRoles:deleted?role:{$ne:role}}
}
const can=(req,permission)=>req.authUser.adminPermissions.includes(permission)
const escape=s=>String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const creationFields={
  posts:['owner','role','title','description','subject','level','area','schedule','budget'],
  faq:['question','answer'],
  'report-policies':['code','subjectRole','label','evidence','points']
}

// Claim before inserting the domain record. A failed transaction also rolls back this receipt.
export async function claimAdminCreation(req,area,session){
  const input=req.body
  const requestId=requiredText(input.requestId,'requestId',64)
  ensure(/^[a-zA-Z0-9_-]+$/.test(requestId),400)
  const key=req.authUser.id+':'+area+':'+requestId
  const fields=['action','reason',...creationFields[area]]
  const digest=createHash('sha256').update(JSON.stringify(fields.map(k=>input[k]))).digest('hex')
  const receipts=collection('adminCreationRequests')
  const existing=await receipts.findOne({_id:key},{session})
  if(existing){
    ensure(existing.digest===digest,409,'Nội dung đã thay đổi. Hãy mở lại biểu mẫu để tạo yêu cầu mới.')
    return {repeat:true,id:existing.reference}
  }
  const reference=randomUUID()
  await receipts.insertOne({_id:key,digest,reference,createdAt:new Date()},{session})
  return {repeat:false,id:reference}
}

export async function audit(req,area,id,action,reason,before,after,session){
  await collection('adminAudit').insertOne({_id:randomUUID(),actorId:req.authUser.id,area,reference:String(id),
    action,reason,before,after,createdAt:new Date()},{session})
}
const queues=[
  ['verifications','verification','verification',{status:'pending'}],
  ['verifications','additionalVerification','verification',{status:'pending'}],
  ['posts','posts','posts',{status:'pending'}],
  ['cases','moderationCases','cases',{status:{$nin:['done','reversed']}}],
  ['refunds','moderationCases','refunds',{refundStatus:'executing'}],
  ['payments','payments','tokens',{status:{$in:['review','reconciling']}}],
  ['support','tickets','support',{status:'open'}],
]

async function dashboard(req,res){
  const {months,limit}=monthRange(req.query)
  const stats={},waiting=[]
  if(can(req,'accounts')){
    for(const [area,role] of Object.entries(roles)){
      stats[area]=await User.countDocuments(member(role))
      stats[area+'Disabled']=await User.countDocuments({...member(role),accountStatus:'disabled'})
    }
    stats.unique=await User.countDocuments({$or:[member('parent'),member('tutor')]})
  }
  for(const [area,table,perm,filter] of queues){
    if(!can(req,perm))continue
    stats[area]=(stats[area]??0)+await collection(table).countDocuments(filter)
    const rows=await collection(table).find(filter,{projection:{createdAt:1,submittedAt:1,status:1,assignee:1,refundStatus:1,group:1}})
      .sort({[area==='verifications'?'submittedAt':'createdAt']:1}).limit(5).toArray()
    waiting.push(...rows.map(r=>({...r,area})))
  }
  if(can(req,'connections')){
    const records=collection('teachingRecords')
    stats.confirmed=await records.countDocuments({confirmedAt:limit})
    stats.active=await records.countDocuments({status:'active'})
    stats.ended=await records.countDocuments({endedAt:limit})
  }
  if(can(req,'cases'))stats.upheld=(await incidentSummary({upheld:true},limit)).reduce((n,row)=>n+row.confirmed,0)
  const when=r=>r.submittedAt??r.createdAt
  waiting.sort((a,b)=>when(a)-when(b))
  const result={stats,waiting,asOf:new Date(),from:months[0],to:months.at(-1)}
  if(can(req,'tokens')){
    stats.refunded=await collection('tokenLedger').countDocuments({type:'refund',createdAt:limit})
    const rows=await collection('payments').aggregate([
      {$match:{status:'paid',currency:'VND',updatedAt:limit}},
      {$group:{_id:{$dateToString:{format:'%Y-%m',date:'$updatedAt',timezone:'Asia/Ho_Chi_Minh'}},amount:{$sum:'$amount'},count:{$sum:1}}}
    ]).toArray()
    result.revenue=months.map(m=>rows.find(r=>r._id===m)??{_id:m,amount:0,count:0})
  }
  res.json(result)
}
// Start with accounts, not stats. A pending job is not a computed rating.
async function rankingList(req,res,page){
  const q=req.query
  const filter=member('tutor')
  if(q.status){
    ensure(['locked','unlocked'].includes(q.status),400,'Trạng thái khóa không hợp lệ.')
    filter['tutorIncidents.3']={$exists:q.status==='locked'}
  }
  if(q.from||q.to)filter.createdAt=monthRange(q).limit
  if(q.q){
    const pattern=new RegExp(escape(requiredText(q.q,'q',80)),'i')
    filter.$and=[{$or:[
      {$expr:{$regexMatch:{input:{$toString:'$_id'},regex:pattern}}},
      ...(can(req,'accounts')?[{name:pattern}]:[])
    ]}]
  }
  const projection={createdAt:1,tutorIncidents:1,accountStatus:1,...(can(req,'accounts')?{name:1}:{})}
  const users=await User.collection.find(filter,{projection}).sort({createdAt:q.order==='asc'?1:-1,_id:1})
    .skip((page-1)*20).limit(20).toArray()
  const ids=users.map(user=>String(user._id))
  const fields={S:1,N:1,G:1,H:1,M:1,Q:1,priorityScore:1,ratingAvg:1,penaltyPoints:1,positiveRate:1,
    policyVersion:1,sourceVersion:1,computedAt:1,nextRecalcAt:1,tier:1,...(can(req,'tokens')?{T:1}:{})}
  const [total,stats,jobs,history]=await Promise.all([
    User.collection.countDocuments(filter),
    collection('tutorStats').find({_id:{$in:ids}},{projection:fields}).toArray(),
    collection('rankingJobs').find({_id:{$in:ids.flatMap(id=>['tutor:'+id,id])},subjectRole:{$ne:'parent'}},
      {projection:{revision:1,processedRevision:1,reason:1}}).toArray(),
    collection('rankingHistory').aggregate([
      {$match:{tutorId:{$in:ids}}},
      {$project:{_id:0,tutorId:1,revision:1,trigger:1,oldScore:1,newScore:1,changedAt:1,policyVersion:1}},
      {$sort:{tutorId:1,changedAt:-1,revision:-1}},
      {$group:{_id:'$tutorId',rows:{$firstN:{n:30,input:'$$ROOT'}}}}
    ]).toArray()
  ])
  const items=users.map(user=>{
    const id=String(user._id)
    const result=stats.find(s=>s._id===id)
    const job=jobs.find(j=>j._id==='tutor:'+id)??jobs.find(j=>j._id===id)
    const incidents=new Set(user.tutorIncidents??[]).size
    return {...result,_id:id,name:user.name,createdAt:user.createdAt,accountStatus:user.accountStatus,
      incidents,locked:incidents>=4,history:history.find(h=>h._id===id)?.rows??[],
      pending:Boolean(job&&job.revision>(job.processedRevision??0)),reason:job?.reason,
      hasResult:Boolean(result)}
  })
  res.json({items,total,page})
}

async function list(req,res){
  const area=req.params.area, role=roles[area],q=req.query
  const page=Number(q.page??1)
  ensure(Number.isSafeInteger(page)&&page>0,400)
  if(area==='ranking')return rankingList(req,res,page)
  const account=role||area==='clients'
  const table=account?User.collection:collection(tables[area]??area)
  const filter=role?member(role,q.status==='deleted'):account?clients():{}
  if(area==='payments'&&q.queue)filter.status={$in:['review','reconciling']}
  if(q.status && q.status!=='deleted') filter[account?'accountStatus':'status']=requiredText(q.status,'status',50)
  if(!account&&q.status==='deleted')filter.status='deleted'
  if(q.role&&!role)filter.role=requiredText(q.role,'role',20)
  if(q.type&&!role)filter.type=requiredText(q.type,'type',40)
  if(area==='posts')for(const k of ['subject','area','owner'])if(q[k])filter[k]=new RegExp(escape(requiredText(q[k],k,100)),'i')
  const time=area==='payments'?'updatedAt':area==='teaching'?(q.status==='ended'?'endedAt':'confirmedAt'):'createdAt'
  if(q.from||q.to)filter[time]=monthRange(q).limit
  if(q.q){
    const pattern=new RegExp(escape(requiredText(q.q,'q',140)),'i')
    filter.$and=[{$or:['name','emailNormalized','parentId','tutorId','postId','owner','title','reference','caseId','code','actorId','question'].map(k=>({[k]:pattern}))
      .concat({$expr:{$regexMatch:{input:{$toString:'$_id'},regex:pattern}}})}]
  }
  const projection=account?{name:1,role:1,accountStatus:1,emailNormalized:1,createdAt:1,sessionVersion:1,tutorIncidents:1,deletedRoles:1,'otherProfile.location':1}:
    area==='teaching'||area==='connections'?{privateReason:0,proposal:0}:{}
  const items=await table.find(filter,{projection}).sort({[time]:q.order==='asc'?1:-1,_id:1}).skip((page-1)*20).limit(20).toArray()
  for(const row of items){
    if(account){
      row.roles=rolesOf(row)
      delete row.otherProfile
    }
    if(role){
      const id=String(row._id)
      row.count=await collection('connections').countDocuments({[role+'Id']:id})
      row.version=row.sessionVersion??0
      row.status=row.deletedRoles?.includes(role)?'deleted':row.accountStatus
      row.incidents=row.tutorIncidents?.length??0
      if(role==='tutor'){
        row.verification=(await collection('verification').findOne({_id:id},{projection:{status:1}}))?.status??'draft'
        row.eligible=Boolean(await authorOf(id,'tutor'))
        if(can(req,'tokens')) row.balance=(await collection('tokenBalances').findOne({_id:id}))?.available??0
        row.stars=(await collection('tutorStats').findOne({_id:id}))?.ratingAvg??null
      }
    }
    if(account){row.role=role??row.roles.join(' / ');delete row.tutorIncidents;delete row.sessionVersion;delete row.deletedRoles}
    if(area==='connections' && can(req,'tokens')) row.events=await collection('tokenLedger').find({reference:row._id}).toArray()
  }
  res.json({items,page,total:await table.countDocuments(filter)})
}
async function accountAction(area,id,input,session,actorId){
  const role=roles[area]
  ensure(/^[a-f0-9]{24}$/.test(id),400)
  const target=await User.findOne({_id:id,...member(role,input.action==='restore')}).session(session)
  ensure(target && target.sessionVersion===input.version)
  const before=input.action==='restore'?'deleted':target.accountStatus
  if(input.action==='edit'){
    target.name=requiredText(input.name,'name',80)
    ensure(target.name.length>=2,400)
  }else if(input.action==='delete'){
    const owner={[role+'Id']:id}
    for(const [table,match] of [
      ['tokenHolds',{...owner,state:'held'}],['teachingRecords',{...owner,status:'active'}],
      ['moderationCases',{...owner,$or:[{status:{$nin:['done','reversed']}},{refundStatus:{$in:['requested','executing']}}]}],
      ...(role==='tutor'?[['payments',{tutorId:id,status:{$in:['pending','review','reconciling']}}]]:[])
    ]){
      const block=await collection(table).findOne(match,{session,projection:{_id:1}})
      ensure(!block,409,'Cần xử lý trước '+block?._id)
    }
    target.deletedRoles.addToSet(role)
  }else if(input.action==='restore')target.deletedRoles.pull(role)
  else {
    ensure(['disable','enable'].includes(input.action),400)
    target.accountStatus=input.action==='disable'?'disabled':'active'
    ensure(before!==target.accountStatus)
  }
  target.sessionVersion++
  await target.save({session})
  if(['enable','disable'].includes(input.action)){
    await collection('accountDecisions').insertOne({_id:randomUUID(),accountId:id,actorId,status:target.accountStatus,
      reason:input.reason,createdAt:new Date(),version:target.sessionVersion},{session})
  }
  if(role==='tutor'||rolesOf(target).includes('tutor'))await scheduleRankRefresh(id,'account',session)
  return [before,input.action==='delete'?'deleted':target.accountStatus]
}

export function operations(protect){
  const router=Router()
  router.get('/counts',async(req,res)=>{
    const counts={}
    for(const [area,table,perm,filter] of queues)if(can(req,perm))counts[area]=(counts[area]??0)+await collection(table).countDocuments(filter)
    res.json({counts})
  })
  router.get('/dashboard',requirePermission('dashboard'),dashboard)
  router.get('/:area',(req,res,next)=>{
    const area=req.params.area
    if(!Object.hasOwn(permissions,area))return next()
    requirePermission(permissions[area])(req,res,err=>err?next(err):list(req,res).catch(next))
  })
  router.post('/:area/:id/manage',protect,async(req,res)=>{
    const {area,id}=req.params
    ensure(['parents','tutors','posts','support','faq'].includes(area)&&can(req,permissions[area]),403)
    const input=req.body
    const reason=requiredText(input?.reason,'reason')
    const action=requiredText(input.action,'action',50)
    const result=await transaction(async session=>{
      let ref=id,before=null,after
      if(id==='new'){
        ensure(action==='create',400)
        if(area==='posts'||area==='faq'){
          const receipt=await claimAdminCreation(req,area,session)
          if(receipt.repeat)return {id:receipt.id,repeat:true}
          ref=receipt.id
        }
        if(roles[area]){
          const data=validateRegistration({name:input.name,email:input.email,password:input.password,role:roles[area]})
          const [user]=await User.create([{name:data.name,emailNormalized:data.email,role:data.role,passwordHash:await hashPassword(data.password)}],{session})
          ref=user.id
        }else if(area==='posts'){
          await createPost(input,input.owner,input.role,session,req.authUser.id,ref)
        }else{
          ensure(area==='faq',400)
          await collection('faq').insertOne({_id:ref,question:requiredText(input.question,'question'),answer:requiredText(input.answer,'answer'),
            status:'draft',createdAt:new Date(),version:1},{session})
        }
        after='created'
      }else if(roles[area]){
        const states=await accountAction(area,id,input,session,req.authUser.id)
        before=states[0]
        after=states[1]
      }else{
        const table=collection(tables[area]??area)
        ensure(Number.isSafeInteger(input.version),400)
        const filter={_id:id,version:input.version}
        const row=await table.findOne(filter,{session})
        ensure(row)
        before=row.status
        const patch={updatedAt:new Date()}
        if(area==='posts'){
          const allowed={open:['edit','hide','delete'],pending:['edit','approve','hide','delete'],
            hidden:['restore','delete'],closed:['delete'],deleted:['restore']}
          ensure(allowed[row.status]?.includes(action),409,'Thao tác không phù hợp trạng thái bài.')
          const transitions={approve:'open',hide:'hidden',restore:row.status==='deleted'?(row.deletedFrom??'hidden'):(row.hiddenFrom??'open'),delete:'deleted'}
          if(action==='edit'){
            ensure(await authorOf(row.owner,row.role,session),403)
            Object.assign(patch,postFields(input))
          }
          else{
            ensure(Object.hasOwn(transitions,action),400)
            patch.status=transitions[action]
            if(action==='delete')patch.deletedFrom=row.status
            if(action==='hide')patch.hiddenFrom=row.status
            if(patch.status==='open'){
              ensure(['pending','hidden','deleted'].includes(row.status)&&!row.image&&await authorOf(row.owner,row.role,session))
              postFields(row)
              patch.firstPublishedAt=row.firstPublishedAt??new Date()
            }
          }
        }else if(area==='support'){
          ensure(['claim','reply','finish'].includes(action)&&row.status!=='done')
          if(action==='claim'){ensure(!row.assignee);patch.assignee=req.authUser.id;patch.status='processing'}
          else{
            ensure(row.assignee===req.authUser.id,403)
            if(action==='reply')patch.replies=[...(row.replies??[]),requiredText(input.reply,'reply')]
            else patch.status='done'
            await notify('support:'+row.code+':'+(row.version+1),row.owner,
              action==='reply'?'supportReply':'supportDone',row.code,session,row.role)
          }
        }else{
          ensure(['publish','hide','edit'].includes(action),400)
          if(action==='edit')Object.assign(patch,{question:requiredText(input.question,'question'),answer:requiredText(input.answer,'answer')})
          else patch.status=action==='publish'?'published':'hidden'
        }
        after=patch.status??before
        await table.updateOne(filter,{$set:patch,$inc:{version:1}},{session})
      }
      await audit(req,area,ref,action,reason,before,after,session)
      return {id:ref}
    })
    if(roles[area])req.app.locals.realtime?.revoke(id)
    if(!result.repeat&&(area==='posts'||roles[area]))req.app.locals.realtime?.postsChanged()
    res.json(result)
  })
  return router
}
