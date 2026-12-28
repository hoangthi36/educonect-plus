# 28/12/2026 · UC1 · OTP email qua Gmail

- Phụ trách: Codex; chế độ tuần tự, phạm vi triển khai email thật và xác thực OTP Gmail theo yêu cầu người dùng.
- Hiện trạng: đăng ký tạo user và cho đăng nhập ngay, không chứng minh quyền sở hữu email; recovery chỉ có delivery hook, chưa nối nhà cung cấp gửi thư.
- Kết quả: tích hợp Gmail SMTP/Nodemailer cho OTP và recovery; bổ sung bước xác thực email đăng ký và đăng nhập tài khoản cũ; giao diện dùng chung desktop/mobile. Người dùng đã sửa GMAIL_USER và điền App Password trực tiếp trong `.env`; đã kiểm chứng kết nối SMTP và gửi một OTP thật tới chính tài khoản gửi.
- Bảo toàn thay đổi local có sẵn thuộc PayOS/Token và các file dùng chung; không reset, commit, push, deploy hoặc sửa DB hiện có.

## Mã nguồn và hợp đồng

- Thêm `server/src/services/gmail.js`: `createGmailDelivery`, gửi từ địa chỉ Gmail đã xác thực qua TLS 465; `deliverOtp`, `deliverReset`, `verify`. `createApp` tự nối cho Node/Vercel, vẫn hỗ trợ inject delivery trong kiểm thử.
- Thêm `server/src/services/emailVerification.js`: `createEmailVerification`, `validateChallengeId`; issue/resend/verify trên User bằng cập nhật nguyên tử. OTP 6 số ngẫu nhiên, lưu HMAC theo challenge + SESSION_SECRET, hạn 10 phút, 5 lần nhập sai, cooldown gửi 60 giây. Resend thay challenge; verify xóa challenge nên dùng một lần cả khi đồng thời. Lỗi SMTP hủy mã và cho retry với mật khẩu gốc.
- `User.js` thêm emailVerifiedAt và subdocument emailVerification ẩn mặc định; index unique sparse cho challengeId. `safeUser` chỉ thêm emailVerified boolean, không lộ mã/digest.
- `authRoutes.js`: register trả 202 challenge và chưa tạo phiên; hai endpoint POST verify-email/resend-verification; login Client chưa xác thực trả 202 sau mật khẩu đúng. Reset thông qua liên kết mail cũng xác thực địa chỉ và thu hồi phiên như trước. Client cũ giữ danh tính/dữ liệu, nhưng cần OTP trước khi truy cập; Admin nội bộ giữ luồng riêng.
- `middleware/auth.js` từ chối cả phiên Client cũ chưa xác thực; realtime dùng cùng authenticate. `rateLimits.js` thêm giới hạn 30 yêu cầu/15 phút/IP chỉ cho thao tác OTP (gồm nhánh login cần OTP), không áp dụng lên đăng nhập Client đã xác thực/Admin. Giới hạn theo tài khoản nằm trong MongoDB; giới hạn IP trong bộ nhớ từng instance.
- `config/env.js`, `.env.example`, `.env` local: thêm GMAIL_USER/GMAIL_APP_PASSWORD; thiếu cả hai thì endpoint cần thư trả 503, cấu hình một phần/sai định dạng bị từ chối, không có fallback thư giả. Không ghi bí mật thật trong tài liệu hoặc mã nguồn. `.env` vẫn được gitignore.
- `app.js`/`server.js` che thêm App Password trong logger. `utils/validation.js` từ chối ký tự phân tách nhiều địa chỉ email.
- `EmailVerification.jsx`, RegisterPage, LoginPage và AuthContext.login: nhập OTP/gửi lại/cooldown/lỗi, login 202 không xác thực phiên, tải lại có thể tiếp tục qua login. Thành công ở Register về login; thành công ở Login đăng nhập bằng thông tin đã nhập. `styles/pages.css` thêm xuống dòng cho email dài trong bước OTP.
- `package.json`: `mail:verify` kiểm tra SMTP không gửi thư/không kết nối DB; `test:ui:auth` chạy Chrome và Mongo tạm. `server/package.json` + lockfile thêm Nodemailer. Fixture test và script UI hiện có thêm mốc email đã xác thực; script đăng ký UI thực hiện OTP qua adapter kiểm thử, không intercept HTTP.

