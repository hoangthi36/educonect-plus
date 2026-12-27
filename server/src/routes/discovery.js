import { raw } from 'express'
import sharp from 'sharp'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { collection, ensure } from '../services/domain.js'
import { verifiedTutor } from '../services/verification.js'
import { validatePostImageBuffer, runPostImageOcr } from '../services/postOcr.js'
import { localOcr } from '../services/localOcr.js'
import { isObjectIdOrHexString } from 'mongoose'

const table = () => collection('tutorDiscovery')
const path = '/api/me/discovery'

export function mountDiscovery(app, protect) {
  const tutor = [requireAuth, requireRole('tutor')]
  app.get(path, ...tutor, async (req, res) => {
    const doc = await table().findOne({ _id: req.authUser.id }, { projection: { photo: 0 } })
    res.json({ locationSaved: Boolean(doc?.coordinates), hasPhoto: Boolean(doc?.photoVersion) })
  })
  app.post(path, ...tutor, protect, async (req, res) => {
    const { lat, lng, remove } = req.body ?? {}
    const patch = {}
    if (remove === 'photo') {
      patch.photo = null
      patch.photoVersion = null
    } else if (remove === 'location') {
      patch.coordinates = null
    } else {
      ensure(Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180,
        400, 'Vị trí không hợp lệ.')
      patch.coordinates = { lat: Number(lat.toFixed(2)), lng: Number(lng.toFixed(2)) }
    }
    await table().updateOne({ _id: req.authUser.id }, { $set: patch }, { upsert: true })
    res.json({ saved: true })
  })
  app.post(path + '/photo', ...tutor, protect, raw({ type: 'application/octet-stream', limit: '3mb' }), async (req, res) => {
    const mime = validatePostImageBuffer(req.body)
    const result = await runPostImageOcr(req.body, mime, localOcr)
    ensure(result.ocrStatus === 'clean', 400, 'Không duyệt được ảnh. Chọn ảnh rõ và không có thông tin liên hệ.')
    const photo = await sharp(req.body, { limitInputPixels: 24000000 }).rotate().resize(160, 160).jpeg().toBuffer()
    await table().updateOne({ _id: req.authUser.id }, { $set: { photo, photoVersion: Date.now() } }, { upsert: true })
    res.status(201).json({ id: req.authUser.id })
  })
  app.get('/api/tutors/:id/avatar', async (req, res) => {
    const id = req.params.id
    ensure(isObjectIdOrHexString(id) && await verifiedTutor(id), 404)
    const doc = await table().findOne({ _id: id })
    ensure(doc?.photo, 404)
    res.set('Cache-Control', 'no-store').type('jpeg').send(Buffer.from(doc.photo.buffer))
  })
}
