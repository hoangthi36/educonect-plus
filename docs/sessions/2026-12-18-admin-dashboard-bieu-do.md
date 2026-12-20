# 2026-12-18 · Admin Tác vụ 2 · Dashboard & biểu đồ doanh thu

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Xây dựng API `GET /api/admin/dashboard` và nâng cấp `/admin` đủ 4 hàng theo `docs/modules/admin.md`, gồm đếm người dùng tách vai trò kép, biểu đồ cột doanh thu bán Token theo tháng (`Asia/Ho_Chi_Minh`) có tooltip & bảng số liệu thay thế, hàng chờ theo thời gian và chỉ số kết nối – chất lượng.
- **Kết quả thực tế:** Hoàn thành API tổng hợp, bộ kiểm thử unit + integration và giao diện dashboard 4 hàng; giữ nguyên `/api/admin/summary` và kiểm tra toàn bộ test server/client đạt.

## File thêm / sửa / xóa

- **Thêm `server/src/services/adminDashboard.js`:** Cài đặt `getVietnamYearMonth`, `formatYearMonth`, `shiftYearMonth`, `monthStartUtc`, `buildMonthRange`, `aggregateMonthlyRevenue`, `getAdminDashboard`.
- **Sửa `server/src/routes/adminRoutes.js`:** Gắn route `GET /api/admin/dashboard` (giữ nguyên `/summary`, `/accounts`, `/accounts/:id/status`).
- **Thêm `server/test/adminDashboard.test.js`:** 4 test (unit cho dải tháng & giao tháng UTC+7 / gộp 600.000đ loại trùng & đơn chờ; integration cho 401/403, đếm tài khoản 2 vai trò, ẩn doanh thu thiếu quyền `tokens`, và 400 tham số sai).
- **Thêm `client/src/components/admin/RevenueChart.jsx`:** Biểu đồ cột CSS/HTML thuần có tooltip, bấm cột mở `/admin/tokens?month=...` và bảng số liệu thay thế.
- **Sửa `client/src/pages/admin/AdminOverviewPage.jsx`:** Đọc `/api/admin/dashboard` qua `Result`, chọn khoảng 3/6/12/24 tháng trên URL và render đủ 4 hàng theo `admin.md`.
- **Sửa `client/src/pages/admin/AdminSectionPage.jsx`:** Hiển thị ngữ cảnh `?month=YYYY-MM` khi chuyển từ cột biểu đồ sang `/admin/tokens`.
- **Sửa `client/src/styles/admin.css`:** Bổ sung style cho toolbar, thẻ hàng 1, biểu đồ cột doanh thu, bảng thay thế và lưới chất lượng hàng 4.
- **Cập nhật `docs/modules/admin.md` và `docs/symbol-index.md`:** Đồng bộ API, hàm và UI mới.
- **Không xóa file nào.**

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **Endpoint mới:** `GET /api/admin/dashboard` (`server/src/routes/adminRoutes.js`), được gọi bởi `AdminOverviewPage.jsx`.
- **Hàm export mới:** `DASHBOARD_TIMEZONE`, `getVietnamYearMonth`, `formatYearMonth`, `shiftYearMonth`, `monthStartUtc`, `buildMonthRange`, `aggregateMonthlyRevenue`, `getAdminDashboard` tại `server/src/services/adminDashboard.js`; `RevenueChart` tại `client/src/components/admin/RevenueChart.jsx`.

## Thay đổi dữ liệu, trạng thái và tương thích

- Không sửa đổi schema Mongoose (`User.js`) hoặc ghi thêm dữ liệu; chỉ đọc `users`, `verification`, `moderationCases`, `posts`, `payments`, `refundRequests`, `teachingRecords`, `tokenLedger`.
- Tương thích ngược hoàn toàn với `GET /api/admin/summary`.
- Doanh thu chỉ tính các đơn `payments` có `status === 'paid'` và `currency === 'VND'`, nêu rõ trạng thái chưa có cổng đối soát tự động (VietQR / đảo tiền thực tế).

## Kiểm thử

- `node --test server/test/adminDashboard.test.js`: **4/4 đạt**.
- `npm run test --workspace @educonect/server`: **35/35 đạt** (không ảnh hưởng các test auth/workflow/tutors sẵn có).
- `npm run test --workspace @educonect/client`: **11/11 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 61 modules thành công).
- `git diff --check`: **Đạt** (exit code 0).
- **Chưa chạy:** Kiểm thử trên trình duyệt thật với dữ liệu thực tế từ `payments`/`teachingRecords`/`moderationCases`, và kiểm thử tích hợp callback đảo giao dịch từ cổng thanh toán thật (hiện chưa tích hợp).

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/admin.md` và `docs/symbol-index.md`.
- **Nợ kỹ thuật / phần tiếp nối:**
  1. Khi có bảng/API `GET /api/tokens/audit?month=YYYY-MM` (thuộc phần UC5 của Thi), cần nối bộ lọc `month` thực tế trên `/admin/tokens` thay vì chỉ hiện banner ngữ cảnh tháng.
  2. Chưa có dữ liệu thật trong `posts`, `moderationCases`, `refundRequests` nên các chỉ số tương ứng trên dashboard sẽ tăng tự động sau Tác vụ 3–5.

## Bước tiếp theo & trạng thái ACCEPT

- **Tác vụ tiếp theo (Admin · Tác vụ 3):** Triển khai quản lý bài đăng `/admin/posts` và mô hình/service dùng chung chuẩn bị cho UC7 (2 tab Nhu cầu phụ huynh & Quảng cáo/ưu đãi gia sư, lọc tác giả/môn/khu vực/trạng thái/ngày, thêm/sửa/duyệt/ẩn/xóa mềm/khôi phục có version & lý do, chặn liên hệ `hasContact`, ghi audit) kèm unit + integration test.
- **Trạng thái:** **Chờ ACCEPT** từ người dùng trước khi chuyển sang Tác vụ 3.
