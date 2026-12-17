# UC8 · Phân quyền và xác minh

**Phụ trách** — Thi. [Yêu cầu UC8](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — middleware/auth.js, security.js, User.js, RequireAuth.jsx. Đã có bảo vệ phiên và vai trò.

## Trách nhiệm và dữ liệu trao đổi

Bảo vệ tài nguyên theo vai trò và chủ sở hữu. Quản lý giấy tờ riêng, kết luận hồ sơ và hạn chế tài khoản.

## Trạng thái và tác động cần triển khai

Nháp → chờ duyệt mức 1 → cần bổ sung, từ chối hoặc đã xác minh mức 2. Nộp lại tạo lượt xét mới. Ghi người xét, thời gian, lý do và thông báo.

## Quy tắc bất biến

Duyệt từng tài liệu khác với duyệt toàn hồ sơ. Kiểm tra quyền khi đọc tệp. Admin cấp nội bộ. Không dùng persona demo cấp quyền.

## Trường hợp biên và nghiệm thu

Thử truy cập chéo, thay role trong request, xem giấy tờ từ liên kết cũ, duyệt phiên bản đã bị thay, khóa tài khoản khi phiên còn hiệu lực.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.
