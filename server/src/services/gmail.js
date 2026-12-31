import nodemailer from 'nodemailer'

// Giữ adapter SMTP gốc. createApp tạm ngắt lời gọi khi ENABLE_EMAIL_OTP=false.
export function createGmailDelivery(config, { transport } = {}) {
  if (!config) return null
  const smtp = transport ?? nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: config.user, pass: config.appPassword },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  const send = async (email, subject, text) => {
    const result = await smtp.sendMail({
      from: { name: 'Educonnect+', address: config.user },
      to: { address: email },
      subject,
      text,
    })
    if (!result.accepted?.length || result.rejected?.length) throw new Error('Gmail rejected delivery')
  }
  return {
    deliverOtp: (email, code) => send(email, 'Mã xác thực email Educonnect+',
      `Mã OTP xác thực email của bạn là: ${code}\n\nMã có hiệu lực trong 10 phút và chỉ dùng một lần. Không chia sẻ mã này với người khác.\nNếu bạn không yêu cầu xác thực, hãy bỏ qua email này.`),
    deliverReset: (email, link) => send(email, 'Khôi phục mật khẩu Educonnect+',
      `Bạn đã yêu cầu đặt lại mật khẩu Educonnect+.\n\nMở liên kết sau trong 15 phút:\n${link}\n\nLiên kết chỉ dùng một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.`),
    verify: () => smtp.verify(),
  }
}
