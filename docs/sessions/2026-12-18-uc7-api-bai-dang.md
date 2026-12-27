# 2026-12-18 · UC7 Tác vụ 1 · API Bảng tin & Bài đăng Client

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ` (đã chốt Phương án A adapter cho OCR ở Tác vụ 2)
- **Mục tiêu:** Xây dựng backend `/api/posts*` phục vụ bảng tin công khai, đăng / xem trước / sửa / đóng bài của Phụ huynh & Gia sư, xếp hạng UC10.4 (`F = 0,60 × P + 0,40 × L`), quy tắc `C < 80` của phụ huynh, và mở kết nối UC2 trực tiếp từ bài đăng.
- **Kết quả thực tế:** Hoàn thành `posts.js` (service), `posts.js` (router), gắn `/api/posts` vào `app.js`, tái sử dụng helper từ `adminPosts.js`, và chạy đạt toàn bộ kiểm thử integration trên `MongoMemoryReplSet`.

## File thêm / sửa / xóa

- **Sửa `server/src/services/adminPosts.js`:** Export `validatePostFields` và `assertAuthorEligible` để dùng chung quy tắc `hasContact`, độ dài trường và điều kiện tác giả với luồng Client (không đổi hành vi Admin).
- **Thêm `server/src/services/posts.js`:** Cài đặt `computePostFeedScoreF`, `rankTutorPromoPosts`, `interleaveFeed`, `computeParentComplianceC`, `serializePublicPost`, `serializeOwnerPost`, `listPublicPosts`, `listMyPosts`, `getPostById`, `createClientPost`, `updateClientPost`, `closeClientPost`, `connectFromPost`.
- **Thêm `server/src/routes/posts.js`:** Gắn 7 route `/api/posts*` kèm `optionalAuth`, `requireAuth`, `requireRole('parent', 'tutor')` và CSRF `protect`.
- **Sửa `server/src/app.js`:** Import `postsRouter` và mount `app.use('/api/posts', postsRouter(mutationProtection))`.
- **Thêm `server/test/posts.test.js`:** Kiểm thử xếp hạng UC10.4 (`42h -> L=75, F=84.64`), giới hạn 1 bài/gia sư trong top 10, `C = 80` vs `C = 79` và hết hạn phạt, chặn `hasContact`, chặn gia sư chưa duyệt UC8, giữ nguyên `firstPublishedAt` khi sửa, khóa `409`, kết nối UC2 từ bài, đóng bài không đóng lớp đang chạy, lọc và phân trang cursor.
- **Cập nhật `docs/modules/posts.md` và `docs/symbol-index.md`:** Đồng bộ mô tả và ký hiệu mới.
- **Không xóa file nào.**

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **Endpoints mới (`server/src/routes/posts.js`):**
  - `GET /api/posts` (công khai)
  - `GET /api/posts/mine` (Phụ huynh / Gia sư đang đăng nhập)
  - `GET /api/posts/:id` (công khai với bài `published`, chủ bài hoặc Admin quyền `posts` xem được bài nội bộ)
  - `POST /api/posts`, `PATCH /api/posts/:id`, `POST /api/posts/:id/close`, `POST /api/posts/:id/connect` (Phụ huynh / Gia sư + CSRF `protect`)
- **Tái sử dụng:** `validatePostFields` & `assertAuthorEligible` (`adminPosts.js`), `sendRequest` (`connections.js`), `normalizeText`/`encodeCursor`/`decodeCursor` (`tutors.js`).

## Thay đổi dữ liệu, trạng thái và tương thích

- Dùng chung collection `posts` với `adminPosts.js`; tự động đọc `tutorStats`, `moderationCases`, `verification`, `users` theo định dạng hiện có, không chỉnh sửa schema người dùng hay dữ liệu cũ.
- Dữ liệu trả về từ `GET /api/posts` bao gồm cả tên trường tương thích `PostsPage.jsx` (`id`, `type`, `author`, `description`, `area`, `budget`) lẫn trường chuẩn (`_id`, `kind`, `authorName`, `content`, `location`, `fee`, `ratingAvg`, `ratingCount`).

## Kiểm thử

- `node --test server/test/posts.test.js`: **2/2 đạt** (xếp hạng thuần UC10.4 + integration `/api/posts` trên `MongoMemoryReplSet`).
- `npm run test --workspace @educonect/server`: **41/41 đạt**.
- `npm run test --workspace @educonect/client`: **11/11 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 66 modules thành công).
- `git diff --check`: **Đạt** (chạy kiểm tra cuối sau khi cập nhật tài liệu).
- **Chưa chạy:** Upload ảnh bài đăng, kiểm tra OCR và giao diện `PostsPage.jsx` (nằm ở Tác vụ 2 và Tác vụ 3).

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/posts.md` và `docs/symbol-index.md`.
- **Quyết định thiết kế đã chốt:** Chốt **Phương án A** cho Tác vụ 2 — dùng kiến trúc adapter `postOcr.js` không cài thêm gói nặng; khi chưa cấu hình engine OCR ngoài, ảnh tải lên tự động ở trạng thái `pending_ocr`, ẩn khỏi bảng tin công khai và chờ Admin duyệt thủ công.
- **Nợ kỹ thuật / phần tiếp nối:** Hiện `serializePublicPost` chỉ cho qua ảnh có `ocrStatus === 'clean'`, chuẩn bị sẵn cho endpoint upload & duyệt OCR ở Tác vụ 2.

## Bước tiếp theo & trạng thái ACCEPT

- **Tác vụ tiếp theo (UC7 · Tác vụ 2):** Triển khai tải ảnh bài đăng (`postImages` tách riêng binary), adapter OCR `postOcr.js` theo Phương án A (hỗ trợ 4 nhánh `clean`/`flagged`/`failed`/`pending_ocr` khi tiêm adapter và mặc định `pending_ocr` an toàn), endpoint duyệt OCR/ảnh cho Admin và hiển thị hàng chờ ảnh trong `AdminPostsPage.jsx`, kèm kiểm thử `server/test/postOcr.test.js`.
- **Trạng thái:** **Chờ ACCEPT** từ người dùng trước khi chuyển sang Tác vụ 2.
