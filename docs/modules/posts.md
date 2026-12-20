# UC7 · Bài đăng

**Phụ trách** — Duy Anh. [Yêu cầu UC7](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — PostsPage.jsx đọc publicData.js.

## Trách nhiệm và dữ liệu trao đổi

Quản lý nhu cầu của phụ huynh và bài giới thiệu, ưu đãi của gia sư. Mở UC2 khi chọn kết nối.

## Trạng thái và tác động cần triển khai

Nháp → kiểm tra → công khai hoặc cần sửa. Chủ bài có thể đóng. Admin có thể ẩn và khôi phục kèm lý do. Sửa bài phải kiểm tra lại.

## Quy tắc bất biến

Chỉ chủ bài sửa nội dung. Chặn liên hệ trong chữ và kiểm tra OCR ảnh công khai. Không đưa ảnh chưa kiểm tra lên bảng tin.

## Trường hợp biên và nghiệm thu

Kiểm tra OCR lỗi, sửa bài đã bị ẩn, đóng bài khi có cuộc chat, bấm yêu cầu trên bài của chính mình. Đóng bài không tự kết thúc lớp.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Tính F bằng firstPublishedAt và P mới nhất của tác giả khi đọc. Không sao chép điểm vào từng bài. Thử sửa bài cũ, mốc 168 giờ, hai bài cùng tác giả và bài phụ huynh. Kiểm tra không đổi tuổi khi sửa.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Khi C của phụ huynh dưới 80, bài nhu cầu mới chờ admin xét. Không tính P của gia sư cho vai trò phụ huynh. Thử C = 79, 80 và khi hết hạn phạt.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Cần nguồn thật cho hai loại bài và chi tiết tác giả công khai tối thiểu. Phụ huynh tạo nhu cầu → gia sư lọc thấy → gửi yêu cầu từ bài. Gia sư đăng ưu đãi → phụ huynh mở hồ sơ và gửi yêu cầu. Kiểm tra chủ, trạng thái và quyền tại lúc ghi. Admin CRUD theo [Admin](admin.md). Thử ẩn bài khi tab khác đang mở. Không bỏ OCR bài công khai khi bỏ OCR chat.

## [18/12 · Gỡ nguồn minh họa](../sessions/2026-12-18-uc1-go-demo.md)

App bỏ /demo và DemoProvider. Bỏ features/demo (store, persona, reducer, test, panel, chat, kịch bản, Token), DemoPage, FixtureNotice, publicData, filterTutors và test. Giữ danh mục subjects, chuyển CSS chat sang pair-chat. Bản sao 14 file đã so hash ở thư mục tạm ngoài repo. Không đổi DB. Chờ API danh mục và bài thật.

## [19/12 · Bài đăng và kết nối hai chiều](../sessions/2026-12-19-uc7-bang-tin.md)

Bài văn bản gắn tác giả và vai trò, lọc, xem trước, sửa, đóng. Mở yêu cầu kiểm tra chủ và version ngay trong transaction, không thay đổi hold khi đóng bài. Chặn ảnh trước khi có OCR. Chỉ đọc điểm đã tính nếu có.

## [19/12 · Quản trị theo quyền](../sessions/2026-12-19-admin-van-hanh.md)

Tách đăng nhập và layout Admin. Thêm dashboard tài chính theo tháng Việt Nam, tài khoản hai vai trò, khóa/xóa mềm/khôi phục có chặn, duyệt hồ sơ, CRUD bài, tra cứu kết nối, phiếu hỗ trợ, FAQ, kiểm tra sổ, nhật ký. Có cấu hình lý do theo phiên bản. Tiếp nhận vụ từ kết nối, chứng cứ riêng, giải trình, quyết định, đảo và bồi hoàn tách bước thực thi. Chưa có nguồn đảo tiền, email, OCR hoặc quét mã độc. Chưa hoàn thiện nhiều mục trong một vụ, ảnh hưởng K/D/C và worker điểm, vụ từ bài/hồ sơ, danh sách phức tạp và mọi thao tác trên mobile. Không kích hoạt chính sách mẫu.

## [19/12 · Kiểm thử tích hợp giao diện](../sessions/2026-12-19-ui-e2e.md)

Chrome tách phiên trên DB replica set tạm, đăng ký hai vai trò Client, duyệt bằng Admin, tạo nhu cầu, gửi hai chiều, đóng và xác nhận, kết thúc, phiếu cuối, logout và chuyển vai trò. Kết quả ví khả dụng/giữ/dùng 2/0/0 → 1/1/0 → 2/0/0 → 1/1/0 → 1/0/1. Một lớp đã nghỉ, một phiếu cuối, năm dòng sổ tính cả mua trong test. Chưa chạy Atlas, deploy, WSS production, Vite proxy thực, camera thật, mất ACK có chủ đích, đo tải, mọi biến thể Admin hay kiểm ảnh bằng mắt. Admin còn thiếu thống kê/hiệu ứng UC10 chi tiết và gộp từng phần. API hồ sơ/bài đã bổ sung sau phiên Admin.

## [20/12 · Admin · Đối chiếu tài khoản và khôi phục bài](../sessions/2026-12-20-admin-kiem-soat.md)

Thẻ tổng tài khoản mở danh sách Client duy nhất theo quyền. Hàng chờ gồm cả tài liệu phụ và cập nhật số sau thao tác. Xóa theo vai trò kiểm tra cả bồi hoàn đang xử lý. Khôi phục đúng trạng thái bài trước khi xóa mềm, giữ mốc công khai. Cần chạy lại Vite có kiểm tra trung gian. Hàng chờ chưa có nguồn đảo tiền.

## [20/12 · Admin · Chống tạo trùng và bàn giao](../sessions/2026-12-20-admin-tao-moi.md)

Tách thao tác tạo bài theo chủ, FAQ và bản nháp mã phản ánh. Dùng requestId giữ suốt một lần mở form và ghi adminCreationRequests cùng bản ghi nghiệp vụ và adminAudit trong một transaction. Lưu mã tham chiếu và dấu kiểm nội dung, không sao chép biểu mẫu hoặc mật khẩu. Gửi lại cùng khóa trả đúng id đã ghi, khác nội dung báo xung đột. Không tự cấp quyền công bố hay kích hoạt chính sách. Chưa đặt hạn xóa khóa. Client tích hợp riêng phải truyền requestId khi tạo ở ba API trên. Còn các giới hạn hạ tầng và quyết định ở phần bàn giao.
