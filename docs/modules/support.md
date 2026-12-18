# UC9 · Hỗ trợ

**Phụ trách** — Duy Anh. [Yêu cầu UC9](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — /support trỏ StatusPage.

## Trách nhiệm và dữ liệu trao đổi

FAQ theo vai trò, chat, điện thoại, email và yêu cầu hỗ trợ. Chuyển trường hợp cần phân xử sang UC10.

## Trạng thái và tác động cần triển khai

Mới → tiếp nhận → chờ phản hồi hoặc đã giải quyết → hoàn thành. Lưu người xử lý và thông báo kết quả.

## Quy tắc bất biến

Người dùng chỉ xem yêu cầu của mình. Hỗ trợ không được tự quyết định hoàn Token hoặc áp dụng phạt.

## Trường hợp biên và nghiệm thu

Kiểm tra FAQ trống, gửi lặp, xem chéo tài khoản và chuyển vụ việc hai lần. Dùng cùng mã tham chiếu khi chuyển tiếp.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Biểu mẫu và xử lý phản ánh v2

Chuyển hỗ trợ sang UC10 với đúng vai trò, mã tham chiếu và quyền bằng chứng. Gợi ý Khác không tự tạo vi phạm.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

FAQ đã duyệt có thể là nội dung tĩnh. Ticket cần mã máy chủ, người gửi, trạng thái và phản hồi lấy từ API. Chưa có kênh thì nêu rõ, bỏ hotline, hội thoại và thông báo thành công giả.
