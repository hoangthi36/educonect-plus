import { createHmac, randomBytes, randomInt } from 'node:crypto'
import User from '../models/User.js'
import { HttpError, validationError } from '../utils/httpError.js'

// Giữ toàn bộ logic OTP để dùng lại; router không gọi khi ENABLE_EMAIL_OTP=false.
const OTP_TTL_MS = 10 * 60_000
const RESEND_WAIT_MS = 60_000
const MAX_ATTEMPTS = 5
const invalidOtp = () => new HttpError(400, 'INVALID_OTP', 'Mã OTP không đúng, đã hết hạn hoặc đã hết lượt thử. Hãy yêu cầu mã mới.')
const mailUnavailable = () => new HttpError(503, 'MAIL_UNAVAILABLE', 'Chưa cấu hình Gmail để gửi email xác thực. Vui lòng liên hệ quản trị viên.')

export function validateChallengeId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
    throw validationError({ challengeId: 'Yêu cầu xác thực không hợp lệ. Hãy quay lại trang Đăng ký để tiếp tục.' })
  }
  return value
}

export function createEmailVerification({ secret, deliverOtp }) {
  const digest = (challengeId, code) => createHmac('sha256', secret).update(`${challengeId}:${code}`).digest('hex')
  const requireDelivery = () => { if (!deliverOtp) throw mailUnavailable() }
  const payload = user => ({
    verificationRequired: true,
    challengeId: user.emailVerification.challengeId,
    email: user.emailNormalized,
    expiresAt: user.emailVerification.expiresAt,
    resendAt: user.emailVerification.resendAt,
  })

  async function issue(userId, { previousChallengeId, allowExisting = false } = {}) {
    requireDelivery()
    const now = new Date()
    const challengeId = randomBytes(32).toString('base64url')
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    const filter = {
      _id: userId, accountStatus: 'active', emailVerifiedAt: null, registrationPending: true,
      $or: [{ 'emailVerification.resendAt': { $lte: now } }, { emailVerification: { $exists: false } }],
      ...(previousChallengeId ? { 'emailVerification.challengeId': previousChallengeId } : {}),
    }
    const user = await User.findOneAndUpdate(filter, { $set: { emailVerification: {
      challengeId, digest: digest(challengeId, code), attempts: 0,
      expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      resendAt: new Date(now.getTime() + RESEND_WAIT_MS),
    } } }, { returnDocument: 'after' }).select('+emailVerification')
    if (!user) {
      const existing = await User.findById(userId).select('+emailVerification')
      if (allowExisting && existing?.accountStatus === 'active' && existing.registrationPending && !existing.emailVerifiedAt &&
          existing.emailVerification?.expiresAt > now && existing.emailVerification?.digest) return payload(existing)
      if (!existing || !existing.registrationPending || existing.emailVerifiedAt || (previousChallengeId && existing.emailVerification?.challengeId !== previousChallengeId)) {
        throw invalidOtp()
      }
      throw new HttpError(429, 'OTP_COOLDOWN', 'Vui lòng chờ 60 giây giữa hai lần gửi OTP.')
    }
    try {
      await deliverOtp(user.emailNormalized, code)
    } catch {
      // Keep the capability so a resend remains possible; invalidate failed delivery.
      await User.updateOne({ _id: user.id, 'emailVerification.challengeId': challengeId }, {
        $set: { 'emailVerification.expiresAt': now, 'emailVerification.resendAt': now },
        $unset: { 'emailVerification.digest': '' },
      })
      throw new HttpError(503, 'MAIL_SEND_FAILED', 'Không gửi được email. Vui lòng thử lại ở trang Đăng ký để nhận OTP.')
    }
    return payload(user)
  }

  async function resend(challengeId) {
    requireDelivery()
    validateChallengeId(challengeId)
    const user = await User.findOne({ 'emailVerification.challengeId': challengeId, accountStatus: 'active', emailVerifiedAt: null, registrationPending: true })
    if (!user) throw invalidOtp()
    return issue(user.id, { previousChallengeId: challengeId })
  }

  async function verify(challengeId, code) {
    validateChallengeId(challengeId)
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw validationError({ code: 'OTP phải gồm 6 chữ số.' })
    const filter = {
      'emailVerification.challengeId': challengeId,
      'emailVerification.expiresAt': { $gt: new Date() },
      'emailVerification.attempts': { $lt: MAX_ATTEMPTS },
      accountStatus: 'active', emailVerifiedAt: null, registrationPending: true,
    }
    const candidate = digest(challengeId, code)
    const verified = await User.findOneAndUpdate({ ...filter, 'emailVerification.digest': candidate }, {
      $set: { emailVerifiedAt: new Date(), registrationPending: false }, $unset: { emailVerification: '' },
    }, { returnDocument: 'after' })
    if (!verified) {
      await User.updateOne({ ...filter, 'emailVerification.digest': { $ne: candidate } }, {
        $inc: { 'emailVerification.attempts': 1 },
      })
      throw invalidOtp()
    }
    return { verified: true }
  }

  return { requireDelivery, issue, resend, verify }
}
