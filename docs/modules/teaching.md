# UC6 · Trạng thái dạy

**Phụ trách** — Thi xử lý dữ liệu, Duy Anh làm giao diện. [Yêu cầu UC6](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — Chưa có bản ghi lớp thật.

## Trách nhiệm và dữ liệu trao đổi

Nhận xác nhận từ UC2, lưu cặp, thời điểm, mã giao dịch và trạng thái. Phát thay đổi cho UC10.

## Trạng thái và tác động cần triển khai

Đang dạy → Đã nghỉ ngay khi một bên hoàn tất popup. Phụ huynh trả lời phiếu cuối UC10.6. Gia sư nêu lý do, hệ thống mời phụ huynh đánh giá cuối riêng.

## Quy tắc bất biến

Mỗi xác nhận hợp lệ tạo đúng một bản ghi. Không thu theo buổi, không tự hoàn Token khi nghỉ. Kết thúc độc lập với việc xét khiếu nại.

## Trường hợp biên và nghiệm thu

Hai bên cùng kết thúc, bấm lại, người ngoài cặp, lịch nhắc chạy cùng thời điểm nghỉ. Kiểm tra một lần kết thúc, dừng nhắc định kỳ và vẫn cho gửi đánh giá cuối.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Xác nhận mới cung cấp cặp và tháng cho H, M. Nghỉ bình thường không giảm H, không phạt. Chỉ UC10 kết luận trách nhiệm. Thử học lại cùng cặp và đánh giá cuối gửi sau ngày nghỉ.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Dùng biểu mẫu UC10.6 khi phụ huynh kết thúc. Chưa có buổi học vẫn gửi được phản hồi định tính, không tạo sao ảo hoặc chặn kết thúc.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)

## 18/12/2026 · [Phiên UC6](../sessions/2026-12-18-uc6-ket-thuc.md)

UC2 tạo một teachingRecords active theo connectionId. Một bên kết thúc chuyển ended, lưu người và thời điểm, bỏ nhắc kỳ, không hoàn Token. Phụ huynh nộp đủ 5 mục hoặc null cùng phản hồi. Gia sư phải nêu lý do riêng và tạo yêu cầu cuối. Ghi finalReviewInputs chờ UC10, không tự tính điểm.

Còn mở — Chờ Duy Anh tích hợp UI UC6, worker chấm phiếu và gửi nhắc UC10. Thông báo được lưu trong MongoDB. Chính sách học lại còn mở.


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Nhận teaching:changed sau commit và đọc lại bản ghi UC6. Trạng thái đang dạy/đã nghỉ tách khỏi trạng thái giữ Token. Mỗi bên có thể kết thúc độc lập. Hai tab kết thúc đồng thời chỉ ghi một lần. Dừng nhắc định kỳ. Không có lịch buổi giả.
