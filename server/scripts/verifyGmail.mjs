import { readGmail } from '../src/config/env.js'
import { createGmailDelivery } from '../src/services/gmail.js'

let checkingSmtp = false
try {
  const gmail = createGmailDelivery(readGmail(process.env))
  if (!gmail) throw new Error('Thiếu GMAIL_USER và GMAIL_APP_PASSWORD trong .env hoặc biến môi trường server.')
  checkingSmtp = true
  await gmail.verify()
  console.log('Gmail SMTP: kết nối TLS và xác thực thành công. Chưa gửi email; hãy đăng ký để kiểm tra OTP trong hộp thư.')
} catch (error) {
  // Never print SMTP error details: they can contain addresses or credentials.
  console.error(checkingSmtp ? 'Không kết nối được Gmail SMTP. Kiểm tra mạng, GMAIL_USER và App Password.' : error.message)
  process.exitCode = 1
}
