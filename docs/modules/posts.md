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


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Cần nguồn thật cho hai loại bài và chi tiết tác giả công khai tối thiểu. Phụ huynh tạo nhu cầu → gia sư lọc thấy → gửi yêu cầu từ bài. Gia sư đăng ưu đãi → phụ huynh mở hồ sơ và gửi yêu cầu. Kiểm tra chủ, trạng thái và quyền tại lúc ghi. Admin CRUD theo [Admin](admin.md). Thử ẩn bài khi tab khác đang mở. Không bỏ OCR bài công khai khi bỏ OCR chat.

## [18/12 · Gỡ nguồn minh họa](../sessions/2026-12-18-uc1-go-demo.md)

App bỏ /demo và DemoProvider. Bỏ features/demo (store, persona, reducer, test, panel, chat, kịch bản, Token), DemoPage, FixtureNotice, publicData, filterTutors và test. Giữ danh mục subjects, chuyển CSS chat sang pair-chat. Bản sao 14 file đã so hash ở thư mục tạm ngoài repo. Không đổi DB. Chờ API danh mục và bài thật.

## Tiến độ · 18/12/2026 · UC7 Tác vụ 1 · API Bảng tin & Bài đăng Client

- **Đã xong Backend (`server/src/services/posts.js`, `server/src/routes/posts.js`, `server/src/app.js`, tái sử dụng `validatePostFields`/`assertAuthorEligible` từ `adminPosts.js`):**
  - 7 endpoint `/api/posts*`: `GET /api/posts` (công khai, lọc `kind`, `subject`, `level`, `location`, `q`, `minFee`/`maxFee`, phân trang cursor), `GET /api/posts/mine`, `GET /api/posts/:id` (chặn bài chưa công khai nếu không phải chủ bài/Admin quyền `posts`), `POST /api/posts`, `PATCH /api/posts/:id` (giữ `firstPublishedAt`, khóa `version`), `POST /api/posts/:id/close` (không đóng `connections`/`teachingRecords`), và `POST /api/posts/:id/connect` (gọi `sendRequest` của UC2, chặn tự kết nối/bài đã đóng).
  - Bảng tin áp dụng UC10.4: `tutor_promo` xếp theo `F = 0,60 × P + 0,40 × L` (`L = 100 × max(0, 1 − tuổi giờ / 168)`, tối đa 1 bài/gia sư trong top 10, kèm `ratingAvg`/`ratingCount` từ `tutorStats`), `parent_need` xếp thời gian giảm dần, tab `all` luân phiên 1–1; phụ huynh có `C < 80` tự chuyển `pending` chờ Admin duyệt (khi `C >= 80` hoặc hết hạn phạt quay lại `published`).
- **Đã kiểm thử:** `node --test server/test/posts.test.js` (2/2 đạt), `npm run test --workspace @educonect/server` (41/41 đạt), `npm run test --workspace @educonect/client` (11/11 đạt), `npm run lint`, `npm run build` (66 modules).
- **Còn mở:** **UC7 · Tác vụ 2** (tải ảnh bài đăng, kiểm tra OCR theo Phương án A adapter, hàng chờ duyệt ảnh Admin) và **UC7 · Tác vụ 3** (nối `PostsPage.jsx`).
- **Biên bản:** [2026-12-18 · UC7 Tác vụ 1 · API Bảng tin & Bài đăng Client](../sessions/2026-12-18-uc7-api-bai-dang.md).

## Tiến độ · 18/12/2026 · UC7 Tác vụ 2 · Ảnh bài đăng, OCR & hàng chờ Admin

