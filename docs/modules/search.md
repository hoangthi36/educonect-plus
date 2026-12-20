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


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Khách và phụ huynh tìm gia sư từ hồ sơ đủ điều kiện. Gia sư lọc nhu cầu UC7. Không tải danh sách gợi ý gia sư ở màn hình gia sư. Kết quả rỗng giữ bộ lọc và cho xóa lọc. Khi chưa có điểm, hiện Chưa có đánh giá. Không chèn hồ sơ mẫu vào vị trí khám phá.

## [18/12 · Gỡ nguồn minh họa](../sessions/2026-12-18-uc1-go-demo.md)

App bỏ /demo và DemoProvider. Bỏ features/demo (store, persona, reducer, test, panel, chat, kịch bản, Token), DemoPage, FixtureNotice, publicData, filterTutors và test. Giữ danh mục subjects, chuyển CSS chat sang pair-chat. Bản sao 14 file đã so hash ở thư mục tạm ngoài repo. Không đổi DB. Chờ API danh mục và bài thật.

## [19/12 · Nguồn dữ liệu thật](../sessions/2026-12-19-uc3-api.md)

Danh mục lọc theo cùng dòng bảng giá, kiểm tra quyền và chỉ chiếu thông tin công khai. Thêm ticket tách chủ và vai trò, phiếu cuối lớp và phân trang giao dịch. Bài đăng ở bước 5. Chưa bật hệ số điểm, GPS, kênh hỗ trợ bên ngoài hoặc đối soát.

## [19/12 · Bài đăng và kết nối hai chiều](../sessions/2026-12-19-uc7-bang-tin.md)

Bài văn bản gắn tác giả và vai trò, lọc, xem trước, sửa, đóng. Mở yêu cầu kiểm tra chủ và version ngay trong transaction, không thay đổi hold khi đóng bài. Chặn ảnh trước khi có OCR. Chỉ đọc điểm đã tính nếu có.
