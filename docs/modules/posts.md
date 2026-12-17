# UC7 · Bài đăng

**Phụ trách** — Duy Anh. [Yêu cầu UC7](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — PostsPage.jsx đọc publicData.js.

## Trách nhiệm và dữ liệu trao đổi

Quản lý nhu cầu của phụ huynh và bài giới thiệu, ưu đãi của gia sư. Mở UC2 khi chọn kết nối.

## Trạng thái và tác động cần triển khai

Nháp → kiểm tra → công khai hoặc cần sửa. Chủ bài có thể đóng. Admin có thể ẩn và khôi phục kèm lý do. Sửa bài phải kiểm tra lại.

## Quy tắc bất biến

Chỉ chủ bài sửa nội dung. Chặn liên hệ trong chữ và kiểm tra OCR ảnh công khai. Không đưa ảnh chưa kiểm tra lên bảng tin.

## Trường hợp biên và nghiệm thu

Kiểm tra OCR lỗi, sửa bài đã bị ẩn, đóng bài khi có cuộc chat, bấm yêu cầu trên bài của chính mình. Đóng bài không tự kết thúc lớp.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Tính F bằng firstPublishedAt và P mới nhất của tác giả khi đọc. Không sao chép điểm vào từng bài. Thử sửa bài cũ, mốc 168 giờ, hai bài cùng tác giả và bài phụ huynh. Kiểm tra không đổi tuổi khi sửa.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Khi C của phụ huynh dưới 80, bài nhu cầu mới chờ admin xét. Không tính P của gia sư cho vai trò phụ huynh. Thử C = 79, 80 và khi hết hạn phạt.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)
