import { claimReview, decideReview } from '../services/verificationReview.js'
import { Router, raw } from 'express'
import { randomUUID } from 'node:crypto'
import { requireAuth, requireRole, requirePermission } from '../middleware/auth.js'
import { collection, ensure, requiredText, transaction, scheduleRankRefresh } from '../services/domain.js'
import { validateDocument, requiredKinds, extras, lockRequiredVerification } from '../services/verification.js'
import { profileOf } from '../utils/safeUser.js'

const types = ['verified','supplement','rejected']
function table(group) {
  ensure(group==='main'||extras.includes(group),400)
  return collection(group==='main'?'verification':'additionalVerification')
}
const key=(owner,group)=>group==='main'?owner:owner+':'+group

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
    const saved=await collection('verificationFiles').find({owner,_id:{$in:Object.values(draft?.files??{})}},
      {projection:{kind:1,name:1,mime:1}}).toArray()
    const draftDetails=Object.fromEntries(saved.map(file=>[file.kind,{name:file.name??null,mime:file.mime}]))
    res.json({current,optional,draft:draft?.files??{},draftDetails})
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
    const owner=req.authUser.id
    const name=req.query.filename===undefined?null:requiredText(req.query.filename,'filename',255)
    const id=randomUUID()
    await transaction(async session=>{
      if(requiredKinds.includes(kind))await lockRequiredVerification(owner,session)
      const mime=await validateDocument(kind,req.body)
      await collection('verificationFiles').insertOne({_id:id,owner,kind,mime,name,bytes:req.body,createdAt:new Date()},{session})
      await collection('verificationDrafts').updateOne({_id:owner},{$set:{['files.'+kind]:id}},{upsert:true,session})
    })
    res.status(201).json({id})
  })
  router.delete('/files/:kind',tutor,protect,async(req,res)=>{
    const kind=req.params.kind
    ensure([...requiredKinds,...extras].includes(kind),400)
    await transaction(async session=>{
      if(requiredKinds.includes(kind))await lockRequiredVerification(req.authUser.id,session)
      // Unlink only the draft. Submitted records and review history retain their files.
      await collection('verificationDrafts').updateOne({_id:req.authUser.id},{$unset:{['files.'+kind]:''}},{session})
    })
    res.json({ok:true})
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
    res.set('Content-Disposition','inline').type(file.mime).send(Buffer.from(file.bytes.buffer))
  })

  router.post('/',tutor,protect,async(req,res)=>{
    const group=req.body?.group??'main'
    const records=table(group)
    const kinds=group==='main'?requiredKinds:[group]
    const files=req.body.files
    const owner=req.authUser.id
    const profile=profileOf(req.authUser,'tutor')
    const current=await transaction(async session=>{
      if(group==='main')await lockRequiredVerification(owner,session)
      ensure(Array.isArray(files)&&files.length===kinds.length&&files.every(id=>typeof id==='string'),400,'Thiếu giấy tờ bắt buộc.')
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
    const current=await claimReview(req.params.id,group,req.body.version,req.authUser.id)
    res.json({current})
  })
  router.post('/:id/decision',reviewer,protect,async(req,res)=>{
    const group=req.body?.group??'main'
    const current=await decideReview(req.params.id,group,req.body,req.authUser.id)
    if(group==='main')req.app.locals.realtime?.postsChanged()
    res.json({current})
  })
  return router
}
