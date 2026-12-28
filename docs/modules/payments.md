# UC4 · Mua gói Token

## 28/12/2026 · PayOS và cấu hình giá Token

Trang `/admin/tokens` có **Cấu hình giá Token**, yêu cầu quyền `tokens`. Giá mỗi Token là số VND nguyên từ 0 đến 1.000.000.000; gói vẫn gồm 2 Token. Mặc định 150.000đ/Token, tức 300.000đ/gói. Cấu hình lưu MongoDB, có phiên bản chống ghi đè và audit `update_token_pricing`. Đơn giữ nguyên giá tại thời điểm tạo, kể cả khi Admin đổi cấu hình.

Giá **0đ** cho phép nhận gói miễn phí ngay cả khi chưa cấu hình PayOS. Máy chủ tạo đơn `provider: free`, ghi `paid`, sổ UC5 và thông báo trong cùng transaction; không gửi đơn 0đ tới ngân hàng. Vẫn yêu cầu gia sư đủ điều kiện và mỗi mã yêu cầu chỉ cộng một lần. Đơn miễn phí được đếm là đơn thành công với doanh thu 0đ.

Giá dương và PayOS đã cấu hình: server lưu đơn và mã PayOS duy nhất, rồi gọi SDK chính thức `@payos/node`. Giao diện hiển thị QR, người nhận, nội dung và liên kết **Thanh toán qua PayOS**. Đã bỏ nút **Đã thanh toán** khỏi giao diện gia sư. Tham số URL quay về không dùng để ghi có.

Webhook `POST /api/payments/payos/webhook` dùng `webhooks.verify()` của SDK, kiểm tra mã đơn, paymentLinkId, số tiền và tiền tệ trước khi gọi UC5. Sai tiền/tiền tệ chuyển `review`; chữ ký sai bị từ chối. Callback trùng hoặc callback đồng thời với đồng bộ trạng thái không cộng Token lần nữa. Giao diện nhận sự kiện realtime và kiểm tra trạng thái mỗi 5 giây khi đang chờ. Server chỉ đồng bộ PayOS tối đa một lần/15 giây cho mỗi đơn, dùng phản hồi đã được SDK xác minh để khôi phục khi webhook chậm và cập nhật hủy/hết hạn.

Sandbox VietQR cũ chỉ giữ cho API kiểm thử hồi quy; `.env` local đã tắt `PAYMENT_SANDBOX`. PayOS được ưu tiên khi có cấu hình. Admin vẫn đối soát thủ công đơn VietQR cũ; không cho tự xác nhận đơn PayOS hoặc đơn miễn phí.

### Cấu hình chạy PayOS

1. Điền `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` từ kênh thanh toán trên `my.payos.vn` vào `.env` phía server. Không đưa khóa vào frontend. Nếu cấu hình một khóa thì phải cấu hình đủ ba khóa.
2. Đặt `APP_ORIGIN` đúng origin giao diện. PayOS quay về `/tutor/credits?payment=<mã đơn>` sau thanh toán hoặc hủy.
3. Đăng ký webhook HTTPS công khai `https://<backend>/api/payments/payos/webhook` tại kênh PayOS. Khi test local, cần URL HTTPS công khai trỏ tới backend; PayOS không gọi được địa chỉ loopback trên máy phát triển.
4. Khởi động lại server. Trang quản trị hiển thị trạng thái PayOS đã cấu hình.
5. Để test miễn phí: **Quản trị → Thanh toán và Token → Cấu hình giá Token**, nhập **0**, lưu; vào tài khoản gia sư đã được duyệt, mở **Token của tôi → Nhận gói miễn phí**. Không cần khóa PayOS cho bước này. Đặt lại giá dương khi thử chuyển khoản thật.

Kiểm thử: `server/test/payosPayments.test.js` bao phủ quyền/CSRF, giá 0, đổi giá, retry/cạnh tranh, chữ ký sai, sai tiền/tiền tệ, rollback, khôi phục link sau timeout, callback trùng và hủy. `npm run test:ui:payments` chạy Chrome với DB và PayOS giả lập, kiểm tra giá Admin, nhận miễn phí, QR/liên kết PayOS, ví cập nhật và bố cục 390/1440px. Không phát sinh giao dịch ngân hàng thật trong các kiểm thử này.

