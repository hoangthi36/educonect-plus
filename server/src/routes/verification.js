import { Router, raw } from 'express'
import { randomUUID } from 'node:crypto'
import { requireAuth, requireRole, requirePermission } from '../middleware/auth.js'
import { collection, ensure, requiredText, transaction, scheduleRankRefresh, notify } from '../services/domain.js'
import { validateDocument, requiredKinds, extras, publishPortrait } from '../services/verification.js'
import { profileOf } from '../utils/safeUser.js'

const types = ['verified','supplement','rejected']
function table(group) {
  ensure(group==='main'||extras.includes(group),400)
  return collection(group==='main'?'verification':'additionalVerification')
}
const key=(owner,group)=>group==='main'?owner:owner+':'+group

async function logReview(row,actorId,action,before,session){
  await collection('adminAudit').insertOne({_id:randomUUID(),area:'verifications',reference:row._id,actorId,
    action,before,after:row.status,reason:row.reason??'',version:row.version,createdAt:new Date()},{session})
}

export function verificationRouter(protect) {
  const router=Router()
  router.use(requireAuth)
  const tutor=requireRole('tutor')
  const reviewer=requirePermission('verification')
  router.get('/', tutor, async (req,res)=>{
    const owner=req.authUser.id
    const current=await table('main').findOne({_id:owner})
    const optional=await table('student').find({owner}).toArray()
    const draft=await collection('verificationDrafts').findOne({_id:owner})
    res.json({current,optional,draft:draft?.files??{}})
  })
  router.get('/queue',reviewer,async(req,res)=>{
    const group=req.query.group??'main'
    const status=req.query.status??'pending'
    ensure(['pending','processing',...types].includes(status),400)
    const page=Number(req.query.page??1)
    ensure(Number.isSafeInteger(page)&&page>0,400)
    const filter={status,...(group==='main'?{}:{group})}
    if(req.query.q)filter._id=requiredText(req.query.q,'q',80)
    const items=await table(group).find(filter).sort({submittedAt:1,_id:1}).skip((page-1)*20).limit(21).toArray()
    for(const r of items){
      if(r.status!=='processing'||r.assignee!==req.authUser.id){
        delete r.profile
        r.documents=(r.documents??[]).map(({kind,status})=>({kind,status}))
      }
    }
    res.json({items:items.slice(0,20),more:items.length>20})
  })
  router.post('/files/:kind',tutor,protect,raw({type:'application/octet-stream',limit:'3mb'}),async(req,res)=>{
    const kind=req.params.kind
    ensure([...requiredKinds,...extras].includes(kind),400)
    const mime=await validateDocument(kind,req.body)
    const owner=req.authUser.id
    const id=randomUUID()
    await transaction(async session=>{
      await collection('verificationFiles').insertOne({_id:id,owner,kind,mime,bytes:req.body,createdAt:new Date()},{session})
      await collection('verificationDrafts').updateOne({_id:owner},{$set:{['files.'+kind]:id}},{upsert:true,session})
    })
    res.status(201).json({id})
  })
  router.get('/files/:id',async(req,res)=>{
    const admin=req.activeRole==='admin' && req.authUser.adminPermissions.includes('verification')
    ensure(admin||req.activeRole==='tutor',403)
    const file=await collection('verificationFiles').findOne({_id:req.params.id})
    ensure(file,404)
    const group=extras.includes(file.kind)?file.kind:'main'
    const record=await table(group).findOne({_id:key(file.owner,group),'documents.id':file._id})
    if(admin) ensure(record?.status==='processing' && record.assignee===req.authUser.id,404)
    else ensure(file.owner===req.authUser.id && (record || await collection('verificationDrafts').findOne({
      _id:file.owner,['files.'+file.kind]:file._id})),404)
    res.set('Content-Disposition',file.mime.startsWith('image/')?'inline':'attachment').type(file.mime).send(Buffer.from(file.bytes.buffer))
  })

  router.post('/',tutor,protect,async(req,res)=>{
    const group=req.body?.group??'main'
    const records=table(group)
    const kinds=group==='main'?requiredKinds:[group]
    const files=req.body.files
    ensure(Array.isArray(files)&&files.length===kinds.length&&files.every(id=>typeof id==='string'),400,'Thiếu giấy tờ bắt buộc.')
    const owner=req.authUser.id
    const profile=profileOf(req.authUser,'tutor')
    const current=await transaction(async session=>{
      const draft=await collection('verificationDrafts').findOne({_id:owner},{session})
      ensure(kinds.every(k=>files.includes(draft?.files[k])),400,'Tệp không thuộc bản nháp hiện tại.')
      const prior=await records.findOne({_id:key(owner,group)},{session})
      ensure(!prior || types.includes(prior.status))
      ensure(req.body.version===(prior?.version??0))
      const documents=kinds.map(kind=>({kind,id:draft.files[kind]}))
      if(prior?.status==='verified') ensure(documents.some(d=>!prior.documents.some(old=>old.id===d.id)),409,'Chưa thay tệp.')
      const record={_id:key(owner,group),owner,group,name:req.authUser.name,profile:profile.toObject(),
        documents,status:'pending',submittedAt:new Date(),version:(prior?.version??0)+1}
      await records.replaceOne({_id:record._id},record,{upsert:true,session})
      if(group==='main')await scheduleRankRefresh(owner,'verification',session)
      return record
    })
    if(group==='main')req.app.locals.realtime?.postsChanged()
    res.status(201).json({current})
  })
  router.post('/:id/claim',reviewer,protect,async(req,res)=>{
    const group=req.body?.group??'main'
    ensure(Number.isSafeInteger(req.body?.version),400)
    const current=await transaction(async session=>{
      const record=await table(group).findOneAndUpdate({_id:req.params.id,status:'pending',version:req.body.version},
        {$set:{status:'processing',assignee:req.authUser.id,claimedAt:new Date()}},{session,returnDocument:'after'})
      ensure(record)
      await logReview(record,req.authUser.id,'claim','pending',session)
      return record
    })
    res.json({current})
  })
  router.post('/:id/decision',reviewer,protect,async(req,res)=>{
    const {version,status,documents,reason,group='main'}=req.body??{}
    ensure(types.includes(status)&&Array.isArray(documents),400)
    const records=table(group)
    const current=await transaction(async session=>{
      const record=await records.findOne({_id:req.params.id,status:'processing',assignee:req.authUser.id},{session})
      ensure(record&&record.version===version)
      ensure(record.documents.length===documents.length,400)
      const checked=record.documents.map(d=>{
        const item=documents.find(i=>i?.id===d.id)
        ensure(types.includes(item?.status)&&(status!=='verified'||item.status==='verified'),400,'Cần xét từng tài liệu.')
        return {...d,status:item.status,reason:item.status==='verified'?'':requiredText(item.reason,'reason')}
      })
      const owner=record.owner??record._id
      const decision={...record,owner,documents:checked,status,reviewer:req.authUser.id,decidedAt:new Date(),
        reason:status==='verified'?'':requiredText(reason,'reason')}
      if(group==='main'&&status==='verified'){
        ensure(requiredKinds.every(k=>checked.some(d=>d.kind===k))&&req.body.portraitChecked===true,400,'Kiểm tra đủ hồ sơ và ảnh không chứa liên hệ.')
        await publishPortrait(record,session)
        decision.avatar=true
      }
      await records.replaceOne({_id:record._id},decision,{session})
      const ref=record._id+':'+version
      await collection('verificationHistory').insertOne({...decision,_id:ref},{session})
      await logReview(decision,req.authUser.id,'decide','processing',session)
      await notify('verification:'+ref,owner,status,ref,session,'tutor')
      await scheduleRankRefresh(owner,'verification',session)
      return decision
    })
    if(group==='main')req.app.locals.realtime?.postsChanged()
    res.json({current})
  })
  return router
}
