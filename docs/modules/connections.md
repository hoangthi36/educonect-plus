# UC2 · Trao đổi và kết nối

## Cập nhật 27/12/2026 · Một nguồn bài đăng

Client chỉ gửi yêu cầu từ `PostFeedPage` qua POST `/api/posts/:id/connect` với version/requestId. `sendRequest` kiểm tra một định dạng bài authorId/authorRole, published và deletedAt:null trong transaction. Yêu cầu mới ghi sourcePostId; body postId/postVersion và receipt postId cũ vẫn được đọc tương thích sau khi chuyển bài tại chỗ. Không sửa/xóa kết nối, biên nhận hoặc sổ Token đã có; Admin vẫn hiển thị được mã bài nguồn của kết nối cũ. Gửi yêu cầu không giữ Token. Xem [phiên thống nhất UC7](../sessions/2026-12-27-uc7-thong-nhat.md); phần tích hợp 20/12 bên dưới là lịch sử trước khi thống nhất.

**Phụ trách** — Thi. [Yêu cầu UC2](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — DemoStore.jsx, demoReducer.js và DemoChatPanel.jsx chỉ mô phỏng.

## Trách nhiệm và dữ liệu trao đổi

Quản lý cặp, chat, đề xuất và quyền chia sẻ. Gọi UC5 khi cần biến động Token và UC6 khi xác nhận.

## Trạng thái và tác động cần triển khai

Chờ → từ chối hoặc trao đổi → chờ xác nhận → đã xác nhận. Trước xác nhận, đóng trao đổi trả khoản giữ. Sửa đề xuất thay phiên bản, quay lại trao đổi.

## Quy tắc bất biến

30/12/2026 · Tin văn bản và tệp mới lưu thành công đồng thời tạo notifications cho phía nhận đúng vai trò. Khóa message:<messageId> và nhánh messageRequests hiện có bảo đảm retry không lặp. notification:changed phát sau commit tới phòng người nhận, không phụ thuộc việc đang mở chat; offline đọc lại DB khi vào app. Chuông hiện Bạn có tin nhắn mới, bấm mở /connections?id=<connectionId> và đánh dấu riêng thông báo đã đọc. Không đưa nội dung văn bản, liên hệ hoặc byte tệp vào payload chuông; không đổi read receipt của chat hay quy tắc Token. Lưu notification lỗi thì rollback cả tin/receipt/sequence, không phát sự kiện. Không tạo bù thông báo cho tin cũ. [Kiểm chứng](../sessions/2026-12-30-uc2-chuong-tin-nhan.md).

26/12/2026: Có thể cấp số dư kiểm thử bằng VietQR sandbox UC4. Việc thanh toán không tự đồng ý yêu cầu đang chờ. Người nhận quay lại **Tin nhắn → Đồng ý trao đổi**; UC2 kiểm tra quyền và giữ 1 Token rồi mở chat theo logic hiện có. Thất bại do thiếu Token giữ nguyên yêu cầu/version để thử lại sau nạp. Namespace mặc định nhận Admin cho thông báo, nhưng `roomAccess` kiểm tra vai trò Client trước khi vào phòng chat. Chuông lấy bù thông báo theo lịch riêng, không polling lịch sử chat. [Biên bản](../sessions/2026-12-26-uc4-sandbox-thong-bao.md).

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

## [19/12 · Bài đăng và kết nối hai chiều](../sessions/2026-12-19-uc7-bang-tin.md)

Bài văn bản gắn tác giả và vai trò, lọc, xem trước, sửa, đóng. Mở yêu cầu kiểm tra chủ và version ngay trong transaction, không thay đổi hold khi đóng bài. Chặn ảnh trước khi có OCR. Chỉ đọc điểm đã tính nếu có.

## [19/12 · Chat Socket.IO](../sessions/2026-12-19-uc2-socket.md)

Thay hai vòng polling bằng WebSocket duy nhất, kiểm tra origin và phiên MongoDB mỗi lần thao tác và phát. Lắng nghe trước lấy mốc sequence, nạp bù REST, giữ requestId nếu mất ACK. Chưa có adapter nhiều instance, outbox, TLS production. Kiểm tra 30 giây và hai chiều ở bước 8.

## [19/12 · Kiểm thử tích hợp giao diện](../sessions/2026-12-19-ui-e2e.md)

Chrome tách phiên trên DB replica set tạm, đăng ký hai vai trò Client, duyệt bằng Admin, tạo nhu cầu, gửi hai chiều, đóng và xác nhận, kết thúc, phiếu cuối, logout và chuyển vai trò. Kết quả ví khả dụng/giữ/dùng 2/0/0 → 1/1/0 → 2/0/0 → 1/1/0 → 1/0/1. Một lớp đã nghỉ, một phiếu cuối, năm dòng sổ tính cả mua trong test. Chưa chạy Atlas, deploy, WSS production, Vite proxy thực, camera thật, mất ACK có chủ đích, đo tải, mọi biến thể Admin hay kiểm ảnh bằng mắt. Admin còn thiếu thống kê/hiệu ứng UC10 chi tiết và gộp từng phần. API hồ sơ/bài đã bổ sung sau phiên Admin.

## [19/12 · UC2 qua Vite](../sessions/2026-12-19-uc2-vite.md)

Chạy Chrome trên Vite thật trỏ đến Express cổng tạm với MongoDB replica set cô lập. Chạy npm run test:ui -- --vite sau khi cài thư viện. Chưa chạy WSS production hay đo tải.

## [20/12 · UC10 · Chứng cứ tin nhắn và phân loại Khác](../sessions/2026-12-20-uc10-tin-nhan.md)

Tiếp tục phần đang dở ngày 19/12. Người trong cặp chọn tin văn bản làm bằng chứng riêng. Chỉ người xét đúng vụ được tải qua nhánh xét phản ánh. Quyền refunds có đường tải riêng trên đơn bồi hoàn. Khi phân loại Khác, lưu mã gốc, tra chính sách theo vai trò và ngày xảy ra. Chưa có chính sách hiệu lực thì mức 0. Chưa triển khai nhóm sự việc và xem trước tác động ở bước này.

## [20/12 · UC2 · Mất ACK, xét duyệt và phiên nhiều tab](../sessions/2026-12-20-uc2-ack.md)

Ngắt đường truyền sau khi MongoDB commit, trước ACK, gửi lại cùng requestId và kiểm tra cả hai cửa sổ. Chặn vào phòng và phát tin cho phiên sai quyền. Giữ kết quả mới nhất khi đổi phòng, đăng xuất hoặc đổi vai trò. Phân biệt nhận xử lý với ghi quyết định, xác nhận HTTP và trạng thái verified trước khi thử kết nối. Giữ nguyên điều kiện cấp quyền và CSRF, không đổi schema. Chưa kiểm nhiều instance, WSS production, tải cao, quét malware hay outbox khi tiến trình dừng đột ngột.

## Tích hợp ngày 20/12/2026

Bài nhanh và bài có ảnh đều đi qua sendRequest với kiểm tra phiên bản, tác giả, trạng thái và biên nhận trong transaction. Một Socket.IO dùng phiên HTTP. LiveStatus hiển thị trạng thái, ChatMessages vào phòng, tải lịch sử trước hoặc sau sequence, giữ UUID khi chưa có ACK và cho chọn tin chữ làm chứng cứ. Tin mới và số dư được phát sau commit. Đổi vai trò hoặc đăng xuất phải dọn dữ liệu phòng cũ.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md).

## 30/12/2026 · Đề xuất theo vòng đời hội thoại

Chỉ ghim đề xuất khi status=chat và còn proposal; người nhận giữ Xác nhận học/Cần sửa. Sau confirmed, bỏ ghim và thẻ đề xuất lặp, hiện mốc xác nhận cùng liên kết Xem lớp học lọc đúng connectionId. Lớp đã kết thúc hiện nhãn riêng và liên kết lịch sử. Thao tác báo cáo/đóng chuyển sang ActionMenu, tái sử dụng modal và handler. Giữ WebSocket, ACK, requestId, kiểm tra version/proposalId, bộ lọc liên hệ, tệp 3MB và sổ Token.
