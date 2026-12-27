import { verifiedTutor } from '../services/verification.js'
import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { collection, ensure, requiredText } from '../services/domain.js'

const normalize = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ','d').trim()
export const matches = (s, filter) => normalize(s).includes(normalize(filter))
export function pageOf(items, query) {
  const page = Number(query.page ?? 1)
  ensure(Number.isSafeInteger(page) && page > 0, 400)
  return { items: items.slice((page-1)*20, page*20), page, total: items.length }
}

export function directoryRouter(protect) {
  const router = Router()
  router.get('/tutors/:id/portrait',async(req,res)=>{
    const id=req.params.id
    ensure(/^[a-f0-9]{24}$/.test(id)&&await verifiedTutor(id),404)
    const decision=await collection('verification').findOne({_id:id,status:'verified',avatar:true})
    ensure(decision,404)
    const image=await collection('portraits').findOne({_id:id,version:decision.version})
    ensure(image,404)
    res.type('image/jpeg').send(Buffer.from(image.bytes.buffer))
  })
  const client = [requireAuth,requireRole('parent','tutor')]
  const mine = req => ({ owner: req.authUser.id, role:req.activeRole })
  router.get('/support', ...client, async (req,res) => {
    const items = await collection('tickets').find(mine(req), { projection: { code:1, body:1, status:1, replies:1, createdAt:1 } })
      .sort({createdAt:-1}).toArray()
    res.json({ items })
  })
  router.post('/support', ...client, protect, async (req,res) => {
    const body = requiredText(req.body?.body,'body')
    const requestId = requiredText(req.body?.requestId,'requestId',64)
    const key = req.authUser.id+':'+req.activeRole+':'+requestId
    const item = await collection('tickets').findOneAndUpdate({ _id:key }, { $setOnInsert: {
      ...mine(req), code:randomUUID(), body, status:'open', createdAt:new Date(), version:0,
    } },{ upsert:true,returnDocument:'after' })
    ensure(item.body === body)
    res.json({code:item.code})
  })
  return router
}
