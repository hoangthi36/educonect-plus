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

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

HomePage và TutorCard đọc tóm tắt từ máy chủ. Mỗi ID gia sư xuất hiện tối đa một lần. Thử danh sách thiếu ứng viên mới và đủ 9+1. Hồ sơ công khai hiển thị R, N, G/N. Trang riêng xem P, thành phần và thời gian tính.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Thẻ chỉ cần R và N. Trang chi tiết dùng criteriaSummary với mẫu số riêng từng dòng. Trang cá nhân hiển thị phân rã P cho gia sư hoặc C cho phụ huynh.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)
