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

## [19/12 · Nguồn dữ liệu thật](../sessions/2026-12-19-uc3-api.md)

Danh mục lọc theo cùng dòng bảng giá, kiểm tra quyền và chỉ chiếu thông tin công khai. Thêm ticket tách chủ và vai trò, phiếu cuối lớp và phân trang giao dịch. Bài đăng ở bước 5. Chưa bật hệ số điểm, GPS, kênh hỗ trợ bên ngoài hoặc đối soát.

## [19/12 · Chat Socket.IO](../sessions/2026-12-19-uc2-socket.md)

Thay hai vòng polling bằng WebSocket duy nhất, kiểm tra origin và phiên MongoDB mỗi lần thao tác và phát. Lắng nghe trước lấy mốc sequence, nạp bù REST, giữ requestId nếu mất ACK. Chưa có adapter nhiều instance, outbox, TLS production. Kiểm tra 30 giây và hai chiều ở bước 8.

## [19/12 · Kiểm thử tích hợp giao diện](../sessions/2026-12-19-ui-e2e.md)

Chrome tách phiên trên DB replica set tạm, đăng ký hai vai trò Client, duyệt bằng Admin, tạo nhu cầu, gửi hai chiều, đóng và xác nhận, kết thúc, phiếu cuối, logout và chuyển vai trò. Kết quả ví khả dụng/giữ/dùng 2/0/0 → 1/1/0 → 2/0/0 → 1/1/0 → 1/0/1. Một lớp đã nghỉ, một phiếu cuối, năm dòng sổ tính cả mua trong test. Chưa chạy Atlas, deploy, WSS production, Vite proxy thực, camera thật, mất ACK có chủ đích, đo tải, mọi biến thể Admin hay kiểm ảnh bằng mắt. Admin còn thiếu thống kê/hiệu ứng UC10 chi tiết và gộp từng phần. API hồ sơ/bài đã bổ sung sau phiên Admin.

## Tích hợp ngày 20/12/2026

teachingRouter xác thực một lần rồi gắn teachingReviewsRouter. Chỉ phụ huynh của lớp đang hoạt động được gửi phiếu cho kỳ hiện tại. Cùng lớp, phụ huynh và kỳ chỉ có một bản ghi. Khi đã nghỉ, không nhận phiếu định kỳ. Phiếu cuối đi qua finalReviewInputs. TeachingPanel ở /connections#reviews dùng các API này.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md).