- **Đã xong Backend (`server/src/services/postOcr.js`, `posts.js`, `adminPosts.js`, `routes/posts.js`, `routes/adminRoutes.js`, `app.js`):**
  - Áp dụng Phương án A: kiến trúc adapter `runPostImageOcr(buffer, mime, adapter)` tách biệt khỏi transaction DB, kiểm tra định dạng JPG/PNG qua `validatePostImageBuffer` (`checkFile`), giữ ảnh ở `pending_ocr` an toàn khi chưa cấu hình engine OCR ngoài, chạy `hasContact` để đánh dấu `flagged` khi có liên hệ, ghi `failed` khi adapter lỗi, hoặc `clean` khi hợp lệ.
  - Lưu nhị phân ảnh tách riêng trong `postImages` (`POST /api/posts/:id/images` tối đa 4 ảnh/bài và ≤ 3 MB, `DELETE /api/posts/:id/images/:imageId`), `GET /api/posts/:id/images/:imageId` chỉ trả công khai khi `ocrStatus === 'clean' && post.status === 'published'` (còn lại chỉ chủ bài hoặc Admin quyền `posts`).
  - Hàng chờ Admin (`GET /api/admin/posts?status=pending_images`, `POST /api/admin/posts/:id/images/:imageId/review`, `POST /api/admin/posts/:id/images/:imageId/retry-ocr`) ghi `adminAudit` (`review_image`, `retry_ocr`).
- **Đã xong Frontend Admin (`client/src/pages/admin/AdminPostsPage.jsx`, `client/src/styles/admin.css`):**
  - Bổ sung bộ lọc `Có ảnh chờ duyệt OCR`, badge `Có ảnh chờ OCR`, và khung duyệt ảnh/chạy lại OCR kèm lý do trong màn hình chỉnh sửa bài.
- **Đã kiểm thử:** `node --test server/test/postOcr.test.js` (1/1 đạt đủ 4 nhánh `pending_ocr`/`flagged`/`failed`/`clean`), `npm run test --workspace @educonect/server` (42/42 đạt), `npm run test --workspace @educonect/client` (11/11 đạt), `npm run lint`, `npm run build` (66 modules).
- **Còn mở:** **UC7 · Tác vụ 3** (nối giao diện `PostsPage.jsx` thật: bảng tin, đăng/sửa/đóng, tải/xem ảnh OCR và kết nối UC2).
- **Biên bản:** [2026-12-18 · UC7 Tác vụ 2 · Ảnh bài đăng, OCR & hàng chờ Admin](../sessions/2026-12-18-uc7-anh-ocr-admin.md).

## Tiến độ · 18/12/2026 · UC7 Tác vụ 3 · Giao diện Bảng tin thật (`PostsPage.jsx`)

- **Đã xong Frontend (`client/src/utils/postFormat.js`, `client/src/pages/PostsPage.jsx`, `client/src/styles/pages.css`):**
  - Giữ nguyên khung `.posts-page`, `.post-grid`, `.post-card`, `.post-details`, thay thế hoàn toàn luồng tĩnh bằng 4 tab đồng bộ URL (`Tất cả`, `Nhu cầu phụ huynh`, `Giới thiệu gia sư`, `Bài của tôi` khi là `parent`/`tutor`), bộ lọc (`q`, `subject`, `level`, `location`, `minFee`, `maxFee`, `status`) và nút `Tải thêm bài đăng` qua `nextCursor`.
  - Hỗ trợ tạo, lưu nháp, xem trước, sửa (cập nhật lại `version` và danh sách ảnh OCR sau khi upload), đóng bài với xác nhận inline, tải/xóa ảnh JPG/PNG tối đa 4 ảnh (≤ 3 MB/ảnh), cảnh báo khi phụ huynh có `C < 80`, hiển thị đánh giá gia sư và gửi kết nối UC2 trực tiếp qua `POST /api/posts/:id/connect` (tự tải lại nếu bài vừa đóng `409`).
- **Đã kiểm thử:** `node --test client/src/utils/postFormat.test.js` (2/2 đạt), `npm run test --workspace @educonect/client` (13/13 đạt), `npm run test --workspace @educonect/server` (42/42 đạt), `npm run lint`, `npm run build` (67 modules).
- **Mốc UC7:** Hoàn thành trọn vẹn 3/3 tác vụ UC7 (API bảng tin + xếp hạng UC10.4 + `C < 80`, tải ảnh & OCR Phương án A + hàng chờ Admin, giao diện `PostsPage.jsx`).
- **Biên bản:** [2026-12-18 · UC7 Tác vụ 3 · Giao diện Bảng tin thật](../sessions/2026-12-18-uc7-ui-bang-tin.md).
