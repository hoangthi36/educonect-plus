import { REPORT_REASONS } from '../services/reportCatalog.js'
import { listAdminCases, previewCaseImpact, resolveReasonCatalog } from '../services/adminCases.js'
import { listAdminRefunds } from '../services/adminRefunds.js'
import { listReportPolicies } from '../services/reportPolicies.js'
import { assertAuthorEligible } from '../services/adminPosts.js'
import { Router,raw } from 'express'
import { randomUUID } from 'node:crypto'
import { requireAuth,requireRole,requirePermission } from '../middleware/auth.js'
import { collection,ensure,transaction,notify,notifyCaseAdmins,requiredText } from '../services/domain.js'
import { getConnection } from '../services/connections.js'
import { refundApprovedCase } from '../services/tokens.js'
import { bindIncidents,impactOf,incidentSummary } from '../services/incidents.js'
import { validateDocument } from '../services/verification.js'
import { audit,monthRange,claimAdminCreation } from './operations.js'

const proposed = REPORT_REASONS.map(r => ({ code: r.code, label: r.groupLabel + ' · ' + r.label,
  evidence: r.evidenceRules, points: r.penaltyPoints, days: r.durationDays,
  subjectRole: r.code.startsWith('T') ? 'tutor' : 'parent', status: 'proposed' }))
const cases=()=>collection('moderationCases')
const policies=()=>collection('reportPolicies')
const counterpart=role=>role==='parent'?'tutor':'parent'
const own=req=>({[req.activeRole+'Id']:req.authUser.id})
const text=(body,key)=>requiredText(body?.[key],key)
async function policyList(){
  const configured=await policies().find({code:{$exists:true}}).sort({createdAt:-1}).toArray()
  return [...configured,...proposed.filter(p=>!configured.some(d=>d.code===p.code))]
}

async function changePolicy(req,res){
  const {action,version}=req.body
  const reason=text(req.body,'reason')
  const id=req.params.id
  const result=await transaction(async session=>{
    const creation=id==='new'?await claimAdminCreation(req,'report-policies',session):null
    if(creation?.repeat)return creation
    const row=await policies().findOne({_id:id,code:{$exists:true}},{session})
    ensure(id==='new'||(row&&row.version===version))
    let patch
    if(action==='draft'){
      ensure(!row||row.status==='draft')
      const {subjectRole,code,points}=req.body
      ensure(['parent','tutor'].includes(subjectRole)&&typeof code==='string'&&
        (subjectRole==='parent'?/^P\d{2}$/:/^T\d{2}$/).test(code)&&[5,10,20].includes(points),400)
      patch={subjectRole,code,points,days:({5:30,10:60,20:90})[points],status:'draft',label:text(req.body,'label'),evidence:text(req.body,'evidence')}
    }else if(action==='publish'){
      ensure(row?.status==='draft')
      const effectiveAt=new Date(req.body.effectiveAt)
      ensure(+effectiveAt>=Date.now(),400,'Chọn thời điểm hiệu lực trong tương lai.')
      await collection('policyLocks').updateOne({_id:row.code},{$inc:{revision:1}},{session,upsert:true})
      ensure(!await policies().findOne({code:row.code,status:'published'},{session}))
      patch={effectiveAt,status:'published'}
    }else{
      ensure(action==='stop'&&row?.status==='published')
      patch={stoppedAt:new Date(),status:'stopped'}
    }
    const ref=row?._id??creation.id
    await policies().updateOne({_id:ref},{$set:patch,$inc:{version:1},$setOnInsert:{createdAt:new Date()}},{session,upsert:true})
    await audit(req,'report-policies',ref,action,reason,row?.status,patch.status,session)
    return {id:ref}
  })
  res.json({ok:true,...result})
}

async function context(req,session){
  const id=req.params.id
  const role=counterpart(req.activeRole)
  if(!id.startsWith('post:')&&!id.startsWith('profile:'))return getConnection(req,session)
  const post=id.startsWith('post:')?await collection('posts').findOne({_id:id.slice(5),status:'published',deletedAt:null,authorRole:role},{session}):null
  const subject=post?.authorId??(id.startsWith('profile:')&&role==='tutor'?id.slice(8):null)
  ensure(subject&&subject!==req.authUser.id,404,'Không tìm thấy bài hoặc hồ sơ phù hợp.')
  await assertAuthorEligible(subject,role==='tutor'?'tutor_promo':'parent_need',session)
  return {_id:id,[role+'Id']:subject,...own(req)}
}

