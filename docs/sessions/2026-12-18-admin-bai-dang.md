# 2026-12-18 · Admin Tác vụ 3 · Quản lý bài đăng

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Triển khai đầy đủ quản lý bài đăng `/admin/posts` theo `docs/modules/admin.md` (2 tab `Nhu cầu phụ huynh` & `Quảng cáo, ưu đãi gia sư`, lọc nhiều chiều, tạo cho đúng chủ hợp lệ, sửa giữ `firstPublishedAt`, xem trước, duyệt/ẩn/cần sửa/xóa mềm/khôi phục có lý do và khóa phiên bản, chặn liên hệ `hasContact`, ghi `adminAudit`).
- **Kết quả thực tế:** Hoàn thành backend 6 endpoint, helper `adminAudit`, kiểm thử giao dịch trên replica set, và giao diện `AdminPostsPage.jsx`; giữ nguyên `PostsPage.jsx` của Client cho đợt UC7 riêng.

## File thêm / sửa / xóa

- **Thêm `server/src/services/adminAudit.js`:** Helper dùng chung `recordAdminAudit` ghi collection `adminAudit`.
- **Thêm `server/src/services/adminPosts.js`:** Xử lý nghiệp vụ CRUD, lọc tiếng Việt chuẩn hóa, kiểm tra tác giả (`parent` active hoặc `verifiedTutor`), chặn thông tin liên hệ `hasContact`, khóa `version`, bảo toàn `firstPublishedAt`, xóa mềm không đụng `connections`, khôi phục và ghi `adminAudit` trong `transaction`.
- **Sửa `server/src/routes/adminRoutes.js`:** Gắn `GET/POST/PATCH/DELETE /api/admin/posts*` với `requirePermission('posts')` và CSRF `protect`.
- **Thêm `server/test/adminPosts.test.js`:** Integration test toàn bộ luồng bài đăng trên `MongoMemoryReplSet`.
- **Thêm `client/src/pages/admin/AdminPostsPage.jsx`:** UI 2 tab, bộ lọc URL, tạo/sửa/xem trước, thao tác trạng thái/xóa mềm/khôi phục kèm lý do bắt buộc và chống bấm lặp.
- **Sửa `client/src/pages/admin/AdminSectionPage.jsx` và `client/src/styles/admin.css`:** Nối `AdminPostsPage` vào mục `posts` và thêm style tabs/filters/preview.
- **Cập nhật `docs/modules/admin.md` và `docs/symbol-index.md`:** Đồng bộ mô tả và ký hiệu mới.
- **Không xóa file nào.**

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **Endpoints mới:** `GET /api/admin/posts`, `GET /api/admin/posts/:id`, `POST /api/admin/posts`, `PATCH /api/admin/posts/:id`, `DELETE /api/admin/posts/:id`, `POST /api/admin/posts/:id/restore` (`server/src/routes/adminRoutes.js`), gọi từ `AdminPostsPage.jsx`.
- **Symbol mới:** `recordAdminAudit` (`adminAudit.js`), `POST_KINDS`, `POST_STATUSES`, `listAdminPosts`, `getAdminPost`, `createAdminPost`, `updateAdminPost`, `softDeleteAdminPost`, `restoreAdminPost` (`adminPosts.js`), `AdminPostsPage` (`client/src/pages/admin/AdminPostsPage.jsx`).

## Thay đổi dữ liệu, trạng thái và tương thích

- Sử dụng 2 collection `posts` và `adminAudit` (chỉ ghi khi thao tác bài đăng; không sửa `User.js`, `connections.js` hay `verification.js`).
- `GET /api/admin/dashboard` đã chuẩn bị sẵn đếm `posts` (`status: 'pending'`), nay tự động ăn khớp với `posts` do Tác vụ 3 tạo.

## Kiểm thử

- `node --test server/test/adminPosts.test.js`: **1/1 suite đạt** (kiểm tra 403 thiếu quyền `posts`, tách `authorId` vs `createdByAdminId`, chặn gia sư chưa duyệt, chặn nội dung chứa SĐT/zalo, lọc không dấu `Da Nang`, giữ `firstPublishedAt` khi sửa & khôi phục, `409` khi cũ version, `400` khi ẩn thiếu `reason`, xóa mềm không làm đổi `connections`, và đủ 5 bản ghi `adminAudit`).
- `npm run test --workspace @educonect/server`: **36/36 đạt**.
- `npm run test --workspace @educonect/client`: **11/11 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 62 modules thành công).
- `git diff --check`: **Đạt** (exit code 0).
- **Chưa chạy:** Kiểm thử tải ảnh & OCR bài công khai (chưa triển khai trong mốc này) và kiểm thử trình duyệt thật cho `AdminPostsPage`.

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/admin.md` và `docs/symbol-index.md`.
- **Nợ kỹ thuật / phần tiếp nối:**
  1. Tải ảnh bài đăng và kiểm tra OCR ảnh công khai chưa có ở tác vụ này (chỉ có thông báo rõ trên UI và lọc văn bản bằng `hasContact`).
  2. Trên UI tạo bài, Admin hiện nhập `authorId` (ObjectId); có thể bổ sung ô gợi ý/tìm nhanh tác giả ở lần tinh chỉnh sau.

## Bước tiếp theo & trạng thái ACCEPT

- **Tác vụ tiếp theo (Admin · Tác vụ 4):** Triển khai cấu hình tố cáo & chính sách (`/admin/report-policies`) theo UC10.7–10.8 và `admin.md`: danh mục lý do theo hai vai trò (`parent`, `tutor`) gồm mã, nhóm, yêu cầu bằng chứng, mức phạt 5/10/20, thời hạn hiệu lực, xử lý mục `Khác`, tạo nháp → chỉnh sửa → duyệt công bố theo quyền → ngừng áp dụng cho vụ mới (giữ nguyên phiên bản đã dùng trên vụ cũ) kèm API, test và UI.
- **Trạng thái:** **Chờ ACCEPT** từ người dùng trước khi chuyển sang Tác vụ 4.
