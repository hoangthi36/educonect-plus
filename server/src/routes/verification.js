import { Router, raw } from 'express'
import { randomUUID } from 'node:crypto'
import { requireAuth, requireRole, requirePermission } from '../middleware/auth.js'
import { collection, ensure, requiredText, transaction, scheduleRankRefresh, notify } from '../services/domain.js'
import { checkFile } from '../services/verification.js'
import { profileOf } from '../utils/safeUser.js'

export function verificationRouter(protect) {
  const router = Router()
  router.use(requireAuth)
  const tutor = requireRole('tutor')
  const reviewer = requirePermission('verification')
  const records = () => collection('verification')

  router.get('/', tutor, async (req, res) => {
    const current = await records().findOne({ _id: req.authUser.id })
    res.json({ current })
  })
  router.get('/queue', reviewer, async (_req, res) => {
    res.json({ items: await records().find({ status: 'pending' }).sort({ submittedAt: 1 }).toArray() })
  })

  router.post('/files/:kind', tutor, protect, raw({ type: 'application/octet-stream', limit: '3mb' }), async (req, res) => {
    const kind = req.params.kind
    ensure(['identity', 'student', 'degree', 'certificate'].includes(kind), 400, 'Loại giấy tờ không hợp lệ.')
    const mime = checkFile(req.body)
    const file = { _id: randomUUID(), kind, owner: req.authUser.id, mime, bytes: req.body }
    await collection('verificationFiles').insertOne(file)
    res.status(201).json({ id: file._id })
  })

  router.get('/files/:id', async (req, res) => {
    const filter = { 'documents.id': req.params.id }
    if (req.activeRole === 'tutor') filter._id = req.authUser.id
    else ensure(req.activeRole === 'admin' && req.authUser.adminPermissions.includes('verification'), 403)
    const record = await records().findOne(filter)
    ensure(record && (req.activeRole === 'tutor' || record.status === 'pending'), 404, 'Tệp không còn khả dụng.')
    const file = await collection('verificationFiles').findOne({ _id: req.params.id, owner: record._id })
    ensure(file, 404)
    res.set('Content-Disposition', 'attachment').type(file.mime).send(Buffer.from(file.bytes.buffer))
  })

  router.post('/', tutor, protect, async (req, res) => {
    const ids = req.body?.files
    ensure(Array.isArray(ids) && ids.length && ids.length <= 4 && ids.every(id => typeof id === 'string'), 400, 'Cần giấy tờ hợp lệ.')
    const owner = req.authUser.id
    const profile = profileOf(req.authUser, 'tutor')
    ensure(profile.offers?.length && profile.location, 400, 'Cần khu vực và bảng giá trước khi nộp.')
    const files = await collection('verificationFiles').find({ owner, _id: { $in: ids } }, { projection: { kind: 1 } }).toArray()
    ensure(files.length === ids.length && files.some(f => f.kind === 'identity'), 400, 'Cần CCCD của chính chủ.')
    const result = await transaction(async session => {
      const prior = await records().findOne({ _id: owner }, { session })
      ensure(!prior || ['supplement', 'rejected'].includes(prior.status))
      ensure(req.body.version === (prior?.version ?? 0))
      const record = {
        _id: owner, name: req.authUser.name, profile: profile.toObject(), status: 'pending',
        version: (prior?.version ?? 0) + 1, submittedAt: new Date(),
        documents: files.map(f => ({ id: f._id, kind: f.kind })),
      }
      await records().replaceOne({ _id: owner }, record, { upsert: true, session })
      return record
    })
    res.status(201).json({ current: result })
  })

  router.post('/:id/decision', reviewer, protect, async (req, res) => {
    const { version, status, documents, reason } = req.body ?? {}
    const choices = ['verified', 'supplement', 'rejected']
    ensure(choices.includes(status) && Array.isArray(documents), 400)
    const current = await transaction(async session => {
      const record = await records().findOne({ _id: req.params.id, status: 'pending' }, { session })
      ensure(record && record.version === version)
      ensure(documents.length === record.documents.length, 400)
      const checked = record.documents.map(d => {
        const item = documents.find(item => item?.id === d.id)
        ensure(choices.includes(item?.status) && (status !== 'verified' || item.status === 'verified'), 400, 'Cần xét từng giấy tờ.')
        return { ...d, status: item.status, reason: item.status === 'verified' ? '' : requiredText(item.reason, 'reason') }
      })
      const decision = { ...record, documents: checked, status, reviewer: req.authUser.id,
        decidedAt: new Date(), reason: status === 'verified' ? '' : requiredText(reason, 'reason') }
      await records().replaceOne({ _id: record._id }, decision, { session })
      const ref = record._id + ':' + version
      await collection('verificationHistory').insertOne({ ...decision, _id: ref, owner: record._id }, { session })
      await notify('verification:' + ref, record._id, status, ref, session, 'tutor')
      await scheduleRankRefresh(record._id, 'verification', session)
      return decision
    })
    res.json({ current })
  })
  return router
}
