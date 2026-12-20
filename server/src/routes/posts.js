import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import User from '../models/User.js'
import { profileOf } from '../utils/safeUser.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { hasContact } from '../services/connections.js'
import { verifiedTutor } from '../services/verification.js'
import { collection, ensure, requiredText, transaction } from '../services/domain.js'
import { matches, pageOf } from './directory.js'

export const fields=['title','description','subject','level','area','schedule']
export function postFields(input){
  const data={}
  for(const k of fields){
    data[k]=requiredText(input?.[k],k,k==='description'?2000:160)
    ensure(!hasContact(data[k]),400,'Hãy bỏ liên hệ khỏi nội dung bài đăng.')
  }
  ensure(Number.isSafeInteger(input.budget)&&input.budget>0&&!hasContact(String(input.budget)),400,'Mức phí không hợp lệ.')
  ensure(!input.image&&!input.files,400,'Ảnh chưa được kiểm tra OCR.')
  return {...data,budget:input.budget}
}
export async function authorOf(owner,role,session){
  if(!['parent','tutor'].includes(role)||!(/^[a-f0-9]{24}$/).test(owner)) return null
  const user=role==='tutor'?await verifiedTutor(owner,session):await User.findById(owner).session(session??null)
  if(user?.accountStatus!=='active') return null
  const p=profileOf(user,role)
  if(!p)return null
  const name=p.displayName||user.name
  return hasContact(name)?null:name
}
export async function createPost(input,owner,role,session,actorId,id=randomUUID()){
  ensure(await authorOf(owner,role,session),403,'Kiểm tra quyền đăng bài, xác minh, khu vực và bảng giá.')
  const fields=postFields(input)
  const now=new Date()
  const review=role==='parent' && await collection('parentStats').findOne({_id:owner,requiresReview:true},{session})
  const doc={_id:id,owner,role,...fields,version:1,createdAt:now,updatedAt:now,
    status:review?'pending':'open',firstPublishedAt:review?null:now,actorId}
  await collection('posts').insertOne(doc,{session})
  return doc
}
export async function listPosts(req,res){
  const q=req.query
  const mine=req.activeRole
  const filter=mine?{owner:req.authUser.id,role:mine,status:{$ne:'deleted'}}:{status:'open'}
  if(!mine && ['parent','tutor'].includes(q.role)) filter.role=q.role
  const posts=await collection('posts').find(filter).sort({firstPublishedAt:-1,_id:1}).toArray()
  const items=[]
  const authors=new Map()
  for(const p of posts){
    if(!['subject','level','area'].every(k=>matches(p[k],q[k]))||Number(q.minPrice)>p.budget||Number(q.maxPrice)<p.budget) continue
    const key=p.role+p.owner
    if(!authors.has(key)) authors.set(key,await authorOf(p.owner,p.role))
    const author=authors.get(key)
    if(!author && !mine)continue
    const data=Object.fromEntries(fields.map(k=>[k,p[k]]))
    items.push({...data,id:p._id,owner:p.owner,role:p.role,status:p.status,version:p.version,author,budget:p.budget,
      type:p.role==='parent'?'Nhu cầu phụ huynh':'Giới thiệu gia sư',firstPublishedAt:p.firstPublishedAt})
  }
  const parents=items.filter(p=>p.role==='parent')
  const tutors=items.filter(p=>p.role==='tutor')
  const stats=new Map((await collection('tutorStats').find({_id:{$in:tutors.map(t=>t.owner)}}).toArray()).map(s=>[s._id,s]))
  for(const t of tutors){
    const s=stats.get(t.owner)
    t.ratingCount=s?.N??0
    t.ratingAvg=s?.ratingAvg??null
  }
  const now=Date.now()
  const score=t=>.6*(stats.get(t.owner)?.priorityScore??0)+40*Math.max(0,1-(now-t.firstPublishedAt)/604800000)
  tutors.sort((a,b)=>score(b)-score(a))
  const seen=new Set()
  const top=tutors.filter(t=>seen.size<10&&!seen.has(t.owner)&&seen.add(t.owner))
  const sorted=top.concat(tutors.filter(t=>!top.includes(t)))
  const mixed=[]
  for(let i=0;i<Math.max(parents.length,sorted.length);i++){
    if(parents[i])mixed.push(parents[i])
    if(sorted[i])mixed.push(sorted[i])
  }
  res.json(pageOf(mine?items:mixed,q))
}
export function postsRouter(protect){
  const router=Router()
  router.get('/',listPosts)
  router.use(requireAuth,requireRole('parent','tutor'))
  router.get('/mine',listPosts)
  router.post('/',protect,async(req,res)=>{
    const id=req.authUser.id
    const post=await transaction(s=>createPost(req.body,id,req.activeRole,s,id))
    req.app.locals.realtime?.postsChanged()
    res.status(201).json(post)
  })
  router.patch('/:id',protect,async(req,res)=>{
    const {version,action}=req.body??{}
    ensure(Number.isSafeInteger(version),400)
    const result=await transaction(async session=>{
      const owner=req.authUser.id,role=req.activeRole
      const filter={_id:req.params.id,owner,role,status:{$in:['open','pending']},version}
      if(action!=='close') ensure(await authorOf(owner,role,session),403)
      const patch=action==='close'?{status:'closed'}:postFields(req.body)
      const row=await collection('posts').findOneAndUpdate(filter,{$set:{...patch,updatedAt:new Date()},$inc:{version:1}},
        {session,returnDocument:'after'})
      ensure(row)
      return row
    })
    req.app.locals.realtime?.postsChanged()
    res.json(result)
  })
  return router
}
