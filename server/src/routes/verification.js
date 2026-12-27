import { Router, raw } from 'express'
import { randomUUID } from 'node:crypto'
import { requireAuth, requireRole, requirePermission } from '../middleware/auth.js'
import { collection, ensure, requiredText, transaction, scheduleRankRefresh, notify } from '../services/domain.js'
import { checkFile, REQUIRED_DOC_KINDS, OPTIONAL_DOC_KINDS, hasRequiredDocuments, canApproveDocuments } from '../services/verification.js'
import { profileOf } from '../utils/safeUser.js'

export function verificationRouter(protect) {
  const router = Router()
  router.use(requireAuth)
  const tutor = requireRole('tutor')
  const reviewer = requirePermission('verification')
  const records = () => collection('verification')
  const drafts = () => collection('verificationDrafts')

  router.get('/', tutor, async (req, res) => {
    const current = await records().findOne({ _id: req.authUser.id })
    const draft = await drafts().findOne({ _id: req.authUser.id, version: current?.version ?? 0 })
    res.json({ current, draft })
  })
  router.get('/queue', reviewer, async (_req, res) => {
    res.json({ items: await records().find({ status: 'pending' }).sort({ submittedAt: 1 }).toArray() })
  })

  router.post('/files/:kind', tutor, protect, raw({ type: 'application/octet-stream', limit: '3mb' }), async (req, res) => {
    const kind = req.params.kind
    ensure(REQUIRED_DOC_KINDS.has(kind) || OPTIONAL_DOC_KINDS.has(kind), 400, 'Loại giấy tờ không hợp lệ.')
    const mime = checkFile(req.body)
    ensure(kind !== 'portrait' || mime.startsWith('image/'), 400, 'Ảnh chân dung phải là JPG hoặc PNG.')
    ensure(kind !== 'cv' || mime === 'application/pdf', 400, 'CV phải là PDF.')
    const file = { _id: randomUUID(), kind, owner: req.authUser.id, mime, bytes: req.body }
    await collection('verificationFiles').insertOne(file)
    res.status(201).json({ id: file._id })
  })

  router.get('/files/:id', async (req, res) => {
    const filter = { 'documents.id': req.params.id }
    if (req.activeRole === 'tutor') filter._id = req.authUser.id
    else ensure(req.activeRole === 'admin' && req.authUser.adminPermissions.includes('verification'), 403)
    const record = await records().findOne(filter) ??
      (req.activeRole === 'tutor' ? await drafts().findOne(filter) : null)
    ensure(record && (req.activeRole === 'tutor' || record.status === 'pending'), 404, 'Tệp không còn khả dụng.')
    const file = await collection('verificationFiles').findOne({ _id: req.params.id, owner: record._id })
    ensure(file, 404)
    res.set('Content-Disposition', 'attachment').type(file.mime).send(Buffer.from(file.bytes.buffer))
  })

  async function save(req, res, draftOnly) {
    const ids = req.body?.files
    ensure(Array.isArray(ids) && ids.length <= REQUIRED_DOC_KINDS.size + OPTIONAL_DOC_KINDS.size &&
      ids.every(id => typeof id === 'string'), 400, 'Cần giấy tờ hợp lệ.')
    const owner = req.authUser.id
    const profile = profileOf(req.authUser, 'tutor')
    if (!draftOnly) ensure(profile.offers?.length && profile.location, 400, 'Cần khu vực và bảng giá trước khi nộp.')
    const files = await collection('verificationFiles').find({ owner, _id: { $in: ids } }, { projection: { kind: 1 } }).toArray()
    ensure(files.length === ids.length && new Set(files.map(f => f.kind)).size === files.length,
      400, 'Mỗi loại chỉ nhận một tệp của chính bạn.')
    if (!draftOnly) ensure(hasRequiredDocuments(files), 400, 'Cần đủ ảnh chân dung, CCCD và CV.')
    const documents = files.map(f => ({ id: f._id, kind: f.kind }))
    const result = await transaction(async session => {
      const prior = await records().findOne({ _id: owner }, { session })
      ensure(!prior || ['supplement', 'rejected'].includes(prior.status))
      ensure(req.body.version === (prior?.version ?? 0))
      const draft = await drafts().findOne({ _id: owner, version: req.body.version }, { session })
      ensure((req.body.draftRevision ?? 0) === (draft?.revision ?? 0), 409, 'Bản nháp đã thay đổi. Vui lòng tải lại trang.')
      if (draftOnly) {
        const next = { _id: owner, version: req.body.version, revision: (draft?.revision ?? 0) + 1, documents }
        await drafts().replaceOne({ _id: owner }, next, { upsert: true, session })
        return next
      }
      const record = {
        _id: owner, name: req.authUser.name, profile: profile.toObject(), status: 'pending',
        version: (prior?.version ?? 0) + 1, submittedAt: new Date(),
        documents,
      }
      await records().replaceOne({ _id: owner }, record, { upsert: true, session })
      await drafts().deleteOne({ _id: owner }, { session })
      return record
    })
    res.status(201).json(draftOnly ? { draft: result } : { current: result })
  }
  router.post('/draft', tutor, protect, (req, res) => save(req, res, true))
  router.post('/', tutor, protect, (req, res) => save(req, res, false))

  router.post('/:id/decision', reviewer, protect, async (req, res) => {
    const { version, status, documents, reason } = req.body ?? {}
    const choices = ['verified', 'supplement', 'rejected']
    ensure(choices.includes(status) && Array.isArray(documents), 400)
    const current = await transaction(async session => {
      const record = await records().findOne({ _id: req.params.id, status: 'pending' }, { session })
      ensure(record && record.version === version)
      ensure(!record.assigneeId || String(record.assigneeId) === req.authUser.id)
      ensure(documents.length === record.documents.length, 400)
      const checked = record.documents.map(d => {
        const item = documents.find(item => item?.id === d.id)
        ensure(choices.includes(item?.status), 400, 'Cần xét từng giấy tờ.')
        return { ...d, status: item.status, reason: item.status === 'verified' ? '' : requiredText(item.reason, 'reason') }
      })
      ensure(status !== 'verified' || canApproveDocuments(checked), 400, 'Cần duyệt đủ ảnh chân dung, CCCD và CV.')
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
