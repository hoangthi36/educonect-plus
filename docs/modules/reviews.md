# UC10 · Đánh giá và khiếu nại

**Phụ trách** — Duy Anh. [Yêu cầu UC10](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — ScenarioTools.jsx mô phỏng kịch bản cũ. Chưa có luồng phán quyết thật.

## Trách nhiệm và dữ liệu trao đổi

Quản lý đánh giá, phản ánh, bằng chứng và giải trình. Cung cấp điểm ưu tiên UC3/7, gửi quyết định cho UC5/8.

## Trạng thái và tác động cần triển khai

Lớp đang dạy nhận nhắc theo kỳ. Khi nghỉ chỉ còn yêu cầu cuối. Vụ việc từ tiếp nhận đến xác minh, kết luận, thực thi và hoàn thành. Chờ thực thi nếu cập nhật lỗi.

## Quy tắc bất biến

Bồi hoàn cần xác nhận cả hai phía, đủ bằng chứng và admin duyệt. Chỉ tính phản ánh có căn cứ. Tách đánh giá công khai khỏi chứng cứ riêng.

## Trường hợp biên và nghiệm thu

Thử nghỉ ngay trước kỳ nhắc, bỏ qua đánh giá, bác đơn, từ phản ánh hợp lệ thứ ba sang thứ tư, hoàn lỗi rồi thử lại. Kiểm tra không tính hai lần cùng vụ việc.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Sở hữu công thức, phiên bản và xử lý khiếu nại. Một cặp một phiếu đại diện. Khi sửa, gỡ, thay đổi kết luận, hết phạt hoặc thay đổi bộ đếm K, tính lại từ nguồn cho đúng tài khoản. Admin xem chênh lệch và mã lý do. Thử đồng thời, truy vấn lặp, hết hạn đúng mốc, đảo quyết định, tài khoản mới và các ngưỡng tier.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Đọc UC10.6–10.8 trước khi triển khai. Lưu phiếu có cấu trúc, xử lý FEEDBACK_ONLY, chọn phiếu đại diện và tổng hợp từng tiêu chí. Tách tiếp nhận tố cáo, phân loại, giải trình, quyết định và thực thi. Thử thiếu chứng cứ từng mục, vụ trùng, đảo một phần và mục Khác.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Nối biểu mẫu và bằng chứng thật với [hàng chờ Admin](admin.md). Cấu hình theo phiên bản và vai trò, xử lý mục Khác theo UC10.8. Chỉ cập nhật điểm sau quyết định hợp lệ. Khi đảo quyết định, tính lại từ dữ liệu gốc. Tránh xử phạt hoặc hoàn hai lần. Không kích hoạt hệ số chưa duyệt.
