# UC3 · Tìm kiếm

**Phụ trách** — Duy Anh. [Yêu cầu UC3](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — TutorsPage.jsx, TutorProfilePage.jsx, filterTutors.js và publicData.js dùng fixture.

## Trách nhiệm và dữ liệu trao đổi

Lọc hồ sơ UC1 theo điều kiện hiển thị UC8 và mức ưu tiên UC10. Trả thẻ, chi tiết và giá phù hợp.

## Trạng thái và tác động cần triển khai

Đổi bộ lọc → tải → danh sách, trống hoặc lỗi. Chọn hồ sơ → đề nghị kết nối UC2. Thay bộ lọc đặt lại trang.

## Quy tắc bất biến

Tất cả điều kiện môn, lớp, phí đồng thời khớp cùng dòng. Loại hồ sơ bị hạn chế hiển thị. Chỉ trả khu vực tương đối.

## Trường hợp biên và nghiệm thu

Mất GPS vẫn lọc theo vùng. Kiểm tra tên không dấu, nhiều môn, giá sát biên, hồ sơ chưa có sao và kết quả cũ trả về sau kết quả mới.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Áp dụng X sau lọc và trước phân trang. Khi không có GPS, xếp theo P và ID. Thử khoảng cách bằng nhau, mất tọa độ, hai mức học phí cùng gia sư và hồ sơ bị khóa nhưng điểm cũ còn cao.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Dùng ratingAvg, ratingCount và positiveRate mới. Trường hợp chỉ có FEEDBACK_ONLY hiển thị chưa có đánh giá. Chỉ làm tròn khi hiển thị.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)
