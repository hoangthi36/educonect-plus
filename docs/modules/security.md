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

## Xếp hạng v1 · thiết kế đề xuất

Kiểm tra quyền hiển thị trước giới hạn danh sách ở cả ba kênh. Khi đủ 4 vụ riêng biệt, khóa theo lý do cụ thể. Đảo kết luận phải tính lại quyền theo từng nguyên nhân. Kiểm tra cả dữ liệu đang lưu đệm.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Ràng buộc vai trò theo sự việc. Kiểm tra quyền từng evidenceId lúc gắn và lúc đọc. Tách quyền xét vụ việc và công bố phiên bản chính sách. Thử tài khoản kiêm hai vai trò.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)

## 18/12/2026 · [Phiên UC8](../sessions/2026-12-18-uc8-xac-minh.md)

Hồ sơ nộp theo phiên bản, ảnh chụp thông tin, trạng thái từng tệp và kết luận riêng, lịch sử và thông báo trong transaction. Tệp MongoDB riêng, kiểm tra chủ sở hữu và quyền verification khi tải. Bốn incident riêng khóa vai trò gia sư, đảo kết luận theo revision.

Còn mở — Chưa có nguồn incident UC10, chính sách chờ duyệt, cấp quyền nội bộ, quét mã độc và vòng đời tệp rời. Chưa duyệt giấy tờ thật.

## 18/12/2026 · [Phiên UC8](../sessions/2026-12-18-uc8-khoa-tai-khoan.md)

Admin có quyền accounts tra cứu chính xác theo mã, tên hoặc email. Khóa/mở Client có lý do và version. Ghi accountDecisions, tăng sessionVersion, giữ lý do khóa gia sư do incident. Không thể xử lý Admin.

Còn mở — Cần cấp quyền accounts, tokens, verification qua quản trị nội bộ. Chưa có phân trang lịch sử hoặc bộ lọc nâng cao.


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Đề xuất định dạng ảnh JPG/PNG, CCCD hai mặt, CV PDF. Kiểm tra kiểu dữ liệu thực, kích thước, quyền sở hữu và phiên bản trên server. Xử lý lỗi từng tệp, không làm mất các tệp đã nộp. Chỉ chủ hồ sơ và người xét được cấp quyền đọc bản gốc qua API riêng. Không đưa CCCD, CV hoặc URL gốc vào hồ sơ công khai. Chỉ phát hành bản ảnh đại diện đã duyệt. Kiểm tra liên hệ lộ trong ảnh trước khi công khai. Khi chưa có quét tệp ghi rõ hạn chế.

Thiếu một mục bắt buộc thì chặn nộp ở cả UI và server. Đề xuất với tài khoản cũ thiếu tài liệu hoặc đổi mục bắt buộc, yêu cầu bổ sung trước khi mở hoạt động mới, bảo toàn lịch sử, liên lạc đã cấp hợp lệ, số dư và khả năng xử lý khoản giữ. Không hồi tố xóa phê duyệt. Giấy tờ tùy chọn chờ duyệt không hạ cấp hồ sơ. Kiểm tra tài khoản đa vai trò và URL trực tiếp.
