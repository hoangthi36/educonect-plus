# UC8 · Phân quyền và xác minh

## 28/12/2026 · Xác thực email Client

Điều chỉnh hiện hành để thử deploy: OTP/email tạm tắt mặc định bằng `ENABLE_EMAIL_OTP=false`, bỏ Brevo API. Đăng ký tạo user chưa xác minh, pending=false; đăng nhập đúng mật khẩu bỏ pending/challenge cũ nếu tài khoản từng đăng ký dở. Không tự gán emailVerifiedAt, không bỏ qua mật khẩu, khóa tài khoản, quyền, CSRF hoặc guard phiên. Gmail SMTP được giữ lại nhưng không được nối khi cờ false; recovery trả 503 do chưa có delivery. Không cập nhật DB thật hoặc chạy migration. [Bàn giao](../sessions/2026-12-28-uc1-tat-otp.md).

Đoạn sau mô tả nhánh OTP được giữ lại để bật sau bằng `ENABLE_EMAIL_OTP=true`:

OTP chỉ thuộc đăng ký lần đầu. `authenticate` từ chối phiên có `registrationPending=true` với `401 REGISTRATION_INCOMPLETE`; Socket.IO dùng cùng guard. Login không gửi hoặc trả challenge OTP; tài khoản cũ giữ đăng nhập bằng email/mật khẩu. Đăng ký mới gán pending=true, xác thực hoặc khôi phục thành công đặt false; giá trị mặc định false giữ tương thích dữ liệu cũ. Không suy diễn mốc emailVerifiedAt cho tài khoản cũ. OTP lưu HMAC cùng challenge ngẫu nhiên, không xuất qua safeUser hoặc log; hạn 10 phút, 5 lần thử, resend 60 giây được kiểm tra nguyên tử trên MongoDB. CSRF/Origin và rate limit IP áp dụng cho đăng ký/xác thực/gửi lại. Logger che App Password Gmail; lỗi SMTP trả thông báo chung. [Vận hành và kiểm chứng](accounts.md#28122026--email-thật-và-otp-qua-gmail).

## 27/12/2026 · Log vận hành backend

`createApp` gắn log request trước JSON parser và middleware phiên để thấy cả JSON sai, request bị chặn và lỗi session store. Mỗi request có `X-Request-Id` do server tạo, dùng chung trong log bắt đầu/kết thúc và stack trace lỗi máy chủ. Response lỗi giữ nguyên nội dung an toàn, chỉ terminal nhận stack. Log HTTP bỏ query, body và headers; log Socket.IO không ghi payload chat hoặc session ID. Logger che MongoDB URI, mật khẩu URL HTTP và session secret cấu hình. Không đổi quyền, CSRF, schema hoặc dữ liệu nghiệp vụ. [Phiên kiểm chứng](../sessions/2026-12-27-backend-log.md).

**Phụ trách** — Thi. [Yêu cầu UC8](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — middleware/auth.js, security.js, User.js, RequireAuth.jsx. Đã có bảo vệ phiên và vai trò.

## Trách nhiệm và dữ liệu trao đổi

Bảo vệ tài nguyên theo vai trò và chủ sở hữu. Quản lý giấy tờ riêng, kết luận hồ sơ và hạn chế tài khoản.

## Trạng thái và tác động cần triển khai

Nháp → chờ duyệt mức 1 → cần bổ sung, từ chối hoặc đã xác minh mức 2. Nộp lại tạo lượt xét mới. Ghi người xét, thời gian, lý do và thông báo.

## Quy tắc bất biến

Duyệt từng tài liệu khác với duyệt toàn hồ sơ. Kiểm tra quyền khi đọc tệp. Admin cấp nội bộ. Không dùng persona demo cấp quyền.

## Trường hợp biên và nghiệm thu

Thử truy cập chéo, thay role trong request, xem giấy tờ từ liên kết cũ, duyệt phiên bản đã bị thay, khóa tài khoản khi phiên còn hiệu lực.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Kiểm tra quyền hiển thị trước giới hạn danh sách ở cả ba kênh. Khi đủ 4 vụ riêng biệt, khóa theo lý do cụ thể. Đảo kết luận phải tính lại quyền theo từng nguyên nhân. Kiểm tra cả dữ liệu đang lưu đệm.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Ràng buộc vai trò theo sự việc. Kiểm tra quyền từng evidenceId lúc gắn và lúc đọc. Tách quyền xét vụ việc và công bố phiên bản chính sách. Thử tài khoản kiêm hai vai trò.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)

## 18/12/2026 · [Phiên UC8](../sessions/2026-12-18-uc8-xac-minh.md)

Hồ sơ nộp theo phiên bản, ảnh chụp thông tin, trạng thái từng tệp và kết luận riêng, lịch sử và thông báo trong transaction. Tệp MongoDB riêng, kiểm tra chủ sở hữu và quyền verification khi tải. Bốn incident riêng khóa vai trò gia sư, đảo kết luận theo revision.

Còn mở — Chưa có nguồn incident UC10, chính sách chờ duyệt, cấp quyền nội bộ, quét mã độc và vòng đời tệp rời. Chưa duyệt giấy tờ thật.

## 18/12/2026 · [Phiên UC8](../sessions/2026-12-18-uc8-khoa-tai-khoan.md)

Admin có quyền accounts tra cứu chính xác theo mã, tên hoặc email. Khóa/mở Client có lý do và version. Ghi accountDecisions, tăng sessionVersion, giữ lý do khóa gia sư do incident. Không thể xử lý Admin.

Còn mở — Cần cấp quyền accounts, tokens, verification qua quản trị nội bộ. Chưa có phân trang lịch sử hoặc bộ lọc nâng cao.


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Đề xuất định dạng ảnh JPG/PNG, CCCD hai mặt, CV PDF. Kiểm tra kiểu dữ liệu thực, kích thước, quyền sở hữu và phiên bản trên server. Xử lý lỗi từng tệp, không làm mất các tệp đã nộp. Chỉ chủ hồ sơ và người xét được cấp quyền đọc bản gốc qua API riêng. Không đưa CCCD, CV hoặc URL gốc vào hồ sơ công khai. Chỉ phát hành bản ảnh đại diện đã duyệt. Kiểm tra liên hệ lộ trong ảnh trước khi công khai. Khi chưa có quét tệp ghi rõ hạn chế.

Thiếu một mục bắt buộc thì chặn nộp ở cả UI và server. Đề xuất với tài khoản cũ thiếu tài liệu hoặc đổi mục bắt buộc, yêu cầu bổ sung trước khi mở hoạt động mới, bảo toàn lịch sử, liên lạc đã cấp hợp lệ, số dư và khả năng xử lý khoản giữ. Không hồi tố xóa phê duyệt. Giấy tờ tùy chọn chờ duyệt không hạ cấp hồ sơ. Kiểm tra tài khoản đa vai trò và URL trực tiếp.

## [19/12 · Điều hướng theo phiên](../sessions/2026-12-19-uc1-client.md)

Khách giữ trang chủ, phụ huynh vào tìm kiếm, gia sư vào nhu cầu. Menu desktop/mobile, sidebar và dữ liệu riêng gắn id và role. Đổi phiên báo tab khác đọc lại. Admin tách ở bước 7. Kiểm tra đổi vai trò và Back trong vòng tích hợp.

## [19/12 · Hồ sơ gia sư](../sessions/2026-12-19-uc8-tai-lieu.md)

Đăng ký rồi xác thực phiên để lưu nháp chân dung, hai mặt CCCD, CV. Bắt buộc đủ bộ mới gửi, tách chứng chỉ. Nhận xử lý độc quyền trước khi đọc bản gốc. Chỉ công khai bản thu nhỏ sau kiểm tra thủ công. Giữ quyết định cũ, yêu cầu bảng giá và khu vực khi nhận kết nối mới. Chưa quét malware, chưa kiểm camera thiết bị thật, hồ sơ cũ chưa hồi tố.

## [19/12 · Quản trị theo quyền](../sessions/2026-12-19-admin-van-hanh.md)

Tách đăng nhập và layout Admin. Thêm dashboard tài chính theo tháng Việt Nam, tài khoản hai vai trò, khóa/xóa mềm/khôi phục có chặn, duyệt hồ sơ, CRUD bài, tra cứu kết nối, phiếu hỗ trợ, FAQ, kiểm tra sổ, nhật ký. Có cấu hình lý do theo phiên bản. Tiếp nhận vụ từ kết nối, chứng cứ riêng, giải trình, quyết định, đảo và bồi hoàn tách bước thực thi. Chưa có nguồn đảo tiền, email, OCR hoặc quét mã độc. Chưa hoàn thiện nhiều mục trong một vụ, ảnh hưởng K/D/C và worker điểm, vụ từ bài/hồ sơ, danh sách phức tạp và mọi thao tác trên mobile. Không kích hoạt chính sách mẫu.

## [19/12 · Kiểm thử tích hợp giao diện](../sessions/2026-12-19-ui-e2e.md)

Chrome tách phiên trên DB replica set tạm, đăng ký hai vai trò Client, duyệt bằng Admin, tạo nhu cầu, gửi hai chiều, đóng và xác nhận, kết thúc, phiếu cuối, logout và chuyển vai trò. Kết quả ví khả dụng/giữ/dùng 2/0/0 → 1/1/0 → 2/0/0 → 1/1/0 → 1/0/1. Một lớp đã nghỉ, một phiếu cuối, năm dòng sổ tính cả mua trong test. Chưa chạy Atlas, deploy, WSS production, Vite proxy thực, camera thật, mất ACK có chủ đích, đo tải, mọi biến thể Admin hay kiểm ảnh bằng mắt. Admin còn thiếu thống kê/hiệu ứng UC10 chi tiết và gộp từng phần. API hồ sơ/bài đã bổ sung sau phiên Admin.

## [20/12 · UC10 · Chứng cứ tin nhắn và phân loại Khác](../sessions/2026-12-20-uc10-tin-nhan.md)

Tiếp tục phần đang dở ngày 19/12. Người trong cặp chọn tin văn bản làm bằng chứng riêng. Chỉ người xét đúng vụ được tải qua nhánh xét phản ánh. Quyền refunds có đường tải riêng trên đơn bồi hoàn. Khi phân loại Khác, lưu mã gốc, tra chính sách theo vai trò và ngày xảy ra. Chưa có chính sách hiệu lực thì mức 0. Chưa triển khai nhóm sự việc và xem trước tác động ở bước này.

## [20/12 · Admin · Đối chiếu tài khoản và khôi phục bài](../sessions/2026-12-20-admin-kiem-soat.md)

Thẻ tổng tài khoản mở danh sách Client duy nhất theo quyền. Hàng chờ gồm cả tài liệu phụ và cập nhật số sau thao tác. Xóa theo vai trò kiểm tra cả bồi hoàn đang xử lý. Khôi phục đúng trạng thái bài trước khi xóa mềm, giữ mốc công khai. Cần chạy lại Vite có kiểm tra trung gian. Hàng chờ chưa có nguồn đảo tiền.

## [20/12 · UC10 · Xem trước và gộp sự việc](../sessions/2026-12-20-uc10-tac-dong.md)

Admin kết luận theo mục, gộp vào vụ có cùng tài khoản và vai trò hoặc tách vụ. Giữ mốc quyết định cũ, lấy mức cao nhất còn căn cứ theo từng sự việc, xử lý đảo trong giao dịch. Preview K, D, C chỉ để đối chiếu. Chỉ vụ có chính sách hợp lệ mới vào bộ đếm khóa gia sư. Bồi hoàn kiểm tra bút toán gốc. Chưa bật hệ số điểm công khai. Chưa có worker xếp hạng, chưa xử lý hồi tố dữ liệu cũ.

## [20/12 · UC2 · Mất ACK, xét duyệt và phiên nhiều tab](../sessions/2026-12-20-uc2-ack.md)

Ngắt đường truyền sau khi MongoDB commit, trước ACK, gửi lại cùng requestId và kiểm tra cả hai cửa sổ. Chặn vào phòng và phát tin cho phiên sai quyền. Giữ kết quả mới nhất khi đổi phòng, đăng xuất hoặc đổi vai trò. Phân biệt nhận xử lý với ghi quyết định, xác nhận HTTP và trạng thái verified trước khi thử kết nối. Giữ nguyên điều kiện cấp quyền và CSRF, không đổi schema. Chưa kiểm nhiều instance, WSS production, tải cao, quét malware hay outbox khi tiến trình dừng đột ngột.

## [20/12 · UC8, UC9 và UC10 · Giải trình khi bị khóa vai trò](../sessions/2026-12-20-uc8-giai-trinh.md)

Khi đủ bốn vụ, khóa vai trò gia sư. Vẫn cho đọc thông báo, sổ riêng và vụ của mình, bổ sung chứng cứ, khiếu nại, gửi phiếu hỗ trợ và chuyển sang vai trò còn hiệu lực. Khóa toàn tài khoản vẫn chặn mọi quyền này. Không mở quyền mua, xác nhận hoàn, đăng bài, nhắn tin hoặc kết nối. Admin giới hạn mở mục đầu tiên được cấp. Phản hồi và hoàn tất phiếu ghi notification cùng transaction theo người và vai trò. Không đổi công thức hay tự cộng Token. Chưa cấu hình chat hỗ trợ, hotline, email ngoài hệ thống. Cần kiểm thử tải lớn và các thiết bị thật.

## Tích hợp ngày 20/12/2026

Hai API xét duyệt hồ sơ chính gọi cùng dịch vụ verificationReview. Kiểm tra phiên bản và người nhận việc, xét từng tệp gồm ảnh chân dung, hai mặt CCCD và CV. Hồ sơ đạt phải có portraitChecked. Người duyệt mất quyền tải tài liệu sau khi trả việc hoặc hoàn tất xét duyệt. Chỉ ảnh công khai đã xử lý dùng cho tìm kiếm. Hồ sơ bổ sung vẫn xử lý riêng.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md).