async function selectMessage(req,res){
  const c=await getConnection(req)
  ensure(['chat','confirmed','closed'].includes(c.status),403)
  const messageId=text(req.body,'messageId')
  const message=await collection('messages').findOne({_id:messageId,connectionId:c._id,text:{$type:'string'}})
  ensure(message,404,'Không tìm thấy tin nhắn văn bản trong cuộc trao đổi này.')
  const id=randomUUID()
  await collection('evidence').insertOne({_id:id,connectionId:c._id,owner:req.authUser.id,role:req.activeRole,messageId})
  res.status(201).json({id})
}

async function classify(c,input,session){
  const rows=c.items??[{reasonCode:c.reasonCode,description:c.description,occurredAt:c.occurredAt,points:c.points,days:c.days,policyId:c.policyId,evidenceId:c.evidenceId}]
  if(!input.codes)return rows
  ensure(Array.isArray(input.codes)&&input.codes.length===rows.length,400)
  const items=[]
  for(const [i,d] of rows.entries()){
    const code=input.codes[i]
    if(!code||code===d.reasonCode){items.push(d);continue}
    ensure((d.originalCode??d.reasonCode)==='OTHER'&&typeof code==='string',400)
    const policy=await policies().findOne({code,subjectRole:c.subjectRole,status:{$in:['published','stopped']},
      effectiveAt:{$lte:d.occurredAt},$or:[{stoppedAt:{$exists:false}},{stoppedAt:{$gt:d.occurredAt}}]},{session})
    ensure(policy||code==='OTHER'||proposed.some(p=>p.subjectRole===c.subjectRole&&p.code===code),400,'Mã không phù hợp với đối tượng hoặc thời điểm.')
    items.push({...d,originalCode:'OTHER',reasonCode:code,policyId:policy?._id??null,points:policy?.points??0,days:policy?.days??0})
  }
  return items
}

async function itemFor(input,req,c,session){
  const subjectRole=counterpart(req.activeRole)
  const occurredAt=new Date(input.occurredAt)
  ensure(+occurredAt<=Date.now(),400,'Thời điểm không hợp lệ.')
  const reasonCode=text(input,'reasonCode')
  const description=text(input,'description')
  const evidenceId=text(input,'evidenceId')
  const doc=await collection('evidence').findOne({_id:evidenceId,owner:req.authUser.id,role:req.activeRole,connectionId:c._id},{session,projection:{_id:1}})
  ensure(doc,403)
  const policy=await policies().findOne({code:reasonCode,subjectRole,status:{$in:['published','stopped']},effectiveAt:{$lte:occurredAt},
    $or:[{stoppedAt:{$exists:false}},{stoppedAt:{$gt:occurredAt}}]},{session})
  ensure(policy||reasonCode==='OTHER'||proposed.some(p=>p.subjectRole===subjectRole&&p.code===reasonCode),400)
  return {occurredAt,reasonCode,description,evidenceId,policyId:policy?._id??null,points:policy?.points??0,days:policy?.days??0}
}

async function report(req,res){
  const input=req.body
  const subjectRole=counterpart(req.activeRole)
  const reporterId=req.authUser.id
  const rows=input.items??[input]
  ensure(Array.isArray(rows)&&rows.length>=1&&rows.length<=8&&rows.every(x=>x&&typeof x==='object'),400)
  const result=await transaction(async session=>{
    const c=await context(req,session)
    const items=[]
    for(const row of rows)items.push(await itemFor(row,req,c,session))
    const first=items[0]
    const prior=await cases().findOne({_id:first.evidenceId},{session})
    if(prior){
      ensure(Boolean(input.refund)===Boolean(prior.refundStatus))
      ensure(prior.items?.length===items.length&&items.every((item,i)=>item.evidenceId===prior.items[i].evidenceId&&
        item.description===prior.items[i].description&&item.reasonCode===(prior.items[i].originalCode??prior.items[i].reasonCode)&&+item.occurredAt===+prior.items[i].occurredAt))
      return prior
    }
    if(input.refund!==undefined)ensure(typeof input.refund==='boolean',400)
    if(input.refund)ensure(c.status==='confirmed',400,'Chỉ xét bồi hoàn sau xác nhận học.')
    const row={...first,items,_id:first.evidenceId,contextId:c._id,connectionId:c.status?c._id:null,
      teachingId:c.status==='confirmed'?c._id:null,parentId:c.parentId,tutorId:c.tutorId,
      reporterId,subjectRole,subjectAccountId:c[subjectRole+'Id'],createdAt:new Date(),version:1,status:'open',
      refundStatus:input.refund?'requested':null,[req.activeRole+'Confirmed']:Boolean(input.refund)}
    await cases().insertOne(row,{session})
    await notify('case:'+row._id,row.subjectAccountId,'caseOpened',row._id,session,subjectRole)
    await notifyCaseAdmins(row._id,session)
    return row
  })
  res.json({id:result._id})
}

