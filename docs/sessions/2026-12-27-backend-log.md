# 27/12/2026 · Log backend tại terminal

- Phụ trách: Codex; chế độ tuần tự, phạm vi yêu cầu bổ sung log vận hành backend.
- Hiện trạng: entry chỉ in listening; middleware lỗi chỉ in thông báo chung, không có stack/endpoint; một số lỗi realtime bị bắt rồi chỉ trả ACK hoặc bỏ qua.
- Kết quả: log khởi động theo bước; request bắt đầu, hoàn tất hoặc ngắt với requestId/status/thời gian; stack lỗi máy chủ; lỗi session store/MongoDB/Socket.IO. Response lỗi giữ nguyên; thêm header X-Request-Id để đối chiếu trong Network.
- File thêm: server/src/utils/logger.js, server/src/middleware/requestLogger.js, server/test/logging.test.js. File sửa: server/src/app.js, server/src/middleware/errorHandler.js, server/src/server.js, server/src/realtime.js. Hàm mới và hợp đồng được ghi tại docs/symbol-index.md; không xóa endpoint/hàm công khai.
- Không đổi schema, dữ liệu, quyền, CSRF, logic thanh toán hoặc chat. Bảo toàn thay đổi local/staged có sẵn; không commit/push/deploy. Không dùng DB dự án để kiểm chứng.
- Không log query/body/headers/payload chat. Che URI MongoDB, thông tin xác thực trong URL HTTP và session secret cấu hình. Stack có đường dẫn mã nguồn để xác định file và dòng lỗi.

## Kiểm chứng thực tế

- `node --test server/test/logging.test.js server/test/vercelHandler.test.js`: 12/12 đạt. Gồm request ID, status/duration, JSON lỗi, 404, lỗi 500/503 an toàn, HttpError 403/503, abort chỉ ghi một lần và che secrets trong stack.
- `npx eslint server/src/utils/logger.js server/src/middleware/requestLogger.js server/src/middleware/errorHandler.js server/src/app.js server/src/server.js server/src/realtime.js server/test/logging.test.js`: đạt.
- `npm run lint`: đạt toàn dự án.
- `npm run test --workspace @educonect/server`: 74/74 đạt trên MongoDB tạm.
- Smoke qua `node --input-type=module -`: tạo MongoMemoryServer, chạy entry server thật bằng child process với env fixture, GET /api/health xác nhận 200 + X-Request-Id; chạy server thứ hai cùng cổng xác nhận exit 1, stage HTTP listen và EADDRINUSE trong stack; kiểm tra không lộ secret/query fixture. Đạt; dừng các process và MongoDB tạm sau kiểm tra.
- `git diff --check`: đạt, chỉ có cảnh báo chuyển LF sang CRLF của Git trên Windows.
- Không chạy UI/build vì thay đổi chỉ thuộc backend logging. Chưa xác minh WSS/Atlas/production hoặc tái hiện lỗi nghiệp vụ cụ thể trên tài khoản dự án.

Đã cập nhật architecture, modules/security và symbol-index. Khởi động lại `npm run dev`, tái hiện thao tác đang lỗi rồi xem dòng ERROR và requestId tương ứng. Hoàn tất phạm vi log backend; chờ phản hồi về lỗi thực tế nếu cần xử lý nghiệp vụ tiếp theo.
