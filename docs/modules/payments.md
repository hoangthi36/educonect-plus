# UC4 · Mua gói Token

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
