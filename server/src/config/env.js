import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { Banks } from 'vietnam-qr-pay'

const configDirectory = path.dirname(fileURLToPath(import.meta.url))

export const projectRootEnvPath = path.resolve(configDirectory, '../../../.env')

export function loadRootEnv({ env = process.env, envPath = projectRootEnvPath } = {}) {
  return dotenv.config({
    path: envPath,
    processEnv: env,
    override: false,
    quiet: true,
  })
}

// npm workspaces chạy server với cwd=server/. Luôn nạp .env tại project root;
// biến do nền tảng deploy cung cấp được giữ nguyên nhờ override=false.
loadRootEnv()

function required(env, key) {
  const value = env[key]?.trim()
  if (!value) throw new Error(`Thiếu biến môi trường bắt buộc: ${key}`)
  return value
}

function positiveInteger(value, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Giá trị cấu hình số không hợp lệ: ${value}`)
  }
  return parsed
}

export function readVietQR(env) {
  const bankBin = env.VIETQR_BANK_BIN?.trim()
  const bankNumber = env.VIETQR_ACCOUNT_NUMBER?.trim()
  const accountName = env.VIETQR_ACCOUNT_NAME?.trim()
  const bank = Banks.find(b => b.bin === bankBin && !b.deprecated && b.vietQRStatus >= 0)
  if (!bank || !/^\d{1,19}$/.test(bankNumber ?? '') || !accountName || accountName.length > 100) return null
  return { bankBin, bankNumber, accountName, bankName: bank.shortName }
}

export function readPayos(env) {
  const credentials = { clientId: env.PAYOS_CLIENT_ID?.trim(), apiKey: env.PAYOS_API_KEY?.trim(),
    checksumKey: env.PAYOS_CHECKSUM_KEY?.trim() }
  const count = Object.values(credentials).filter(Boolean).length
  if (count && count !== 3) throw new Error('Cần đủ PAYOS_CLIENT_ID, PAYOS_API_KEY và PAYOS_CHECKSUM_KEY.')
  return count === 3 ? credentials : null
}

export function readGmail(env) {
  const user = env.GMAIL_USER?.trim().toLowerCase()
  const appPassword = env.GMAIL_APP_PASSWORD?.replace(/\s/g, '')
  if (!user && !appPassword) return null
  if (!user || !appPassword) throw new Error('Cần đủ GMAIL_USER và GMAIL_APP_PASSWORD.')
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(user) || !/^[a-zA-Z]{16}$/.test(appPassword)) {
    throw new Error('GMAIL_USER phải là email hợp lệ; GMAIL_APP_PASSWORD phải là Mật khẩu ứng dụng Google 16 ký tự.')
  }
  return { user, appPassword }
}

export function readConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV?.trim() || 'development'
  const production = nodeEnv === 'production'
  // OTP email tạm tắt để thử deploy với email không cần hộp thư thật.
  // Giữ Gmail SMTP bên dưới; chỉ bật lại bằng ENABLE_EMAIL_OTP=true.
  const emailOtpEnabled = env.ENABLE_EMAIL_OTP === 'true'
  if (production && env.PAYMENT_SANDBOX === 'true') {
    throw new Error('PAYMENT_SANDBOX không được bật trong production.')
  }
  const mongoUri = required(env, 'MONGODB_URI')
  const sessionSecret = required(env, 'SESSION_SECRET')
  // Render cấp URL sau khi tạo service; vẫn ưu tiên APP_ORIGIN cho tên miền riêng.
  const appOriginValue = env.APP_ORIGIN?.trim() || (production ? env.RENDER_EXTERNAL_URL?.trim() : '')
  if (!appOriginValue) throw new Error('Thiếu biến môi trường bắt buộc: APP_ORIGIN')

  if (sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET phải có ít nhất 32 ký tự.')
  }

  let appOrigin
  try {
    const parsed = new URL(appOriginValue)
    appOrigin = parsed.origin
    if (appOriginValue.replace(/\/$/, '') !== appOrigin) {
      throw new Error('APP_ORIGIN chỉ được chứa origin, không chứa path.')
    }
    if (production && parsed.protocol !== 'https:') {
      throw new Error('APP_ORIGIN production phải dùng HTTPS.')
    }
  } catch (error) {
    if (error.message.includes('APP_ORIGIN')) throw error
    throw new Error('APP_ORIGIN không phải URL hợp lệ.')
  }

  const sessionTtlHours = positiveInteger(env.SESSION_TTL_HOURS, 8, { min: 1, max: 168 })

  return {
    nodeEnv,
    production,
    port: positiveInteger(env.PORT, 3000, { min: 1, max: 65535 }),
    mongoUri,
    mongoMaxPoolSize: positiveInteger(env.MONGODB_MAX_POOL_SIZE, 10, { min: 1, max: 100 }),
    sessionSecret,
    appOrigin,
    sessionTtlHours,
    loginRateLimitMax: positiveInteger(env.LOGIN_RATE_LIMIT_MAX, 10, { min: 1, max: 1000 }),
    registerRateLimitMax: positiveInteger(env.REGISTER_RATE_LIMIT_MAX, 5, { min: 1, max: 1000 }),
    sessionCookieName: 'educonect.sid',
    reviewWorker: env.ENABLE_REVIEW_WORKER === 'true',
    vietQR: readVietQR(env),
    payos: readPayos(env),
    paymentSandbox: !production && env.PAYMENT_SANDBOX === 'true',
    emailOtpEnabled,
    gmail: emailOtpEnabled ? readGmail(env) : null,
    supportPhone: /^\+?\d{8,15}$/.test(env.SUPPORT_PHONE?.trim()) ? env.SUPPORT_PHONE.trim() : '',
  }
}