**Phụ trách** — Thi. [Yêu cầu UC4](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — TutorCreditsPage.jsx, TokenStatusPanel.jsx. Chưa có đối soát thật.

## Trách nhiệm và dữ liệu trao đổi

Tạo đơn mua, hiển thị QR, đối chiếu tiền và yêu cầu UC5 ghi có.

## Trạng thái và tác động cần triển khai

Chờ thanh toán → chờ đối soát → thành công. Sai số tiền hoặc thiếu tham chiếu chuyển kiểm tra. Chỉ thông báo thành công sau khi đã ghi có.

## Quy tắc bất biến

Một mã giao dịch thành công cộng đúng 2 Token cho gia sư mua gói 300.000đ. Máy chủ xác định giá và chủ đơn.

## Trường hợp biên và nghiệm thu

Thử hai lần báo thành công, sai mã, sai số tiền, lỗi sau đối soát. Khi chưa có nguồn xác thực, chỉ mô phỏng ở môi trường test và ghi rõ phần chưa triển khai.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

T chỉ tăng khi UC5 ghi có thành công. Đảo giao dịch mua làm giảm T tương ứng. Test một đơn nhận thông báo hai lần chỉ tăng T một lần và gói thứ 11 không tăng điểm thêm.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## 18/12/2026 · [Phiên UC4](../sessions/2026-12-18-uc4-doi-soat.md)

Đã có lõi tạo đơn 300.000 VND/2 Token và ghi có một lần, chỉ gọi trong test. Tham chiếu hoặc tiền sai chuyển review. Payment và UC5 commit cùng nhau. Giao diện thật chỉ tra cứu, không nhận chuyển tiền.

Còn mở — Cần quy trình đối soát, tài khoản nhận và kiểm chứng callback trước khi tạo VietQR và mở giao dịch. Không chạy tiền thật.


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Trang giao dịch và [dashboard](admin.md) chỉ tính giao dịch đã đối soát. Không báo đã trả tiền khi tạo QR. Chưa có nguồn xác nhận thì hiển thị chờ và giới hạn tích hợp. Tách trạng thái đơn khỏi bút toán Token. Kiểm tra callback trùng và tháng không phát sinh.

## [19/12 · Quản trị theo quyền](../sessions/2026-12-19-admin-van-hanh.md)

Tách đăng nhập và layout Admin. Thêm dashboard tài chính theo tháng Việt Nam, tài khoản hai vai trò, khóa/xóa mềm/khôi phục có chặn, duyệt hồ sơ, CRUD bài, tra cứu kết nối, phiếu hỗ trợ, FAQ, kiểm tra sổ, nhật ký. Có cấu hình lý do theo phiên bản. Tiếp nhận vụ từ kết nối, chứng cứ riêng, giải trình, quyết định, đảo và bồi hoàn tách bước thực thi. Chưa có nguồn đảo tiền, email, OCR hoặc quét mã độc. Chưa hoàn thiện nhiều mục trong một vụ, ảnh hưởng K/D/C và worker điểm, vụ từ bài/hồ sơ, danh sách phức tạp và mọi thao tác trên mobile. Không kích hoạt chính sách mẫu.

## [20/12 · Admin · Đối chiếu tài khoản và khôi phục bài](../sessions/2026-12-20-admin-kiem-soat.md)

Thẻ tổng tài khoản mở danh sách Client duy nhất theo quyền. Hàng chờ gồm cả tài liệu phụ và cập nhật số sau thao tác. Xóa theo vai trò kiểm tra cả bồi hoàn đang xử lý. Khôi phục đúng trạng thái bài trước khi xóa mềm, giữ mốc công khai. Cần chạy lại Vite có kiểm tra trung gian. Hàng chờ chưa có nguồn đảo tiền.

## [20/12 · UC5 và UC10 · Đối chiếu bồi hoàn](../sessions/2026-12-20-uc5-boi-hoan.md)

Cả hai phía xác nhận. Admin kiểm tra chứng cứ, duyệt rồi thực thi riêng trong giao dịch. Mở lại đúng mã sổ, xác minh mã tham chiếu và không ghi hai lần. Tệp bổ sung thuộc từng vụ. Đếm sự việc theo incidentId, phân trang theo đơn. Không đối soát với ngân hàng thật. Chưa kiểm thử tải hoặc nhiều instance.

## Tích hợp ngày 20/12/2026

GET /api/tokens/package trả enabled và eligible. Thiếu cấu hình người nhận VietQR thì không đăng ký POST /api/tokens/orders. Khi có cấu hình vẫn cần gia sư hợp lệ. Xác nhận thủ công chỉ cho Admin có quyền tokens, không tự coi thông báo đã chuyển tiền là thanh toán thành công. Chưa đối soát ngân hàng thật.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md).

## 26/12/2026 · VietQR sandbox

- `PAYMENT_SANDBOX=true` mở sandbox ngoài production; mặc định tắt trong `.env.example`, đã bật trong `.env` local theo yêu cầu kiểm thử. `readConfig` từ chối production bật cờ; `createApp` cũng chặn cấu hình production truyền trực tiếp.
- Sandbox dùng `sandboxReceiver` mẫu, không cần khai báo tài khoản VietQR thật. Tạo đơn vẫn cần gia sư được xác minh, có khu vực và bảng phí, dùng requestId chống tạo trùng. Đơn có `sandbox: true`, giá 300.000 VND/2 Token do server cố định. GET đơn trả QR PNG, `sandbox`, `canConfirmSandbox`.
- Nút **Đã thanh toán** gọi `POST /api/tokens/orders/:code/sandbox-confirm` với body rỗng, phiên gia sư chính chủ và CSRF. `confirmSandboxPayment` kiểm tra cấu hình, chủ, quyền hiện tại và gói; gọi `reconcileInSession` với mã `SANDBOX/<code>`. Không cho giả lập đơn thật hoặc đối soát ngân hàng cho đơn sandbox.
- Cùng một transaction ghi `paymentTransfers`, `postTokens(purchase)`, trạng thái `paid`, notification gia sư và Admin active có quyền `tokens`, audit `sandbox_confirm_payment`. Gửi lại không thêm bút toán, audit hoặc thông báo. Sự kiện `token:changed`, `payment:changed`, `notification:changed` phát sau commit; lỗi giữa chừng rollback toàn bộ.
- Đơn thường tiếp tục `reportTransfer` → `reconciling` → Admin đối soát. Đơn sandbox hiện nhãn ở hai giao diện Admin; không có nút đối soát thủ công. Dữ liệu thử dùng cùng sổ và thống kê của môi trường phát triển. Không có PayOS, callback ngân hàng hoặc giao dịch tiền thật.
- [Biên bản và cách test](../sessions/2026-12-26-uc4-sandbox-thong-bao.md).
