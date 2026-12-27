# 2026-12-18 · UC7 Tác vụ 3 · Giao diện Bảng tin thật (`PostsPage.jsx`)

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Nâng cấp `client/src/pages/PostsPage.jsx` nối hoàn chỉnh với API `/api/posts*` của UC7 (bảng tin công khai theo 3 tab, tab `Bài của tôi`, bộ lọc URL + phân trang cursor, tạo/sửa/xem trước/đóng bài, tải/xóa ảnh JPG/PNG kèm trạng thái OCR, hiển thị sao gia sư, cảnh báo `C < 80`, và nút gửi kết nối UC2 trực tiếp từ bài đăng), giữ nguyên template giao diện hiện có.
- **Kết quả thực tế:** Hoàn thành `postFormat.js`, `postFormat.test.js`, nâng cấp `PostsPage.jsx` và bổ sung CSS responsive vào `pages.css`. Đây là tác vụ cuối (3/3) hoàn thiện UC7.

## File thêm / sửa / xóa

- **Thêm `client/src/utils/postFormat.js` & `client/src/utils/postFormat.test.js`:** Cài đặt `POST_STATUS_LABELS`, `POST_IMAGE_STATUS_LABELS`, `canConnectFromPost(user, post)` và `formatPostDate(value)` kèm 2 unit test kiểm tra quyền kết nối theo chiều vai trò/trạng thái và định dạng ngày giờ.
- **Sửa `client/src/pages/PostsPage.jsx`:** Triển khai tab `Tất cả` / `Nhu cầu phụ huynh` / `Giới thiệu gia sư` / `Bài của tôi`, bộ lọc đồng bộ URL với debounce & `AbortController`, phân trang `Tải thêm`, biểu mẫu tạo/sửa/lưu nháp/xem trước (dùng `levelSuggestions`, `formatVnd`, `formatRating`), tải/xóa ảnh qua `useAuth().upload` & `mutate`, hộp xác nhận inline đóng bài, cảnh báo phụ huynh `C < 80`, và nút `Gửi yêu cầu trao đổi` gọi `POST /api/posts/:id/connect`.
- **Sửa `client/src/styles/pages.css`:** Bổ sung `.post-tabs-bar`, `.post-tabs`, `.post-tab`, `.post-filters-grid`, `.post-gallery`, `.post-gallery__item`, `.post-gallery__img`, `.post-card__actions`, `.post-status-pill` và rule responsive mobile `<= 720px`.
- **Cập nhật `docs/modules/posts.md` và `docs/symbol-index.md`:** Đồng bộ mô tả hoàn thành UC7 và ký hiệu mới.
- **Không xóa file nào.**

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **API được gọi từ `PostsPage.jsx`:** `GET /api/posts`, `GET /api/posts/mine`, `GET /api/posts/:id`, `POST /api/posts`, `PATCH /api/posts/:id`, `POST /api/posts/:id/close`, `POST /api/posts/:id/connect`, `POST /api/posts/:id/images`, `GET /api/posts/:id/images/:imageId`, `DELETE /api/posts/:id/images/:imageId`.
- **Tái sử dụng:** `useAuth()` (`AuthContext.jsx`), `apiRequest` (`api.js`), `formatVnd`, `formatRating`, `levelSuggestions` (`tutorFormat.js`).

## Thay đổi dữ liệu, trạng thái và tương thích

- Không thay đổi schema DB hay API backend; tương thích nguyên vẹn với `AdminPostsPage.jsx` và dữ liệu bài đăng cũ.
- Khi tải ảnh mới trong màn hình chỉnh sửa bài, UI tự động gọi lại `GET /api/posts/:id` để đồng bộ `version` và trạng thái OCR trước khi lưu thay đổi nội dung (tránh xung đột `409`).

## Kiểm thử

- `node --test client/src/utils/postFormat.test.js`: **2/2 đạt**.
- `npm run test --workspace @educonect/client`: **13/13 đạt**.
- `npm run test --workspace @educonect/server`: **42/42 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 67 modules thành công).
- `git diff --check`: **Đạt** (kiểm tra cuối sau khi đồng bộ tài liệu).
- **Chưa chạy:** Kiểm thử trình duyệt thực tế (`1440px` & `390px`) luồng đăng bài có ảnh + Admin duyệt OCR + kết nối UC2 trên UI `/posts`.

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/posts.md` và `docs/symbol-index.md`.
- **Ghi chú:** Do sử dụng Phương án A (chưa cấu hình engine OCR ngoài), ảnh mới tải từ `PostsPage.jsx` sẽ ở trạng thái `Chờ kiểm tra OCR` (`pending_ocr`) ở tab `Bài của tôi` và chỉ xuất hiện công khai sau khi Admin duyệt sạch ở `/admin/posts`.

## Bước tiếp theo & trạng thái ACCEPT

- **Hoàn thành trọn vẹn 3/3 tác vụ UC7** (API Bảng tin + xếp hạng + `C < 80`, Ảnh & OCR Phương án A + hàng chờ Admin, Giao diện `PostsPage.jsx`).
- **Tác vụ tiếp theo đề xuất:** Chuyển sang **UC10 · Đánh giá có cấu trúc, xếp hạng P/D/K/C & Tố cáo phía Client** theo [reviews.md](../modules/reviews.md) và UC10.1–10.8 trong [spec.md](../spec.md) (chờ xác nhận từ bạn để lập kế hoạch).
- **Trạng thái:** **Chờ ACCEPT** từ người dùng.
