# 2026-12-18 · UC7 Tác vụ 2 · Ảnh bài đăng, OCR & hàng chờ Admin

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Triển khai tải ảnh bài đăng, kiểm tra OCR theo Phương án A (adapter an toàn không cài thêm gói nặng), chặn hiển thị công khai ảnh chưa sạch, và hàng chờ duyệt/chạy lại OCR trên Admin `/admin/posts`.
- **Kết quả thực tế:** Hoàn thành `postOcr.js`, mở rộng `posts.js`, `adminPosts.js`, gắn API `/api/posts/:id/images*` và `/api/admin/posts/:id/images/:imageId/*`, cập nhật `AdminPostsPage.jsx`, và kiểm thử đủ 4 nhánh `pending_ocr`, `flagged`, `failed`, `clean`.

## File thêm / sửa / xóa

- **Thêm `server/src/services/postOcr.js`:** Adapter `runPostImageOcr(buffer, mime, adapter)` trả `pending_ocr` khi chưa cấu hình engine ngoài, `flagged` khi text chứa liên hệ `hasContact`, `failed` khi adapter lỗi, `clean` khi đạt; `validatePostImageBuffer` dùng `checkFile` chỉ nhận JPG/PNG; `countPendingImages`.
- **Sửa `server/src/services/posts.js` & `server/src/routes/posts.js`:** Lưu nhị phân tách riêng trong `postImages`, thêm `uploadPostImage` (tối đa 4 ảnh/bài, ≤ 3 MB), `readPostImage` (công khai chỉ khi `ocrStatus === 'clean' && post.status === 'published'`), `deletePostImage`, cập nhật `serializePublicPost` (`cleanImageCount`) và `serializeOwnerPost` (`pendingImageCount`).
- **Sửa `server/src/services/adminPosts.js`, `server/src/routes/adminRoutes.js` & `server/src/app.js`:** Hỗ trợ lọc `status=pending_images`, thêm `reviewAdminPostImage` & `retryAdminPostImageOcr` ghi `adminAudit` (`review_image`, `retry_ocr`), truyền tùy chọn `postOcrAdapter` từ `createApp`.
- **Sửa `client/src/pages/admin/AdminPostsPage.jsx` & `client/src/styles/admin.css`:** Thêm lọc `Có ảnh chờ duyệt OCR`, badge `Có ảnh chờ OCR`, và khung duyệt ảnh/chạy lại OCR kèm lý do trong form sửa bài.
- **Thêm `server/test/postOcr.test.js`:** Integration test trên `MongoMemoryReplSet` kiểm chứng từ chối PDF (`400`), quyền chủ/khách (`403`/`404`), giới hạn 4 ảnh (`400`), chú thích chứa liên hệ (`400`), cả 4 nhánh OCR, duyệt ảnh/chạy lại OCR của Admin, xóa ảnh và `adminAudit`.
- **Cập nhật `docs/modules/posts.md`, `docs/modules/admin.md`, `docs/symbol-index.md`:** Đồng bộ mô tả và ký hiệu mới.
- **Không xóa file nào.**

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **Endpoints Client mới:** `POST /api/posts/:id/images`, `GET /api/posts/:id/images/:imageId`, `DELETE /api/posts/:id/images/:imageId`.
- **Endpoints Admin mới:** `GET /api/admin/posts?status=pending_images`, `POST /api/admin/posts/:id/images/:imageId/review`, `POST /api/admin/posts/:id/images/:imageId/retry-ocr`.
- **Tái sử dụng:** `checkFile` (`verification.js`), `hasContact` (`connections.js`), `recordAdminAudit` (`adminAudit.js`).

## Thay đổi dữ liệu, trạng thái và tương thích

- Thêm collection `postImages` lưu binary ảnh tách khỏi `posts` và `User`; metadata ảnh lưu ở `posts.images` và `posts.pendingImageCount` (bài cũ chưa có trường này vẫn hoạt động bình thường với mảng rỗng).
- Chế độ mặc định (Phương án A, không truyền `postOcrAdapter`) tự động đặt `ocrStatus: 'pending_ocr'` và chặn mọi truy cập công khai tới ảnh cho tới khi Admin duyệt `'clean'`.

## Kiểm thử

- `node --test server/test/postOcr.test.js`: **1/1 suite đạt**.
- `npm run test --workspace @educonect/server`: **42/42 đạt**.
- `npm run test --workspace @educonect/client`: **11/11 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 66 modules thành công).
- `git diff --check`: **Đạt** (kiểm tra cuối sau khi đồng bộ tài liệu).
- **Chưa chạy:** Giao diện bảng tin Client `PostsPage.jsx` (nằm ở Tác vụ 3) và engine OCR bên ngoài (theo Phương án A đã chốt).

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/posts.md`, `docs/modules/admin.md` và `docs/symbol-index.md`.
- **Nợ kỹ thuật / phần tiếp nối:** Chỉ cần ghép biểu mẫu tải/xem ảnh thật ở `PostsPage.jsx` tại Tác vụ 3 (API và quyền đã sẵn sàng); khi muốn bật tự động OCR bằng dịch vụ ngoài sau này chỉ cần truyền `postOcrAdapter` vào `createApp` mà không cần sửa route/service.

## Bước tiếp theo & trạng thái ACCEPT

- **Tác vụ tiếp theo (UC7 · Tác vụ 3):** Nối giao diện thật `client/src/pages/PostsPage.jsx` (giữ nguyên template và class hiện có): tab `Tất cả` / `Nhu cầu phụ huynh` / `Giới thiệu gia sư` / `Bài của tôi`, bộ lọc URL + phân trang `Tải thêm`, tạo/sửa/xem trước/đóng bài, tải/xóa ảnh với trạng thái OCR rõ ràng (chỉ hiện ảnh `clean` công khai), hiển thị sao gia sư, và nút `Gửi yêu cầu trao đổi` gọi `POST /api/posts/:id/connect`.
- **Trạng thái:** **Chờ ACCEPT** từ người dùng trước khi chuyển sang Tác vụ 3.