## Kiểm chứng

- `npm test`: đạt 132/132 (16 client, 116 server). OTP bao gồm đăng ký pending, mật khẩu sai không gửi thư, phiên trước xác thực, mã sai/hết hạn, khóa 5 lần thử, cooldown, gửi lại đồng thời, verify đồng thời chỉ một thành công, CSRF/Origin/IP, tài khoản khóa, Gmail thiếu/lỗi gửi/retry, chống ghi đè tài khoản pending và recovery xác thực email.
- `npm run lint`: đạt.
- `npm run build`: đạt.
- `npm run test:production`: đạt smoke static/API, deep link, chặn đường dẫn bí mật và cookie HTTPS.
- `npm run test:ui:auth`: đạt trên Chrome 1440px và 390px: đăng ký→OTP, cooldown, mã sai/lỗi, reload→tiếp tục login OTP→đăng nhập, reload giữ phiên; thêm tài khoản legacy và SMTP lỗi. Không có lỗi JavaScript trình duyệt hoặc tràn ngang. Chỉ dùng DB tạm và delivery adapter kiểm thử, chưa phải bằng chứng Gmail thật gửi thư.
- Ảnh bằng chứng thử nghiệm trong thư mục tạm `C:/Users/admin/AppData/Local/Temp/educonect-otp-ui-q3KFOW/`; đã xem ảnh OTP mobile. Lượt build/UI cuối sau khi chỉnh nút Quay lại và xuống dòng email dài đạt, ảnh ở `C:/Users/admin/AppData/Local/Temp/educonect-otp-ui-tikh4i/`. Nội dung chỉ là email fixture và không hiển thị mã OTP.
- `npm run mail:verify`: sau khi người dùng xác nhận đã sửa GMAIL_USER, đạt kết nối TLS và xác thực tài khoản với Gmail SMTP. Trước đó đã kiểm tra nhánh thiếu biến và sai định dạng. Không in địa chỉ gửi hoặc mật khẩu.
- Smoke tích hợp Gmail thật qua `node --input-type=module -`: dùng MongoMemoryServer mới và cấu hình Gmail từ `.env`; đăng ký bằng chính địa chỉ gửi để chỉ gửi một OTP thử tới tài khoản của người dùng. Gmail SMTP chấp nhận thư; register 202, `/me` trước xác thực 401, verify 200, login 200, verify lặp 400. Mã được giữ nội bộ bởi wrapper delivery để kiểm tra API, không đọc hộp thư và không in OTP, địa chỉ hay credentials. Đã đóng và xóa DB tạm; không ghi DB dự án. Việc thư hiển thị trong Hộp thư đến/Thư rác cần người dùng kiểm tra trong Gmail.
- `git diff --check`: đạt; có cảnh báo quy đổi LF/CRLF theo cấu hình Git Windows.
- Trong quá trình kiểm tra đã sửa locator nhãn có helper text và thu hẹp giới hạn IP chỉ vào nhánh OTP sau khi phát hiện workflow tạo nhiều phiên bị 429. Kết quả cuối cùng ở trên đều chạy lại sau sửa tương ứng.

## Bàn giao

Đã đồng bộ spec, architecture, modules/accounts, modules/security và symbol-index. Hướng dẫn tạo App Password và cấu hình đầy đủ nằm ở modules/accounts. Gmail local đã được cấu hình và kiểm tra SMTP/gửi OTP thành công. Khởi động lại tiến trình ứng dụng để nạp `.env` hiện tại, rồi đăng ký bằng email thật và nhập mã từ hộp thư. Trên hosting cần đưa hai biến vào môi trường triển khai rồi redeploy/restart. Không gửi App Password vào hội thoại. Nếu email cũ là địa chỉ giả thì không thể nhận OTP; không tự chuyển đổi dữ liệu hoặc bỏ qua xác thực.

Hoàn tất triển khai mã nguồn và kiểm chứng Gmail SMTP thực tế trong phạm vi yêu cầu; chưa deploy ra hosting hoặc kiểm tra hộp thư thay người dùng.
