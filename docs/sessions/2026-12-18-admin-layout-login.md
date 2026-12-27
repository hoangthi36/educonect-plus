# 2026-12-18 · Admin Tác vụ 1 · Layout & đăng nhập quản trị

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Tách hoàn toàn khu vực quản trị `/admin/*` khỏi `PublicLayout` theo `docs/modules/admin.md`, xây dựng `AdminLayout` (sidebar 12 mục nhóm theo nghiệp vụ và lọc theo `user.permissions`, topbar có breadcrumb, menu thu gọn mobile, tài khoản nội bộ), trang đăng nhập quản trị riêng `/admin/login`, giữ quyền độc lập và tái sử dụng các component sẵn có (`AccountControl`, `Verification`, `Ledger`).
- **Kết quả thực tế:** Hoàn thành layout, điều hướng theo quyền, đăng nhập riêng, các trang `/admin` và 11 route con kèm unit test; không đụng tới backend hay giao diện Client.

## File thêm / sửa / xóa

- **Thêm `client/src/utils/adminNav.js`:** Định nghĩa `ADMIN_GROUPS`, `ADMIN_SECTIONS` (12 mục) và helper `hasAdminPermission`, `getVisibleAdminGroups`, `getAdminSectionMeta`, `findAdminSection`.
- **Thêm `client/src/utils/adminNav.test.js`:** 3 unit test kiểm tra lọc sidebar theo quyền, khớp route và tách biệt khỏi route Client.
- **Sửa `client/src/features/auth/RequireAuth.jsx`:** Bổ sung prop `loginPath = '/login'` để nhánh `/admin/*` chuyển hướng về `/admin/login?next=...` khi chưa đăng nhập.
- **Thêm `client/src/pages/admin/AdminLoginPage.jsx`:** Trang đăng nhập quản trị riêng, từ chối tài khoản không phải `admin` (tự logout nếu login nhầm tài khoản Client và báo lỗi, hiện `ForbiddenPage` nếu Client đang đăng nhập mở URL này).
- **Thêm `client/src/layouts/AdminLayout.jsx`:** Khung giao diện quản trị độc lập (sidebar cố định desktop, drawer mobile, phím `Escape` đóng menu, topbar breadcrumb và đăng xuất về `/admin/login`).
- **Thêm `client/src/pages/admin/AdminOverviewPage.jsx`:** Trang `/admin` đọc `GET /api/admin/summary` qua `useResource`/`Result`, liệt kê lối vào nhanh theo quyền và ghi chú chờ Tác vụ 2.
- **Thêm `client/src/pages/admin/AdminSectionPage.jsx`:** Điều phối 11 route con (`/admin/parents`, `tutors`, `verifications`, `posts`, `connections`, `tokens`, `refunds`, `cases`, `report-policies`, `support`, `audit`) và `*` (`not-found`), kiểm tra `hasAdminPermission` trước khi render `AccountControl`, `Verification admin`, `Ledger audit` hoặc trạng thái chờ triển khai.
- **Thêm `client/src/styles/admin.css`:** Style layout quản trị và responsive `@media (max-width: 960px)` / `640px`.
- **Sửa `client/src/App.jsx`:** Import `admin.css`, tách `/admin/login` và `/admin/*` ra khỏi `PublicLayout`.
- **Cập nhật `docs/modules/admin.md` và `docs/symbol-index.md`:** Đồng bộ cấu trúc điều hướng và ký hiệu mới.
- **Không xóa file nào.** Không sửa `server/` hay `RealDashboardPage.jsx`.

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **API sử dụng:** `GET /api/admin/summary` (`AdminOverviewPage.jsx`), `POST /api/auth/login` & `POST /api/auth/logout` (`AdminLoginPage.jsx`, `AdminLayout.jsx`), cùng các endpoint sẵn có qua `AccountControl`, `Verification`, `Ledger`.
- **Symbol mới:** `ADMIN_GROUPS`, `ADMIN_SECTIONS`, `hasAdminPermission`, `getVisibleAdminGroups`, `getAdminSectionMeta`, `findAdminSection`, `AdminLayout`, `AdminLoginPage`, `AdminOverviewPage`, `AdminSectionPage`; cập nhật `RequireAuth` thêm `loginPath`.

## Thay đổi dữ liệu, trạng thái và tương thích

- Không thay đổi database hay API backend.
- Khóa quyền UI dùng chung chuẩn `adminPermissions` đã có trên `User.js` (`accounts`, `verification`, `tokens`) và đặt tên khóa dự kiến nhất quán cho các mục sắp triển khai (`posts`, `connections`, `refunds`, `cases`, `policies`, `support`, `audit`).
- Tuyến Client `/login` vẫn giữ `dashboardPathForRole('admin') -> '/admin'` để không làm gãy luồng test hoặc bookmark cũ của admin.

## Kiểm thử

- `npm run test --workspace @educonect/client`: **11/11 đạt** (1 `api.test.js` + 3 `adminNav.test.js` + 3 `navigation.test.js` + 4 `tutorFormat.test.js`).
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 60 modules thành công).
- `git diff --check`: **Đạt** (exit code 0).
- **Chưa chạy:** `npm run test --workspace @educonect/server` (không sửa backend ở tác vụ này) và kiểm thử trình duyệt thật ở `390px` / `1440px` cho luồng `/admin/login`, drawer mobile, chuyển trang giữ quyền và `403`.

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/admin.md` và `docs/symbol-index.md`.
- **Nợ kỹ thuật / phần tiếp nối:**
  1. `AdminOverviewPage` mới dùng `GET /api/admin/summary`; chưa có số chờ duyệt, biểu đồ doanh thu bán Token 12 tháng hay chỉ số kết nối – chất lượng (Tác vụ 2).
  2. Các mục `/admin/posts`, `/admin/report-policies`, `/admin/cases`, `/admin/refunds`, `/admin/audit`, `/admin/connections`, `/admin/support` hiện đang ở trạng thái chờ API & giao diện riêng (Tác vụ 3–6).
  3. Cần kiểm tra thống nhất tên các khóa quyền mới (`posts`, `connections`, `refunds`, `cases`, `policies`, `support`, `audit`) với Thi khi cấp quyền nội bộ trong Tác vụ 2–5.

## Bước tiếp theo & trạng thái ACCEPT

- **Tác vụ tiếp theo (Admin · Tác vụ 2):** Triển khai backend `GET /api/admin/dashboard` (đếm tài khoản phân tách vai trò kép + tổng duy nhất loại admin, tổng hợp doanh thu bán Token 12 tháng theo `Asia/Ho_Chi_Minh` từ collection `payments`, hàng chờ theo thời gian và chỉ số kết nối – chất lượng) cùng giao diện 4 hàng + biểu đồ cột tương tác và bảng số liệu thay thế tại `AdminOverviewPage.jsx` + test tích hợp.
- **Trạng thái:** **Chờ ACCEPT** từ người dùng trước khi chuyển sang Tác vụ 2.