async function resolveItems(c,input,action,session){
  const rows=await classify(c,input,session)
  const verdicts=action==='individual'?input.verdicts:rows.map(()=>action)
  ensure(Array.isArray(verdicts)&&rows.length===verdicts.length&&verdicts.every(v=>['uphold','reject','insufficient','duplicate'].includes(v)),400)
  const decidedAt=c.decidedAt??new Date()
  const items=await bindIncidents(c,rows,input,verdicts,decidedAt,session)
  const confirmed=items.filter((_,i)=>verdicts[i]==='uphold')
  const strongest=confirmed.sort((a,b)=>b.points-a.points)[0]
  const points=strongest?.points??0
  return {items,reasonCode:items[0].reasonCode,incidentId:items[0].incidentId,verdicts,decidedAt,upheld:confirmed.length>0,points,days:strongest?.days??0,policyId:strongest?.policyId??null,
    expiresAt:points?new Date(+decidedAt+strongest.days*86400000):null}
}

async function decide(req,res){
  const preview=req.params.preview===true
  const id=req.params.id
  const input=req.body
  const action=text(input,'action')
  const reason=preview?'':text(input,'reason')
  const actor=req.authUser.id
  const refund=req.params.area==='refunds'
  ensure(Number.isSafeInteger(input.version),400)
  if(preview)ensure(['individual','uphold','reject','insufficient','duplicate','reverse'].includes(action),400)
  const row=await transaction(async session=>{
    const c=await cases().findOne({_id:id,primaryGroup:{$exists:false}},{session})
    ensure(c,404)
    if(action==='execute'&&refund&&c.refundStatus==='done'){
      ensure(await collection('tokenLedger').findOne({_id:c.ledgerId,caseId:id,type:'refund',reference:c.connectionId},{session}))
      return c
    }
    ensure(c.version===input.version)
    const patch={updatedAt:new Date()}
    if(refund){
      ensure(c.refundStatus && c.teachingId)
      if(action==='execute'){
        ensure(c.refundStatus==='executing')
        const entry=await refundApprovedCase(c._id,session)
        ensure(entry?.caseId===c._id&&entry.reference===c.connectionId&&entry.tutorId===c.tutorId&&entry.parentId===c.parentId)
        Object.assign(patch,{refundStatus:'done',ledgerId:entry._id})
      }else{
        ensure(c.refundStatus==='requested'&&['approve','deny'].includes(action))
        const approved=action==='approve'
        if(approved){
          ensure(c.tutorConfirmed&&c.parentConfirmed&&input.evidenceVerified===true,409,'Thiếu xác nhận hoặc bằng chứng.')
          ensure(await collection('tokenLedger').findOne({type:'consume',reference:c.connectionId,tutorId:c.tutorId,parentId:c.parentId},{session}),409,'Chưa tìm thấy bút toán sử dụng gốc.')
          for(const item of c.items??[c]){
            const file=await collection('evidence').findOne({_id:item.evidenceId,connectionId:c.connectionId,owner:c.reporterId},{session,projection:{messageId:1}})
            ensure(file,409,'Thiếu bằng chứng trong vụ việc.')
            if(file.messageId)ensure(await collection('messages').findOne({_id:file.messageId,connectionId:c.connectionId},{session}))
          }
          await collection('refundLocks').insertOne({_id:c.teachingId,caseId:id},{session})
        }
        Object.assign(patch,{evidenceVerified:approved,refundApproved:approved,refundStatus:approved?'executing':'denied',refundReason:reason})
      }
    }else if(action==='claim'){
      ensure(['open','appealed'].includes(c.status))
      Object.assign(patch,{status:'processing',assignee:actor})
    }else{
      ensure(c.assignee===actor,403)
      if(action==='reverse'){
        ensure(['done','processing'].includes(c.status)&&c.decidedAt)
        Object.assign(patch,{status:'reversed',upheld:false,points:0,expiresAt:null,decision:reason})
      }else{
        ensure(c.status==='processing')
        if(action==='supplement')Object.assign(patch,{status:'supplement',request:reason})
        else{
          ensure(['uphold','reject','insufficient','duplicate','individual'].includes(action),400)
          const decision=await resolveItems(c,input,action,session)
          for(const item of decision.items){
            const at=item.occurredAt??c.occurredAt??c.createdAt??new Date()
            const policy=item.policyId&&await policies().findOne({_id:item.policyId,code:item.reasonCode,subjectRole:c.subjectRole,
              status:{$in:['published','stopped']},effectiveAt:{$lte:at},$or:[{stoppedAt:null},{stoppedAt:{$gt:at}}]},{session})
            ensure(policy,409,'Chưa có chính sách đã công bố phù hợp với thời điểm xảy ra. Chưa thể ban hành quyết định.')
          }
          Object.assign(patch,decision,{status:'done',verdict:action,decision:reason})
        }
      }
      if('upheld' in patch){
        const impact=await impactOf(c,patch,session,!preview)
        if(preview)return {impact}
        patch.impact=impact
      }
    }
    const updated=await cases().findOneAndUpdate({_id:id,version:c.version},{$set:patch,$inc:{version:1}},{session,returnDocument:'after'})
    ensure(updated)
    const ref=id+':'+updated.version
    await collection('caseDecisions').insertOne({_id:ref,caseId:id,action,actor,reason,verdicts:patch.verdicts,impact:patch.impact,codes:patch.items?.map(i=>i.reasonCode),incidentIds:patch.items?.map(i=>i.incidentId),createdAt:new Date(),internalNote:input.note?text(input,'note'):''},{session})
    await audit(req,req.params.area,id,action,reason,refund?c.refundStatus:c.status,refund?updated.refundStatus:updated.status,session)
    for(const role of ['parent','tutor'])await notify('case:'+ref+role,c[role+'Id'],'caseUpdated',id,session,role)
    return updated
  })
  if(preview)return res.json(row.impact)
  if(!refund&&row.subjectRole==='tutor'&&row.impact?.before.locked!==row.impact?.after.locked){
    req.app.locals.realtime?.revoke(row.tutorId)
    req.app.locals.realtime?.postsChanged()
  }
  res.json({status:row.status,refundStatus:row.refundStatus})
}

