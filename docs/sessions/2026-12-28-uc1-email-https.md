# 28/12/2026 · UC1 · Chuyển email sang HTTPS

> Lịch sử đã được thay thế theo yêu cầu người dùng: Brevo HTTPS đã gỡ, Gmail SMTP được khôi phục và OTP/email tạm tắt mặc định để thử deploy. Xem [bàn giao hiện hành](2026-12-28-uc1-tat-otp.md). Nội dung dưới mô tả kết quả của phiên chuyển HTTPS trước khi hoàn trả.

- Phụ trách: Codex; chế độ TUẦN TỰ, một tác vụ chuyển gửi OTP và liên kết khôi phục sang API HTTPS theo yêu cầu người dùng để triển khai Render Free.
- Khi tiếp nhận: nhánh `integration`, Git sạch tại commit `4a49d2e` (merge trước đó đã hoàn tất). Adapter hiện hành dùng Gmail SMTP 465, bị Render Free chặn. Không chỉnh sửa giao diện hoặc chính sách OTP.
- Kết quả: thay Gmail SMTP bằng Brevo REST API HTTPS 443. Đã kiểm chứng mã nguồn với API giả lập và DB tạm; còn chờ API key và sender đã xác minh để kiểm tra thư thật.

## Mã nguồn và hợp đồng

- Thêm `server/src/services/email.js`: `createEmailDelivery(config, { fetchImpl })`, `deliverOtp`, `deliverReset`, `verify`. Dùng `fetch` tích hợp Node 22 tới endpoint cố định `https://api.brevo.com/v3/smtp/email`; gửi text và header `api-key`, yêu cầu phản hồi có `messageId`. Mỗi request timeout 10 giây, không theo redirect hoặc tự retry, không xuất provider response/payload ra lỗi. API tiếp nhận thư không bảo đảm thư vào Inbox.
- `verify()` gọi GET `/v3/senders`, kiểm tra địa chỉ gửi khớp và active; không gửi thư, không cần MongoDB. Thêm `server/scripts/verifyEmail.mjs` và chuyển `npm run mail:verify` sang script mới.
- `server/src/config/env.js`: thay `readGmail` bằng `readEmail`, trả `config.email` từ `BREVO_API_KEY`/`MAIL_FROM_EMAIL` và tên tùy chọn `MAIL_FROM_NAME` (mặc định `Educonect+`). Thiếu toàn bộ trả null; cấu hình thiếu/sai gây lỗi không in giá trị. Biến Gmail cũ không còn được sử dụng.
- `app.js` nối adapter mới cho Node/Vercel, giữ delivery injection trong kiểm thử. `app.js`/`server.js` thêm API key mới vào danh sách che bí mật. `emailVerification.js` đổi thông báo thiếu dịch vụ sang nội dung không phụ thuộc Gmail.
- Xóa `services/gmail.js`, `scripts/verifyGmail.mjs`, `test/gmail.test.js`; gỡ dependency Nodemailer khỏi `server/package.json` và lockfile. Không thêm SDK hoặc dependency mới. `.env.example` chuyển sang biến Brevo và thêm lệnh build/start Render.
- `test/email.test.js` kiểm tra cấu hình, payload/header HTTPS, sender verification, lỗi auth/quota/redirect/server, timeout/mất mạng, JSON sai hoặc thiếu xác nhận gửi và không lộ chi tiết lỗi. `test/emailVerification.test.js` thêm tích hợp createApp với adapter HTTPS cho register→verify→login→recovery/reset và lỗi quota→hủy OTP→retry đăng ký thành công. `scripts/authUi.mjs` đổi tên lỗi fixture cho khớp HTTPS.

## Dữ liệu và tương thích

- Không đổi schema, dữ liệu DB hiện có, API đăng ký/xác thực, giao diện, phiên hoặc tài khoản cũ. OTP vẫn chỉ dùng lúc đăng ký lần đầu: 6 số, 10 phút, 5 lần thử, cooldown 60 giây. Đăng nhập vẫn chỉ dùng email/mật khẩu.
- Lỗi API gửi OTP tiếp tục trả 503 MAIL_SEND_FAILED và hủy mã vừa cấp; đăng ký dở có thể thử lại bằng mật khẩu gốc. Recovery giữ phản hồi chung 202 và hủy token vừa cấp nếu gửi thất bại.
- Không sửa `.env` thật, không gửi email thật, không ghi DB dự án, không chạy giao dịch thật, không commit/push/deploy trong phiên chuyển đổi.

## Kiểm chứng

- `npm uninstall nodemailer --workspace @educonect/server --package-lock-only --ignore-scripts --offline --no-audit --no-fund`: đạt; diff lockfile chỉ gỡ Nodemailer.
- `node --test --test-concurrency=1 server/test/email.test.js server/test/emailVerification.test.js`: đạt 16/16, dùng fetch giả lập và MongoDB tạm.
- `npm run lint`: đạt.
- `npm run build`: đạt.
- `npm run test:production`: đạt static/API cùng origin, deep link, health/ready, đường dẫn bí mật và cookie HTTPS; dùng DB tạm.
- `npm test`: đạt 138/138 (16 client, 122 server), không thất bại hoặc bỏ qua.
- `npm run test:ui:auth`: đạt desktop 1440px và mobile 390px; đăng ký→OTP, cooldown, mã sai, tiếp tục đăng ký, đăng nhập bằng mật khẩu, tài khoản cũ và lỗi gửi. Không có browser exception. Ảnh fixture trong thư mục tạm `C:/Users/admin/AppData/Local/Temp/educonect-otp-ui-cBMtiI/`. Test dùng delivery giả lập nên không chứng minh thư thật vào hộp thư.
- `npm run mail:verify`: exit 1 với thông báo thiếu BREVO_API_KEY và MAIL_FROM_EMAIL; chưa cấu hình Brevo trong môi trường hiện có. Đây là bước kích hoạt còn thiếu, không phải lỗi kết nối đã xác minh với Brevo.
- `git -c core.safecrlf=false diff --check`: đạt trước bàn giao.

## Bàn giao

Đã đồng bộ spec (tên kênh gửi), architecture, modules/accounts, modules/security và symbol-index. [Hướng dẫn cấu hình](../modules/accounts.md#kích-hoạt-brevo) gồm API key thông thường, sender đã xác minh, biến môi trường, lệnh kiểm tra và Render Web Service cùng origin.

Người dùng cần tạo tài khoản Brevo và API key có quyền gửi transactional email/đọc sender, xác minh sender, điền hai biến bắt buộc vào `.env` hoặc Render Environment Variables, chạy `npm run mail:verify`, restart/redeploy rồi đăng ký bằng email thật để kiểm Inbox/Spam và trạng thái gửi trong Brevo. Không gửi API key qua hội thoại. Render Free vẫn có sleep và hạn mức tài nguyên/quota email; việc đổi HTTPS chỉ giải quyết kết nối gửi thư bị chặn ở SMTP.

Hoàn tất tác vụ mã nguồn được giao; chưa kích hoạt gửi Brevo thật vì thiếu cấu hình, chưa deploy hosting. Không mở tác vụ mới hoặc yêu cầu ACCEPT để hoàn tất thay đổi đã được người dùng chỉ định.
