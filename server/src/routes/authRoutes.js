import { createHash, randomBytes } from 'node:crypto'
import { Router } from 'express'
import User from '../models/User.js'
import { requireAuth } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { createEmailLimiter, createLoginLimiter, createRegisterLimiter } from '../middleware/rateLimits.js'
import { createEmailVerification } from '../services/emailVerification.js'
import { issueCsrfToken } from '../middleware/security.js'
import { HttpError } from '../utils/httpError.js'
import { hashPassword, verifyPassword } from '../utils/password.js'
import { activeRolesOf, toSafeUser } from '../utils/safeUser.js'
import { normalizeEmail, validateLogin, validateRegistration } from '../utils/validation.js'

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()))
  })
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()))
  })
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => (error ? reject(error) : resolve()))
  })
}

const digest = token => createHash('sha256').update(token).digest('hex')

export function createAuthRouter({ config, mutationProtection, deliverReset, deliverOtp }) {
  const router = Router()
  const loginLimiter = createLoginLimiter(config.loginRateLimitMax)
  const registerLimiter = createRegisterLimiter(config.registerRateLimitMax)
  const emailOtpEnabled = config.emailOtpEnabled === true
  const emailLimiter = createEmailLimiter()
  const verification = createEmailVerification({ secret: config.sessionSecret, deliverOtp })

  router.get('/csrf', (req, res) => {
    res.json({ csrfToken: issueCsrfToken(req) })
  })

  const recoveryLimiter = createLoginLimiter(config.loginRateLimitMax)
  router.post('/recovery', mutationProtection, recoveryLimiter, asyncHandler(async (req, res) => {
    if (!deliverReset) throw new HttpError(503, 'MAIL_UNAVAILABLE', 'Chưa cấu hình kênh gửi liên kết khôi phục.')
    const emailNormalized = normalizeEmail(req.body?.email)
    const token = randomBytes(32).toString('base64url')
    const user = await User.findOneAndUpdate(
      { emailNormalized, accountStatus: 'active', role: { $in: ['parent', 'tutor'] } },
      { $set: { resetDigest: digest(token), resetExpires: new Date(Date.now() + 15 * 60_000) } })
    if (user) {
      try { await deliverReset(emailNormalized, config.appOrigin + '/recovery#' + token) }
      catch {
        await User.updateOne({ _id: user.id, resetDigest: digest(token) }, { $unset: { resetDigest: '', resetExpires: '' } })
      }
    }
    res.status(202).json({ accepted: true })
  }))

  router.post('/reset', mutationProtection, recoveryLimiter, asyncHandler(async (req, res) => {
    const { token, password } = req.body ?? {}
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) ||
        typeof password !== 'string' || password.length < 12 || password.length > 128) {
      throw new HttpError(400, 'INVALID_RESET', 'Kiểm tra liên kết và mật khẩu 12–128 ký tự.')
    }
    const passwordHash = await hashPassword(password)
    const changed = await User.findOneAndUpdate({
      resetDigest: digest(token), resetExpires: { $gt: new Date() },
      accountStatus: 'active', role: { $in: ['parent', 'tutor'] },
    }, { $set: { passwordHash, emailVerifiedAt: new Date(), registrationPending: false }, $inc: { sessionVersion: 1 }, $unset: { resetDigest: '', resetExpires: '', emailVerification: '' } })
    if (!changed) throw new HttpError(400, 'INVALID_RESET', 'Liên kết không hợp lệ hoặc đã hết hạn.')
    res.status(204).end()
  }))

  // OTP email tạm tắt. Giữ nguyên hai endpoint trong nhánh bật lại SMTP.
  if (emailOtpEnabled) {
    router.post('/verify-email', mutationProtection, emailLimiter, asyncHandler(async (req, res) => {
      res.json(await verification.verify(req.body?.challengeId, req.body?.code))
    }))

    router.post('/resend-verification', mutationProtection, emailLimiter, asyncHandler(async (req, res) => {
      res.status(202).json(await verification.resend(req.body?.challengeId))
    }))
  }

  router.post('/register', mutationProtection, registerLimiter, ...(emailOtpEnabled ? [emailLimiter] : []), asyncHandler(async (req, res) => {
    const input = validateRegistration(req.body)
    // Không gửi OTP khi thử deploy; nhánh SMTP cũ chỉ chạy khi bật cờ.
    if (emailOtpEnabled) verification.requireDelivery()
    const existing = await User.findOne({ emailNormalized: input.email }).select('+passwordHash')
    if (existing) {
      // A delivery failure must allow retrying with the original credentials,
      // without allowing registration to overwrite an account's password/profile.
      if (emailOtpEnabled && existing.role !== 'admin' && existing.accountStatus === 'active' && existing.registrationPending &&
          await verifyPassword(existing.passwordHash, input.password)) {
        return res.status(202).json(await verification.issue(existing.id, { allowExisting: true }))
      }
      throw new HttpError(409, 'EMAIL_EXISTS', 'Email đã được sử dụng. Hãy đăng nhập hoặc chọn Quên mật khẩu.')
    }

    const user = await User.create({
      name: input.name,
      emailNormalized: input.email,
      passwordHash: await hashPassword(input.password),
      role: input.role,
      registrationPending: emailOtpEnabled,
    })

    if (emailOtpEnabled) return res.status(202).json(await verification.issue(user.id, { allowExisting: true }))
    // Luồng cũ: tạo tài khoản, chuyển về đăng nhập; không gán emailVerifiedAt giả.
    res.status(201).json({ user: toSafeUser(user) })
  }))

  router.post('/login', mutationProtection, loginLimiter, asyncHandler(async (req, res) => {
    const input = validateLogin(req.body)
    const user = await User.findOne({ emailNormalized: input.email }).select('+passwordHash')
    const matches = user ? await verifyPassword(user.passwordHash, input.password) : false
    const availableRoles = user ? activeRolesOf(user) : []

    if (!matches || user.accountStatus !== 'active' || availableRoles.length === 0 || (req.get('x-admin-login') === '1' && user.role !== 'admin')) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.')
    }
    if (emailOtpEnabled && user.registrationPending) {
      throw new HttpError(403, 'REGISTRATION_INCOMPLETE', 'Bạn chưa hoàn tất đăng ký. Hãy quay lại trang Đăng ký để xác thực email lần đầu.')
    }
    // Tài khoản đăng ký dở trước đây chỉ được mở sau khi đúng mật khẩu.
    // Không sửa mật khẩu/hồ sơ và không đánh dấu email là đã xác minh.
    if (!emailOtpEnabled && user.registrationPending) {
      user.registrationPending = false
      user.emailVerification = undefined
      await user.save()
    }

    const activeRole = availableRoles.includes(user.role) ? user.role : availableRoles[0]
    await regenerateSession(req)
    req.session.userId = user.id
    req.session.version = user.sessionVersion
    req.session.activeRole = activeRole
    await saveSession(req)

    res.json({ user: toSafeUser(user, activeRole) })
  }))

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: toSafeUser(req.authUser, req.activeRole) })
  })

  router.post('/logout', mutationProtection, asyncHandler(async (req, res) => {
    const sessionId = req.sessionID
    await destroySession(req)
    req.app.locals.invalidateSockets?.(sessionId)
    res.clearCookie(config.sessionCookieName, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.production,
      path: '/',
    })
    res.status(204).end()
  }))

  return router
}