export async function uploadContextEvidence(req,res){
  await context(req)
  const mime=await validateDocument('evidence',req.body)
  const id=randomUUID()
  await collection('evidence').insertOne({_id:id,connectionId:req.params.id,owner:req.authUser.id,role:req.activeRole,mime,bytes:req.body})
  res.status(201).json({id})
}

export function moderationRouter(protect){
  const router=Router()
  const client=[requireAuth,requireRole('parent','tutor')]
  router.get('/report-reasons',...client,async(req,res)=>{
    const role=counterpart(req.activeRole)
    const list=(await policyList()).filter(p=>p.subjectRole===role&&(p.status==='proposed'||(p.status==='published'&&p.effectiveAt<=new Date())))
    res.json({items:[...list.map(({code,label,evidence})=>({code,label,evidence})),{code:'OTHER',label:'Khác',evidence:'Mô tả kèm chứng cứ'}]})
  })
  router.post('/reports/:id/message',...client,protect,selectMessage)
  router.post('/reports/:id',...client,protect,report)
  router.get('/reports',...client,async(req,res)=>{
    res.json({items:await cases().find({...own(req),primaryGroup:{$exists:false}},{projection:{evidenceId:0,assignee:0,policyId:0,original:0,impact:0,incidentId:0,'items.incidentId':0,'items.incidentAt':0,'items.policyId':0,'items.evidenceId':0}}).sort({createdAt:-1}).toArray()})
  })
  router.post('/reports/:id/supplement',...client,protect,raw({type:'application/octet-stream',limit:'3mb'}),async(req,res)=>{
    const c=await cases().findOne({_id:req.params.id,primaryGroup:{$exists:false},...own(req),status:{$in:['open','processing','supplement','done']}})
    ensure(c,404)
    const mime=await validateDocument('evidence',req.body)
    const id=randomUUID()
    await collection('evidence').insertOne({_id:id,caseId:c._id,connectionId:c.contextId??c.connectionId,
      owner:req.authUser.id,role:req.activeRole,mime,bytes:req.body,createdAt:new Date()})
    res.status(201).json({id})
  })
  router.post('/reports/:id/respond',...client,protect,async(req,res)=>{
    const {action,version,evidenceId}=req.body
    ensure(Number.isSafeInteger(version),400)
    const filter={_id:req.params.id,primaryGroup:{$exists:false},...own(req),version}
    const role=req.activeRole
    const patch={updatedAt:new Date()}
    ensure(['confirm','appeal','respond','supplement'].includes(action),400)
    if(action==='confirm'){
      filter.refundStatus='requested'
      filter[role+'Confirmed']={$ne:true}
      patch[role+'Confirmed']=true
    }else if(action==='appeal'){
      filter.status='done'
      patch.status='appealed'
      patch.appeal=text(req.body,'description')
    }else{
      filter.status={$in:['open','processing','supplement']}
      patch[role+'Response']=text(req.body,'description')
    }
    if(action==='supplement'){filter.status='supplement';patch.status='processing'}
    await transaction(async session=>{
      const id=req.params.id
      const c=await cases().findOne(filter,{session})
      ensure(c)
      if(evidenceId){
        ensure(action!=='confirm'&&typeof evidenceId==='string',400)
        ensure(await collection('evidence').findOne({_id:evidenceId,caseId:id,owner:req.authUser.id,role},{session,projection:{_id:1}}),403)
      }
      ensure((await cases().updateOne(filter,{$set:patch,$inc:{version:1}},{session})).modifiedCount)
      const ref=id+':'+(c.version+1)
      await collection('caseResponses').insertOne({_id:ref,caseId:id,action,role,
        evidenceId:evidenceId||null,description:patch.appeal??patch[role+'Response']??'',createdAt:patch.updatedAt},{session})
      const other=counterpart(role)
      await notify('response:'+ref,c[other+'Id'],'caseUpdated',id,session,other)
    })
    res.json({ok:true})
  })
  return router
}

