# 20/12/2026 · Admin · Chống tạo trùng và bàn giao

- Codex · LIÊN TỤC · Tách thao tác tạo bài theo chủ, FAQ và bản nháp mã phản ánh. Dùng requestId giữ suốt một lần mở form và ghi adminCreationRequests cùng bản ghi nghiệp vụ và adminAudit trong một transaction. Lưu mã tham chiếu và dấu kiểm nội dung, không sao chép biểu mẫu hoặc mật khẩu. Gửi lại cùng khóa trả đúng id đã ghi, khác nội dung báo xung đột. Không tự cấp quyền công bố hay kích hoạt chính sách.
- File và hàm · server/src/routes/operations.js · claimAdminCreation, operations. routes/moderation.js · changePolicy. routes/posts.js · createPost nhận thêm id do máy chủ cấp, đường Client vẫn tự sinh. POST /api/admin/{posts,faq,report-policies}/new/manage cần requestId, action, reason và các trường tương ứng. Quyền posts, support hoặc policies. Thiếu mã 400, thiếu quyền 403, thay nội dung với khóa cũ hoặc xung đột đồng thời 409. Lặp sau commit nhận id và repeat. client/src/layouts/AdminLayout.jsx · Manage.save, features/Reports.jsx · CaseForm.submit giữ khóa đến lúc thành công. pages/SupportPage.jsx · SupportPage tách đoạn trả lời. server/test/workflow.test.js kiểm song song, transaction lỗi, thử lại. server/scripts/ui.mjs kiểm theo giao diện.
- Kiểm tra · npm test 39/39 (1 client, 38 server), npm run lint, npm run build, npm run test:production, git diff --check đạt. npm run test:ui và npm run test:ui -- --vite trên Chrome headless 390/1440px đạt sau khi tách câu trả lời FAQ thành đoạn riêng và kiểm tra trong mục mở. Kiểm chứng tạo nháp, công bố, ẩn, tạo bài đúng chủ, chính sách nháp chưa kích hoạt, ba khóa riêng, gửi lại không trùng nhật ký. Không gửi tiền thật. Vite đôi lúc ghi ECONNABORTED/ECONNRESET khi điều hướng hoặc đóng phiên, các ca sau đó chạy hết.
- Đồng bộ admin posts reviews support và symbol-index. Chưa đặt hạn xóa khóa. Client tích hợp riêng phải truyền requestId khi tạo ở ba API trên. Còn các giới hạn hạ tầng và quyết định ở phần bàn giao.
- Tiếp theo · Giữ local để nhóm kiểm tra, chưa commit, push hoặc deploy. Không chờ ACCEPT.

## Bàn giao kiểm thử UI thật và realtime

Các bước dưới đây chạy trên MongoDB cô lập. Giữ .env đang dùng với Atlas nguyên trạng. Không dùng tài khoản, ảnh giấy tờ hoặc giao dịch tiền thật để kiểm tra.

### Chạy lại

- Tại root trên máy có Node 22, Chrome và các dependency npm, chạy `npm run build`, `npm test`, `npm run lint`, `npm run test:production`, `npm run test:ui` và `npm run test:ui -- --vite`. Hai lệnh cuối tự mở Express và Chrome trên loopback với replica set tạm mới. Script không kết nối Atlas, không thay API, không giữ mật khẩu. Trên máy này ổ C còn ít dung lượng. Xem [cách đặt TEMP ở D và danh sách tệp gốc](2026-12-19-ui-e2e.md).
- Để tự thao tác, dùng môi trường dev trỏ đến MongoDB replica set riêng với MONGODB_URI, SESSION_SECRET ít nhất 32 ký tự, NODE_ENV=development, PORT=3000, APP_ORIGIN=http://127.0.0.1:5173. Chạy `npm run dev` ở root. Mở từng vai trò trong profile trình duyệt riêng. Các đường dẫn sau dùng gốc http://127.0.0.1:5173.
- Khách mở /, /tutors, /posts và /support. /demo trả màn hình 404. Tạo hai tài khoản bằng email thử khác nhau, mật khẩu 12–128 ký tự qua /register?role=parent và /register?role=tutor, đăng nhập tại /login.
- Admin mới chỉ trên DB dev riêng. Đặt ADMIN_EMAIL, ADMIN_PASSWORD và ADMIN_PERMISSIONS trong môi trường cục bộ trước khi chạy `npm run seed:admin`. CLI giữ nguyên tài khoản đã tồn tại. Dùng support để thử quyền tối thiểu. Để kiểm thử đầy đủ bằng tài khoản nội bộ riêng dùng dashboard,accounts,verification,posts,connections,tokens,cases,refunds,policies,ranking,support,audit. Đăng nhập /admin/login. Kiểm tra /admin, /admin/clients, /admin/parents, /admin/tutors, /admin/verifications, /admin/posts, /admin/connections, /admin/teaching, /admin/payments, /admin/ledger, /admin/cases, /admin/refunds, /admin/report-policies, /admin/ranking, /admin/support, /admin/faq và /admin/audit.

### Kịch bản và dữ liệu

