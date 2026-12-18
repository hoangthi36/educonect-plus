# UC2 · Trao đổi và kết nối

**Phụ trách** — Thi. [Yêu cầu UC2](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — DemoStore.jsx, demoReducer.js và DemoChatPanel.jsx chỉ mô phỏng.

## Trách nhiệm và dữ liệu trao đổi

Quản lý cặp, chat, đề xuất và quyền chia sẻ. Gọi UC5 khi cần biến động Token và UC6 khi xác nhận.

## Trạng thái và tác động cần triển khai

Chờ → từ chối hoặc trao đổi → chờ xác nhận → đã xác nhận. Trước xác nhận, đóng trao đổi trả khoản giữ. Sửa đề xuất thay phiên bản, quay lại trao đổi.

## Quy tắc bất biến

Mỗi kết nối chỉ giữ một Token của gia sư. Chỉ người nhận được duyệt đề xuất hiện hành. Lọc cả nội dung đề xuất trước xác nhận, khóa file phía server.

## Trường hợp biên và nghiệm thu

Gửi chéo hai yêu cầu cùng cặp, duyệt sau khi đóng, bấm lặp, hết Token, mạng mất sau commit. Kiểm tra hai chiều và thử đồng thời đóng với xác nhận, chỉ một kết quả có hiệu lực.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## 18/12/2026 · [Phiên UC2](../sessions/2026-12-18-uc2-hai-chieu.md)

Hai bên gửi, chỉ người nhận đồng ý hoặc từ chối. Cặp có một kết nối mở. Chat lưu MongoDB, đồng bộ theo sequence 2,5 giây. Trước xác nhận chỉ text và regex, lọc cả đề xuất. Xác nhận đúng phiên bản dùng hold, tạo teachingRecords, báo UC10 trong transaction. Sau đó mở liên hệ tự nguyện, JPG, PNG, PDF riêng theo cặp. Demo chuyển sang hai chiều và bỏ báo hỏng lần hai.

Còn mở — Chưa có nguồn bài UC7, dùng mã phụ huynh và danh sách đã duyệt. Chờ chính sách pending/học lại. Tạm giới hạn đường mở mới ở quyền đã xác minh. Polling, chưa có push tức thời. Chưa quét tệp.

## 18/12/2026 · [Phiên UC2](../sessions/2026-12-18-uc2-ma-rieng.md)

Mã chống gửi lặp nằm trong connectionRequests và messageRequests. Mã kết nối và tin nhắn công khai trong cặp dùng UUID máy chủ. Trả lại kết quả cũ khi retry. Phân biệt lớp đã nghỉ và khoản giữ trong phòng chat.

Còn mở — Cần thống nhất thời hạn lưu khóa và chỉ mục cho lịch sử dài.


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

## UC2 · Hợp đồng realtime bắt buộc từ 18/12/2026

Theo bàn giao, hai chiều, UUID máy chủ, connectionRequests, messageRequests, sequence, giao dịch UC5/6/10 đã có. Cần đối chiếu mã tại máy trước khi sửa. Thay vòng lấy tin 2,5 giây bằng Socket.IO 4.x qua WebSocket. Đặt transports: ['websocket'] ở cả hai đầu. Không setInterval tải tin, Engine.IO long-polling hoặc tự quay về polling khi lỗi. Khi mạng chặn WebSocket, báo mất kết nối và cho kết nối lại.

### Luồng truyền

1. Sau khi xác nhận phiên thật, khởi tạo một socket cho phiên và vai trò đang hoạt động. Xác thực cookie phiên trên handshake, kiểm tra Origin theo allowlist và quyền hiện thời. Máy chủ xác định danh tính, không tin userId, role hoặc room do client khai báo. Thu hồi listener, phòng, kết nối và cache khi logout, đổi vai trò, hết phiên hoặc bị khóa. Kiểm tra lại quyền từng thao tác và thu hồi quyền nhận sự kiện khi trạng thái thay đổi.
2. Client yêu cầu connection:join với connectionId và afterSequence. Server kiểm tra cặp, trạng thái và tư cách thành viên trước khi join room. Đăng ký nhận tin trước rồi tải lịch sử đến mốc sequence đã chốt. Hợp nhất sự kiện đến trong lúc tải theo UUID, xếp theo sequence liên tục. Phân trang lịch sử qua REST khi mở phòng hoặc cuộn lên.
3. message:send mang connectionId, requestId và text. Server kiểm tra hạn mức, quyền, quy tắc UC2 và mã lặp, dùng chung nghiệp vụ với đường HTTP cũ. Cùng mã khác payload phải báo xung đột. Lưu MongoDB trước khi ACK và phát message:created cho thành viên được phép. Trả UUID, sequence và thời gian máy chủ. Không gửi song song một thao tác bằng cả HTTP và socket.
4. Các lệnh yêu cầu, đồng ý, đóng, đề xuất, xác nhận và upload riêng có thể giữ REST hiện hành. Sau commit, phát connection:changed, proposal:changed, teaching:changed và token:changed tới đúng người. Số dư chỉ tới gia sư sở hữu. Không phát dữ liệu liên hệ chưa được cho phép. Khi cần đảm bảo phát sau lỗi tiến trình, ghi sự kiện bền trong cùng transaction, phát lại có chống trùng.
5. Khi mất ACK, thử lại cùng requestId. Ràng buộc duy nhất theo người gửi, kết nối và requestId, cùng chỉ mục duy nhất (connectionId, sequence). Khi thiếu sequence hoặc reconnect, join lại, lấy phần thiếu từ sequence liên tục cuối, khử trùng và nạp lại trạng thái quyền. UI hiện đang gửi/đã gửi/lỗi/thử lại. Không đánh dấu đã đọc hoặc đã nhận chỉ vì máy chủ ACK.
6. Trước xác nhận chỉ cho phép văn bản đã lọc cả trong đề xuất. Sau xác nhận cho chia sẻ liên hệ tự nguyện và JPG, PNG, PDF qua đường tệp riêng đã xác thực. Socket chỉ phát tham chiếu. Kiểm tra quyền tải xuống từng lần. Tách kênh bằng chứng và hồ sơ khỏi chat.

### Bằng chứng nghiệm thu

Hai trình duyệt đăng nhập khác tài khoản. DevTools Network có WebSocket kết nối thành công và sự kiện Socket.IO. Trong 30 giây rảnh và khi chat không có vòng GET tin hoặc transport=polling. Phân biệt heartbeat với polling. Thử nhắn hai chiều, gửi chéo, khóa file, đổi phiên bản, mất ACK, rớt mạng, tải lại, đổi vai trò, tab thứ hai, người ngoài cặp, gỡ quyền, đóng đồng thời xác nhận. Kiểm tra không mất hoặc nhân đôi tin, lớp và bút toán. Ghi log đã lược dữ liệu riêng vào session.

## [18/12 · Gỡ nguồn minh họa](../sessions/2026-12-18-uc1-go-demo.md)

App bỏ /demo và DemoProvider. Bỏ features/demo (store, persona, reducer, test, panel, chat, kịch bản, Token), DemoPage, FixtureNotice, publicData, filterTutors và test. Giữ danh mục subjects, chuyển CSS chat sang pair-chat. Bản sao 14 file đã so hash ở thư mục tạm ngoài repo. Không đổi DB. Chờ API danh mục và bài thật.
