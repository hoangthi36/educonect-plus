import { verifiedTutor } from '../services/verification.js'
import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { collection, ensure, requiredText } from '../services/domain.js'
import { hasContact } from '../services/connections.js'
import { profileOf } from '../utils/safeUser.js'
import User from '../models/User.js'

const normalize = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ','d').trim()
export const matches = (s, filter) => normalize(s).includes(normalize(filter))
export function pageOf(items, query) {
  const page = Number(query.page ?? 1)
  ensure(Number.isSafeInteger(page) && page > 0, 400)
  return { items: items.slice((page-1)*20, page*20), page, total: items.length }
}

function publicTutor(user, stats, q) {
  const p = profileOf(user, 'tutor')
  if (!p?.location || user.tutorIncidents.length >= 4) return
  const name = p.displayName || user.name
  if (!matches(name, q.name) || !matches(p.location, q.location)) return
  const offers = (p.offers ?? []).map(x => x.toObject()).filter(x =>
    x.fee > 0 && x.minutes > 0 && !Object.values(x).some(v => hasContact(String(v))))
  const selected = offers.filter(x => matches(x.subject + ' ' + x.level, q.subject) &&
    matches(x.level, q.level) && (!q.maxPrice || x.fee <= Number(q.maxPrice)) &&
    (!q.minPrice || x.fee >= Number(q.minPrice))).sort((a,b) => a.fee-b.fee)
  if (!selected.length || hasContact(name) || hasContact(p.location)) return
  const safe = v => v && !hasContact(v) ? v : ''
  const count = stats?.N ?? 0
  return { id: user.id, name, location: p.location, headline: safe(p.headline),
    education: safe(p.degree), introduction: safe(p.experience), approach: safe(p.method),
    experience: safe(p.experience), offers, subjects: selected.map(x=>x.subject+' · '+x.level),
    rate: selected[0].fee, durationMinutes: selected[0].minutes,
    availability: selected.map(x=>x.availability).filter(Boolean),
    ratingCount: count, ratingAvg: count ? stats.ratingAvg : null,
    positiveRate: count ? stats.positiveRate : null, criteriaSummary: stats?.criteriaSummary }
}

async function directory(req, res) {
  const q = req.query
  const id = req.params.id
  if (id) ensure(/^[a-f0-9]{24}$/.test(id), 404)
  for (const k of ['minPrice','maxPrice']) if (q[k]) ensure(/^\d{1,12}$/.test(q[k]),400,'Mức phí không hợp lệ.')
  const verified = await collection('verification').find({ status: 'verified', ...(id ? { _id: id } : {}) },
    { projection: { _id: 1, avatar: 1 } }).toArray()
  const ids = verified.map(x => x._id)
  const stats = new Map((await collection('tutorStats').find({ _id: { $in: ids } }).toArray()).map(s => [s._id, s]))
  const users = await User.find({ _id: { $in: ids }, accountStatus: 'active' }).sort({ _id: 1 })
  let rows = users.map(u => publicTutor(u, stats.get(u.id), q)).filter(Boolean)
  for (const t of rows) if (verified.some(v => v._id === t.id && v.avatar)) t.avatar = '/api/tutors/'+t.id+'/portrait'
  if (id) {
    ensure(rows.length,404,'Hồ sơ không còn công khai.')
    return res.json(rows[0])
  }
  const priority = t => stats.get(t.id)?.priorityScore ?? 0
  rows.sort((a,b) => (q.sort === 'fee' && a.rate-b.rate) || priority(b)-priority(a) || a.id.localeCompare(b.id))
  if (req.path === '/tutors/featured') {
    const main = rows.filter(t=>priority(t)>=70).sort((a,b)=>priority(b)-priority(a)||b.ratingCount-a.ratingCount)
    const picked = main.slice(0,9)
    const fresh = rows.filter(t=>priority(t)>=60 && t.ratingCount<3 && stats.get(t.id)?.penaltyPoints===0 && !picked.includes(t))
      .sort((a,b)=>a.id.localeCompare(b.id))
    const day = Math.floor((Date.now()-Date.parse('2026-01-01T00:00:00+07:00'))/86400000)
    rows = picked.concat(fresh.length ? [fresh[day%fresh.length]] : main.slice(9,10))
  }
  res.json(pageOf(rows,q))
}

export function directoryRouter(protect) {
  const router = Router()
  router.get(['/tutors','/tutors/featured','/tutors/:id'], directory)
  router.get('/tutors/:id/portrait',async(req,res)=>{
    const id=req.params.id
    ensure(/^[a-f0-9]{24}$/.test(id)&&await verifiedTutor(id),404)
    const decision=await collection('verification').findOne({_id:id,status:'verified',avatar:true})
    ensure(decision,404)
    const image=await collection('portraits').findOne({_id:id,version:decision.version})
    ensure(image,404)
    res.type('image/jpeg').send(Buffer.from(image.bytes.buffer))
  })
  router.get('/faq', async (_req,res) => res.json({items: await collection('faq').find({status:'published'},
    {projection:{question:1,answer:1,role:1}}).toArray()}))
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
