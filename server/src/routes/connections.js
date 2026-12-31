import { Router, raw } from 'express'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { collection, ensure } from '../services/domain.js'
import { validateDocument } from '../services/verification.js'
import { getConnection, participant, sendRequest, sendMessage, transition, hasContact } from '../services/connections.js'
import User from '../models/User.js'
import { profileOf } from '../utils/safeUser.js'

export function connectionsRouter(protect) {
  const router = Router()
  router.use(requireAuth, requireRole('parent', 'tutor'))
  router.get('/tutors', requireRole('parent'), async (_req, res) => {
    const records = await collection('verification').find({status:'verified'},{projection:{_id:1}}).toArray()
    const users = await User.find({_id:{$in:records.map(r=>r._id)},accountStatus:'active','tutorIncidents.3':{$exists:false}})
    const items=[]
    for(const user of users){
      const p=profileOf(user,'tutor')
      if(!p?.location||!p.offers?.length)continue
      const name=p.displayName||user.name
      if(hasContact(name)||hasContact(p.location))continue
      const offers=p.offers.filter(o=>!hasContact(o.subject+' '+o.level))
        .map(({subject,level,fee,minutes})=>({subject,level,fee,minutes}))
      if(offers.length)items.push({id:user.id,name,location:p.location,offers})
    }
    res.json({ items })
  })
  router.get('/', async (req, res) => {
    const items = await collection('connections').find(participant(req)).sort({ createdAt: -1 }).toArray()
    res.json({ items })
  })
  router.post('/', protect, async (req, res) => res.status(201).json(await sendRequest(req)))
  router.post('/:id/actions', protect, async (req,res)=>{
    const c=await transition(req)
    res.json(c)
  })
  router.get('/:id/messages', async (req, res) => {
    const c = await getConnection(req)
    ensure(['chat','confirmed','closed'].includes(c.status), 403, 'Chat đang khóa.')
    const after = Number(req.query.after ?? 0)
    const before = req.query.before === undefined ? null : Number(req.query.before)
    ensure(Number.isSafeInteger(after) && after >= 0 &&
      (before === null || (Number.isSafeInteger(before) && before > 0 && !req.query.after)), 400)
    const sequence = before ? { $lt: before } : { $gt: after }
    const items = await collection('messages').find({ connectionId: c._id, sequence })
      .sort({ sequence: before ? -1 : 1 }).limit(100).toArray()
    if (before) items.reverse()
    res.json({ items })
  })
  router.post('/:id/messages', protect, async (req, res) => res.json(await sendMessage(req)))
  router.post('/:id/files', protect, async (req, res, next) => {
    const c = await getConnection(req)
    ensure(c.status === 'confirmed', 403, 'Chưa mở chia sẻ tệp.')
    next()
  }, raw({ type: 'application/octet-stream', limit: '3mb' }), async (req, res) => {
    const message = await sendMessage(req, { mime: await validateDocument('chat',req.body), bytes: req.body })
    res.json({ id: message._id })
  })
  router.get('/:id/files/:file', async (req, res) => {
    const c = await getConnection(req)
    ensure(c.status === 'confirmed', 403)
    const file = await collection('chatFiles').findOne({ _id: req.params.file, connectionId: c._id })
    ensure(file, 404)
    res.set('Content-Disposition', file.mime.startsWith('image/') ? 'inline' : 'attachment')
      .type(file.mime).send(Buffer.isBuffer(file.bytes) ? file.bytes : Buffer.from(file.bytes.buffer))
  })
  return router
}
