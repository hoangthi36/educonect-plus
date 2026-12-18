# UC1 · Tài khoản

**Phụ trách** — Thi. [Yêu cầu UC1](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — AuthContext.jsx, User.js, AccountProfilePage.jsx. Đã có phiên và một role.

## Trách nhiệm và dữ liệu trao đổi

Quản lý danh tính, hồ sơ theo vai trò và bảng giá. Cung cấp hồ sơ riêng cho chủ tài khoản, dữ liệu công khai đã lọc cho UC3/7.

## Trạng thái và tác động cần triển khai

Khách → đăng ký → đăng nhập → chọn vai trò đã có. Thêm vai trò qua hoàn thiện hồ sơ. Cập nhật hồ sơ làm mới thông tin hiển thị.

## Quy tắc bất biến

Đổi vai trò phải nạp lại dữ liệu đúng tư cách. Không tự cấp admin, không tự kết nối hoặc chuyển số dư giữa vai trò.

## Trường hợp biên và nghiệm thu

Email trùng sau chuẩn hóa, User cũ chỉ có role, chưa có giá từng lớp, phiên cũ sau đổi quyền. Kiểm tra người dùng cũ vẫn vào đúng dashboard và sửa hồ sơ.

## Tiến độ

17/12/2026 · [Tạm dừng UC1](../sessions/2026-12-17-uc1-ho-so.md). Đã phác thảo schema hồ sơ thứ hai và bảng giá. Luồng đang chạy vẫn dùng một vai trò. Chưa nối API, UI hoặc kiểm thử tích hợp.

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

HomePage và TutorCard đọc tóm tắt từ máy chủ. Mỗi ID gia sư xuất hiện tối đa một lần. Thử danh sách thiếu ứng viên mới và đủ 9+1. Hồ sơ công khai hiển thị R, N, G/N. Trang riêng xem P, thành phần và thời gian tính.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Thẻ chỉ cần R và N. Trang chi tiết dùng criteriaSummary với mẫu số riêng từng dòng. Trang cá nhân hiển thị phân rã P cho gia sư hoặc C cho phụ huynh.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)

## 18/12/2026 · [Phiên UC1](../sessions/2026-12-18-uc1-vai-tro.md)

Đã tách hồ sơ theo phiên. User.role và profile gốc giữ nguyên. otherProfile chỉ dành cho Client còn lại. Hồ sơ cũ giữ giá đơn, bảng offers mới không tự suy diễn. Thêm hồ sơ cần khu vực, gia sư thêm dòng giá. Chặn tự cấp Admin, hai lệnh tạo cùng lúc chỉ một thành công.

Còn mở — Chờ kênh gửi liên kết khôi phục, ảnh đại diện, dữ liệu xếp hạng UC10 và phê duyệt chính sách.

## 18/12/2026 · [Phiên UC1](../sessions/2026-12-18-uc1-khoi-phuc.md)

Thêm luồng khôi phục có điều kiện, mã ngẫu nhiên dùng một lần, lưu digest và hạn 15 phút, thu hồi phiên cũ bằng sessionVersion. Dashboard ưu tiên bảng giá. UC2 sửa regex tránh chặn câu kế tiếp.

Còn mở — Chưa có nhà cung cấp email, không gửi thư thật.


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Form chọn vai trò → tạo tài khoản → gia sư hoàn thiện ảnh, CCCD và CV → xem trước → gửi duyệt. Thêm vai trò đi qua cùng form. Quay lại khi đang dở phải thấy tài liệu đã lưu và trạng thái. Không cho chọn vai trò để tự duyệt. Phụ huynh không bị hỏi CCCD hoặc CV của gia sư. Xem mục 3.2 spec cho trang đầu, menu và chuyển vai trò. Kiểm tra tải lại và Back sau logout. Không render dữ liệu phiên cũ kể cả một khung hình.

## [18/12 · Gỡ nguồn minh họa](../sessions/2026-12-18-uc1-go-demo.md)

App bỏ /demo và DemoProvider. Bỏ features/demo (store, persona, reducer, test, panel, chat, kịch bản, Token), DemoPage, FixtureNotice, publicData, filterTutors và test. Giữ danh mục subjects, chuyển CSS chat sang pair-chat. Bản sao 14 file đã so hash ở thư mục tạm ngoài repo. Không đổi DB. Chờ API danh mục và bài thật.
