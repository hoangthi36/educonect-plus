# 30/12/2026 · UC2 · Thông báo tin nhắn trên chuông

- Phụ trách: Codex. Chế độ liên tục theo yêu cầu kiểm tra và bổ sung nếu thiếu. Giữ tất cả thay đổi local trước đó.
- Hiện trạng đã xác minh: sendMessage lưu/phát message:created cho phòng chat nhưng chưa tạo notification. Chuông mới có các thông báo yêu cầu, đồng ý, đề xuất, xác nhận và hệ thống.
- Kết quả: tin văn bản và tệp mới gửi thành công tạo một thông báo cho đúng phía nhận. Online nhận notification:changed dù ở trang khác, offline vẫn có bản ghi để đọc lại. Bấm chuông mở đúng hội thoại và đánh dấu riêng thông báo đã đọc.

## Source và dữ liệu

- server/src/services/connections.js sendMessage: thêm notify(message:<messageId>,recipientId,messageReceived,connectionId,session,recipientRole) trong giao dịch hiện có. Người nhận và vai trò lấy từ kết nối đã xác thực, không nhận từ client. Nhánh replay giữ nguyên nên không lặp thông báo. Lưu thất bại rollback messages, messageRequests, chatFiles, messageCount và events cùng nhau.
- client/src/components/NotificationBell.jsx: thêm nhãn Bạn có tin nhắn mới và destination /connections?id=<connectionId>. client/src/utils/teachingForm.js: cùng nhãn cho danh sách thông báo hệ thống hiện có.
- Không trả văn bản tin, tên tệp, liên hệ hoặc byte ảnh/PDF trong chuông. API notifications tiếp tục lọc chủ/vai trò, cursor và quyền đọc hiện hành. Không đổi read receipt của chat, route, API, Token hoặc điều kiện gửi/tải tệp.
- Không backfill thông báo lịch sử. Mỗi tin mới là một thông báo, kể cả bên nhận đang mở hội thoại; không tự đánh dấu đã đọc vì ACK/socket nhận được.
- Test mở rộng server/test/connections.test.js và server/test/reportsAndChat.test.js. Thêm script browser server/scripts/message-notifications-ui.mjs để chạy lại luồng thật.
- Lint cũng quét hai script tạm trong uploads/.test-tmp của phiên trước; đã thêm khai báo browser/Node globals vào đúng hai file tạm, không thay config ESLint hoặc source sản phẩm để bỏ qua lỗi.

## Kiểm chứng

- node --test --test-concurrency=1 server/test/connections.test.js server/test/reportsAndChat.test.js server/test/paymentSandbox.test.js: **17/17**. Kiểm cả hai chiều, không gửi cho chính mình/sai vai trò, đọc sau ngoại tuyến, retry không lặp, text không lộ trong chuông, ảnh/PDF, người ngoài không đọc được, tin bị chặn không tạo thông báo và lỗi ghi notification rollback toàn giao dịch. Log uploads/.test-tmp/message-notifications-tests.log.
- node --test --test-name-pattern 'UC2|UC6' server/test/workflow.test.js: **4/4** hồi quy kết nối/lớp/Token; log uploads/.test-tmp/message-notifications-workflow.log.
- npm run test --workspace @educonect/client: **20/20**; log uploads/.test-tmp/message-notifications-client-tests.log.
- npm run lint, npm run build, git diff --check: qua. Log message-notifications-lint.log và message-notifications-build.log trong uploads/.test-tmp.
- node server/scripts/message-notifications-ui.mjs: **6/6** kịch bản, không pageerror; Chrome, API và Socket.IO thật, MongoMemoryReplSet riêng. Người nhận ở Hỗ trợ thấy chuông tăng realtime; sender không nhận; retry HTTP của tin socket không lặp; click mở đúng phòng và xóa badge; chiều ngược khi người nhận đang chat vẫn báo; offline nhận lại trên mobile 375px; ba tin có đúng ba thông báo, ví Token giữ nguyên.
- Ảnh và results.json: uploads/.test-tmp/message-notifications-ui-zvVtrT/, gồm tutor-bell-desktop.png, parent-bell-desktop.png, parent-bell-mobile-after-offline.png, parent-mobile-conversation.png. Đã xem trực tiếp ảnh chuông mobile. Mọi tài khoản/nội dung là fixture test, không ghi DB vận hành.
- E2E lần đầu chọn nội dung trùng giữa sidebar preview và hội thoại; sửa selector giới hạn .chat-message rồi chạy lại toàn bộ script thành công. Không thay hành vi sản phẩm để làm test qua.

Đã đồng bộ spec, architecture, modules/connections và symbol-index. Không cần dịch vụ push ngoài hệ thống hoặc quyền thông báo trình duyệt cho chuông trong web. Chưa kiểm tra Safari/thiết bị vật lý hoặc độ trễ trên hosting nhiều instance; không thay hạ tầng realtime hiện có. Hoàn thành source local, chưa commit/push/deploy và không gửi tin thật cho người dùng.