// Mounted inside createAdminRouter, after session and administrator checks.
export function moderationAdminRouter(protect){
  const router=Router()
  router.get('/report-policies',requirePermission('policies'),async(req,res)=>{
    const q=req.query
    if(q.view!=='operations')return res.json(await listReportPolicies(q))
    const items=(await policyList()).filter(p=>(!q.q||p.code===q.q||p.label.includes(String(q.q)))&&
      (!q.subjectRole||q.subjectRole===p.subjectRole)&&(!q.status||q.status===p.status))
    const page=Number(q.page??1)
    ensure(Number.isSafeInteger(page)&&page>0,400)
    if(q.order==='asc')items.reverse()
    res.json({items:items.slice((page-1)*20,page*20),total:items.length,page})
  })
  router.post('/report-policies/:id/manage',requirePermission('policies'),protect,changePolicy)
  router.post('/cases/:id/preview',requirePermission('cases'),protect,async(req,res)=>{
    if(await cases().findOne({_id:req.params.id,primaryGroup:{$exists:true}},{projection:{_id:1}})){
      return res.json(await previewCaseImpact(req.params.id,req.body,req.authUser))
    }
    req.params.area='cases'
    req.params.preview=true
    return decide(req,res)
  })
  router.get('/cases/:id',requirePermission('cases'),async(req,res,next)=>{
    const doc=await cases().findOne({_id:req.params.id,primaryGroup:{$exists:false}})
    if(!doc)return next()
    const decisions=await collection('caseDecisions').find({caseId:doc._id}).sort({createdAt:-1}).toArray()
    const responses=await collection('caseResponses').find({caseId:doc._id}).sort({createdAt:1}).toArray()
    return res.json({legacy:true,case:doc,decisions,responses,reasonCatalog:await resolveReasonCatalog(doc.subjectRole)})
  })
  for(const area of ['cases','refunds']){
    const scope=[requirePermission(area)]
    router.get('/'+area,...scope,async(req,res)=>{
      const q=req.query
      if(q.view!=='operations'){
        if(area==='refunds')return res.json(await listAdminRefunds(q))
        if(q.view==='console'||(!q.q&&!q.subjectAccountId))return res.json(await listAdminCases(q))
        const match=q.q?{_id:text(q,'q')}:{subjectAccountId:text(q,'subjectAccountId')}
        if(!await cases().findOne({...match,primaryGroup:{$exists:false}},{projection:{_id:1}}))return res.json(await listAdminCases(q))
      }
      const filter=area==='refunds'?{refundStatus:{$in:['requested','executing','done','denied']}}:{}
      filter.primaryGroup={$exists:false}
      for(const k of ['subjectRole','status','assignee','reasonCode','connectionId','subjectAccountId'])if(q[k])filter[k]=text(q,k)
      if(area==='refunds'&&q.refundStatus)filter.refundStatus=text(q,'refundStatus')
      if(q.anyReason)filter['items.reasonCode']=text(q,'anyReason')
      if(q.queue)filter.status={$nin:['done','reversed']}
      if(q.q)filter._id=text(q,'q')
      if(q.upheld)filter.upheld=true
      const period=q.from||q.to?monthRange(q).limit:null
      if(period){
        if(q.upheld)filter.$or=[{'items.incidentAt':period},{'items.incidentAt':{$exists:false},decidedAt:period}]
        else filter.createdAt=period
      }
      const page=Number(q.page??1)
      ensure(Number.isSafeInteger(page)&&page>0,400)
      const items=await cases().find(filter).sort({createdAt:q.order==='asc'?1:-1}).skip((page-1)*20).limit(20).toArray()
      for(const row of items)row.history=await collection('caseDecisions').find({caseId:row._id},{projection:area==='refunds'?{internalNote:0,impact:0,incidentIds:0}:{}}).toArray()
      if(area==='refunds')for(const item of items){
        delete item.impact
        item.consumed=await collection('tokenLedger').findOne({type:'consume',reference:item.connectionId,tutorId:item.tutorId,parentId:item.parentId},{projection:{_id:1,createdAt:1}})
      }
      for(const row of items){
        const responses=await collection('caseResponses').find({caseId:row._id},{projection:{evidenceId:1,createdAt:1,action:1,role:1,description:1}}).sort({createdAt:1}).toArray()
        row.responses=responses.map(({evidenceId,...rest})=>({...rest,hasFile:Boolean(evidenceId)}))
      }
      const summary=area==='cases'?await incidentSummary(filter,period):undefined
      res.json({items,page,summary,total:await cases().countDocuments(filter)})
    })
    router.get('/'+area+'/:id/evidence',...scope,async(req,res)=>{
      const c=await cases().findOne({_id:req.params.id,primaryGroup:{$exists:false}})
      ensure(c&&(area==='refunds'?c.refundStatus:c.assignee===req.authUser.id),403)
      const index=Number(req.query.item??0)
      ensure(Number.isSafeInteger(index)&&index>=0&&index<(c.items?.length??1),400)
      let evidenceId=c.items?.[index].evidenceId??c.evidenceId
      if(req.query.response){
        const response=await collection('caseResponses').findOne({_id:text(req.query,'response'),caseId:c._id})
        ensure(response?.evidenceId,404)
        evidenceId=response.evidenceId
      }
      const file=await collection('evidence').findOne({_id:evidenceId,connectionId:c.contextId??c.connectionId})
      ensure(file,404)
      res.set({'Cache-Control':'private, no-store','Content-Disposition':'attachment'})
      if(file.messageId){
        const m=await collection('messages').findOne({_id:file.messageId,connectionId:c.connectionId})
        ensure(m?.text,404)
        return res.type('text/plain').send([m._id,m.sentAt.toISOString(),m.senderId===c.parentId?'Phụ huynh':'Gia sư',m.text].join('\n'))
      }
      res.type(file.mime).send(Buffer.from(file.bytes.buffer))
    })
    router.post('/'+area+'/:id/manage',...scope,protect,(req,res,next)=>{
      req.params.area=area
      return decide(req,res).catch(next)
    })
  }
  return router
}