1. Gia sư mở /tutor/dashboard, lưu nháp ảnh chân dung, hai mặt CCCD bằng JPG/PNG và CV PDF, tối đa 3 MB/tệp. Tải lại, thử thiếu tệp rồi nộp đủ. Admin nhận xử lý, chọn Đang xử lý, kiểm tra 4 mục, đánh dấu kiểm ảnh và kết luận. Chờ đúng thông báo ghi quyết định. Gia sư lưu khu vực, môn, lớp, học phí và phút tại /account/profile. Không công khai bản gốc.
2. Phụ huynh đăng nhu cầu tại /posts và xem tại /posts?mine=1. Gia sư gửi từ bài. Hai bên mở /connections. Tài khoản mới có 0 Token. Luồng đủ số dư dùng test:ui, đối soát nội bộ trong DB test với một đơn 300.000 đồng để có 2 Token. Gửi chưa giữ, đồng ý giữ 1, đóng trả 1. Làm chiều ngược từ /tutors qua chi tiết gia sư, đồng ý, thử gửi Zalo trước xác nhận, gửi hai chiều, thử mất mạng rồi tải lại. Gia sư đề xuất, phụ huynh xác nhận học, xem sổ /tutor/credits.
3. Chọn tin làm chứng cứ, phản ánh, kiểm tra /support. Admin kiểm tra từng mục và xem trước ảnh hưởng. Hai bên xác nhận bồi hoàn, Admin duyệt rồi thực thi riêng. Kết quả ví 2 khả dụng, 0 giữ, 1 từng dùng, 1 hoàn. Sáu bút toán tính từ mua, một consume và một refund. Doanh thu mua gói vẫn 300.000 đồng trong test. Phụ huynh kết thúc ở /parent/dashboard, chọn chưa có buổi học và gửi phiếu cuối. Gia sư xem lớp đã nghỉ. Đổi vai trò rồi đăng xuất ở phiên nhiều tab.
4. Kiểm tra bộ lọc khóa trong /admin/ranking, chưa có điểm, không hiển thị sao giả. Thử gia sư bị khóa tới /connections và /support, gửi khiếu nại, theo dõi phiếu, chuyển vai trò đã có. Admin chỉ có support được xử lý phiếu và FAQ, bị chặn ở thanh toán. Thử FAQ từ nháp đến công bố, ẩn, bài do Admin đăng cho phụ huynh và bản nháp mã mới. Không kích hoạt chính sách thử.

### Đối chiếu thay đổi

- [Kiểm kê và gỡ demo](2026-12-18-uc1-go-demo.md), [tệp và hàm ngày 19/12](2026-12-19-ui-e2e.md), [symbol-index](../symbol-index.md).
- [Chứng cứ và phân loại](2026-12-20-uc10-tin-nhan.md), [tài khoản và khôi phục bài](2026-12-20-admin-kiem-soat.md), [gộp sự việc, xem trước](2026-12-20-uc10-tac-dong.md), [bồi hoàn](2026-12-20-uc5-boi-hoan.md).
- [Socket, hồ sơ, đăng nhập và nhiều tab](2026-12-20-uc2-ack.md), [giải trình và hỗ trợ](2026-12-20-uc8-giai-trinh.md), [uy tín](2026-12-20-admin-uy-tin.md). Mỗi phiên ghi tệp, hàm và các giới hạn tại thời điểm kiểm thử.
- Không sửa kem-ban-demo, không reset Git, không ghi Atlas, không chạy thanh toán thật, không commit, push hoặc deploy.

### Phần chưa có bằng chứng hoặc còn phụ thuộc

- Chrome headless kiểm tra tương tác, DOM và tràn ngang tại 390/1440px. Chưa kiểm ảnh bằng mắt, camera thật, mọi tổ hợp thiết bị, quyền, bộ lọc và modal Admin. Danh sách Admin dùng chi tiết mở rộng tại dòng. Chưa hoàn tất panel riêng toàn màn hình trên điện thoại.
- Chưa chạy Atlas, WSS production, dịch vụ nhiều instance, kiểm tải hoặc kiểm chứng phát lại sau khi tiến trình dừng đột ngột. Entrypoint REST hiện tại trên Vercel chưa gắn Socket.IO. Cần dịch vụ Node chạy liên tục hỗ trợ Upgrade cho /socket.io và dùng chung kho phiên. Chưa có adapter liên tiến trình hoặc outbox bền.
- Chưa có đối soát ngân hàng/đảo tiền, nguồn gửi email, chat/hotline ngoài hệ thống, quét malware, OCR ảnh bài công khai hay tìm theo khoảng cách GPS. Bài hiện chỉ nhận văn bản. Luồng duyệt CCCD/CV là kiểm tra thủ công.
- Chờ quyết định mục 4 của spec về học lại, thời gian giữ Token, nguồn đối soát và các hệ số, ngưỡng, chu kỳ UC10 v2. Chưa bật tổng hợp điểm, nhắc định kỳ tự động, công bố đánh giá từ phiếu cuối hay hồi tố dữ liệu cũ. Không suy diễn điểm khi chưa có dữ liệu.
