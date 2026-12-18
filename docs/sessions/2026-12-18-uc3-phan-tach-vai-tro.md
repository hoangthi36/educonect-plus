# 2026-12-18 · UC3 Tác vụ 3 · Phân tách vai trò & điều hướng tìm kiếm

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Áp dụng phân tách hiển thị theo vai trò trên Client đúng `spec.md` §3.2 — khi đang ở vai trò `tutor`, ẩn mọi ô tìm kiếm gia sư, khối khám phá gia sư, chip môn trỏ `/tutors` và CTA thuê gia sư/đăng ký (cả desktop, mobile và footer); chuyển hướng `/tutors` về `/posts` và không gọi API `/api/tutors` hoặc `/api/tutors/featured` khi chưa xác định xong phiên hoặc đang là gia sư.
- **Kết quả thực tế:** Hoàn thành phân tách điều hướng, trang chủ và bảo vệ route `/tutors` kèm unit test; hoàn tất trọn bộ 3/3 tác vụ của UC3 trong phạm vi hiện tại.

## File thêm / sửa / xóa

- **Thêm `client/src/utils/navigation.js`:** Helper thuần `canBrowseTutors(role)`, `getPrimaryNavItems(role)`, `getFooterExploreLinks(role)`.
- **Thêm `client/src/utils/navigation.test.js`:** 3 test kiểm tra phân tách đường dẫn theo vai trò `tutor`, `parent`, `admin` và khách.
- **Sửa `client/src/components/SiteHeader.jsx`:** Dùng `getPrimaryNavItems(auth.user?.role)` và ẩn `Cách hoạt động` khi đang ở vai trò `tutor`.
- **Sửa `client/src/components/SiteFooter.jsx`:** Dùng `useAuth()` và `getFooterExploreLinks(auth.user?.role)`.
- **Sửa `client/src/pages/TutorsPage.jsx`:** Trì hoãn gọi `/api/tutors` khi `auth.status === 'loading'` hoặc `role === 'tutor'`; render trạng thái kiểm tra phiên rồi chuyển hướng `<Navigate to="/posts" replace />` cho vai trò `tutor`.
- **Sửa `client/src/pages/HomePage.jsx`:** Không mount `<Resource path="/api/tutors/featured">` khi `auth.status === 'loading'` hoặc `role === 'tutor'`; hiển thị lối vào gia sư (`Nhu cầu học`, `Không gian gia sư`, `Kết nối`, `Token`) khi là `tutor`, và điều chỉnh CTA trang chủ cho `parent` đã đăng nhập.
- **Sửa `client/src/styles/pages.css`:** Thêm `.hero-tutor-actions`.
- **Cập nhật `docs/modules/search.md` và `docs/symbol-index.md`:** Đồng bộ mô tả phân tách vai trò và hàm mới.
- **Không xóa file nào.** Không sửa backend, `PostsPage.jsx` hay `TutorProfilePage.jsx`.

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **Symbol mới:** `canBrowseTutors`, `getPrimaryNavItems`, `getFooterExploreLinks` trong `client/src/utils/navigation.js`.
- **API call được bảo vệ theo vai trò:** `GET /api/tutors/featured` (`HomePage.jsx`) và `GET /api/tutors` (`TutorsPage.jsx`) chỉ chạy sau khi `auth.status !== 'loading'` và `canBrowseTutors(auth.user?.role)` đúng.

## Thay đổi dữ liệu, trạng thái và tương thích

- Không thay đổi schema MongoDB hay API server.
- Vẫn giữ nguyên khả năng xem `/tutors/:tutorId` (để gia sư xem trước hồ sơ công khai hoặc đọc qua liên kết trực tiếp mà không tự kết nối với chính mình).
- Chú thích chữ cũ trên `HomePage.jsx` ("khi tính năng được mở") được cập nhật thành "sau khi xác minh hồ sơ".

## Kiểm thử

- `npm run test --workspace @educonect/client`: **8/8 đạt** (1 `api.test.js` + 3 `navigation.test.js` + 4 `tutorFormat.test.js`).
- `npm run test --workspace @educonect/server`: **31/31 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 54 modules thành công).
- `git diff --check`: **Đạt** (exit code 0).
- **Chưa chạy:** Kiểm thử trình duyệt thật khi đăng nhập lần lượt các vai trò `parent`, `tutor` (và đổi vai trò Client tại `/account/profile`), tải lại `/tutors` và kiểm tra menu mobile ở `390px`.

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/search.md` và `docs/symbol-index.md`.
- **Nợ kỹ thuật còn mở sau UC3:**
  1. Tọa độ GPS (`coordinates`) chưa có trong `User.js` (thuộc phạm vi UC1).
  2. Trang đích `/posts` (`PostsPage.jsx`) khi gia sư bấm `Nhu cầu học` hoặc chuyển hướng từ `/tutors` hiện đang chờ backend API thật của **UC7 · Quản lý bài đăng**.
  3. Bảng điểm `tutorStats` thật chờ module **UC10 · Đánh giá, phản ánh và khiếu nại**.

## Bước tiếp theo & trạng thái ACCEPT

- **Đề xuất bước tiếp theo:** Chuyển sang **UC7 · Quản lý bài đăng** (Tác vụ 1: Backend schema/service/API `GET /api/posts`, `POST /api/posts`, `PATCH /api/posts/:id`, `POST /api/posts/:id/close`, lọc liên hệ bằng `hasContact`, phân tách nhu cầu phụ huynh / giới thiệu gia sư và kiểm thử) — đây cũng là phần phụ thuộc trực tiếp của nút **Nhu cầu học** (`/posts`) vừa mở cho gia sư. (Hoặc **UC9** / **UC10** / nâng cấp giao diện Admin độc lập nếu bạn ưu tiên khác.)
- **Trạng thái:** **Chờ ACCEPT** từ người dùng trước khi bắt đầu module tiếp theo.
