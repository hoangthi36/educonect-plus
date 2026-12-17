# UC6 · Trạng thái dạy

**Phụ trách** — Thi xử lý dữ liệu, Duy Anh làm giao diện. [Yêu cầu UC6](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — Chưa có bản ghi lớp thật.

## Trách nhiệm và dữ liệu trao đổi

Nhận xác nhận từ UC2, lưu cặp, thời điểm, mã giao dịch và trạng thái. Phát thay đổi cho UC10.

## Trạng thái và tác động cần triển khai

Đang dạy → Đã nghỉ ngay khi một bên hoàn tất popup. Phụ huynh chấm sao và nhận xét. Gia sư nêu lý do, hệ thống mời phụ huynh đánh giá cuối riêng.

## Quy tắc bất biến

Mỗi xác nhận hợp lệ tạo đúng một bản ghi. Không thu theo buổi, không tự hoàn Token khi nghỉ. Kết thúc độc lập với việc xét khiếu nại.

## Trường hợp biên và nghiệm thu

Hai bên cùng kết thúc, bấm lại, người ngoài cặp, lịch nhắc chạy cùng thời điểm nghỉ. Kiểm tra một lần kết thúc, dừng nhắc định kỳ và vẫn cho gửi đánh giá cuối.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.
