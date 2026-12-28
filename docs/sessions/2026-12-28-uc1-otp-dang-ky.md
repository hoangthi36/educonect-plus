# 28/12/2026 · UC1 · OTP chỉ khi đăng ký lần đầu

- Phụ trách: Codex; chế độ tuần tự. Mục tiêu theo điều chỉnh trực tiếp của người dùng: OTP chỉ dùng khi đăng ký lần đầu, không thêm bước OTP ở đăng nhập để giữ UX đơn giản.
- Kết quả: LoginPage/API login chỉ dùng email và mật khẩu, không gọi dịch vụ gửi OTP, không trả challenge và không render form OTP. Tài khoản có sẵn vẫn đăng nhập bình thường, kể cả thiếu emailVerifiedAt. Cấu hình Gmail và dịch vụ gửi thư được giữ nguyên.

## Mã nguồn và dữ liệu

- `User.js` thêm registrationPending boolean mặc định false để tương thích tài khoản có sẵn. `authRoutes.register` gán true khi tạo đăng ký mới; `emailVerification.issue/resend/verify` chỉ xử lý bản ghi pending=true. OTP thành công ghi emailVerifiedAt, pending=false và xóa challenge. Recovery từ liên kết email cũng đặt pending=false như bằng chứng quyền sở hữu email.
- `authRoutes.login` bỏ hoàn toàn nhánh phát OTP, middleware giới hạn gửi thư và response 202 ở login. Mật khẩu đúng cho tài khoản hoàn tất → 200/session; đăng ký mới còn dở → 403 REGISTRATION_INCOMPLETE, không gửi mã. `middleware/auth.authenticate` chỉ chặn registrationPending=true; không hồi tố yêu cầu emailVerifiedAt cho tài khoản cũ.
- `LoginPage` bỏ import/render EmailVerification và state challenge; thêm liên kết Hoàn tất đăng ký khi nhận REGISTRATION_INCOMPLETE. `AuthContext.login` bỏ nhánh nhận challenge. `EmailVerification` chỉ dùng ở RegisterPage; hướng dẫn và lỗi SMTP trỏ về trang Đăng ký để tiếp tục, không trỏ qua đăng nhập.
- Có thể tiếp tục đăng ký dở bằng biểu mẫu Đăng ký với email/mật khẩu ban đầu. Retry không sửa password/profile và dùng lại challenge trong cooldown. Không xóa dữ liệu, không cập nhật DB dự án hoặc gán emailVerifiedAt cho tài khoản cũ; tài khoản thiếu trường registrationPending được coi là tài khoản có sẵn.
- `server/test/emailVerification.test.js` cập nhật các ca pending/legacy/login không gửi mã. `server/scripts/authUi.mjs` kiểm OTP chỉ ở đăng ký, đăng ký dở được hướng về RegisterPage, login sau xác thực và login tài khoản cũ không gửi/hiện OTP.

## Kiểm chứng

- `node --test --test-concurrency=1 server/test/emailVerification.test.js server/test/auth.integration.test.js`: đạt 16/16. Bao gồm đăng nhập sau hoàn tất đăng ký ngay cả khi không có mail adapter, tài khoản cũ thiếu mốc xác thực vẫn vào được, pending registration không thể bỏ qua OTP bằng login và session guard vẫn áp dụng.
- `npm run lint`: đạt.
- `npm run build`: đạt.
- `npm run test:ui:auth`: đạt Chrome 1440px/390px, OTP đăng ký/cooldown/nhập sai/tiếp tục sau reload, link Hoàn tất đăng ký, login mật khẩu sau xác thực, login legacy không gửi OTP, lỗi gửi thư ở đăng ký. Không tràn ngang hoặc lỗi JavaScript. Ảnh ở thư mục tạm `C:/Users/admin/AppData/Local/Temp/educonect-otp-ui-qJOEmi/`.
- `npm test`: đạt 132/132 (16 client và 116 server), không có test thất bại.
- `git diff --check`: đạt.
- Không gửi lại email thật vì thay đổi chỉ nằm ở điều kiện đăng ký/đăng nhập; Gmail SMTP/gửi thư thật đã được kiểm chứng ở phiên trước.

Đã đồng bộ spec, architecture, modules/accounts, modules/security và symbol-index. Biên bản Gmail trước đó là lịch sử triển khai; chính sách hiện hành trong phiên này thay thế yêu cầu OTP cho tài khoản cũ/nhánh login ở phiên trước. Không commit, push hoặc deploy hosting; giữ nguyên thay đổi local khác có sẵn.
