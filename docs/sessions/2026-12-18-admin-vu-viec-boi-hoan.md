# 2026-12-18 · Admin Tác vụ 5 · Vụ việc & bồi hoàn

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Triển khai xử lý tố cáo & khiếu nại (`/admin/cases`) gọi `applyTutorIncident` + `scheduleRankRefresh` (UC10) và hàng chờ bồi hoàn (`/admin/refunds`) gọi `refundApprovedCase` (UC5) theo đúng [admin.md](../modules/admin.md).
- **Kết quả thực tế:** Hoàn thành `adminCases.js`, `adminRefunds.js`, 14 endpoint mới trên `adminRoutes.js`, bộ test integration trên `MongoMemoryReplSet`, và 2 trang UI `AdminCasesPage.jsx`, `AdminRefundsPage.jsx`. Không sửa `User.js`, `tokens.js`, `verification.js` hay `adminDashboard.js`.

## File thêm / sửa / xóa

- **Thêm `server/src/services/adminCases.js`:** Quản lý vòng đời `moderationCases`, lấy danh mục lý do từ `getActiveReportPolicy`/`DEFAULT_POLICY_REASONS` (bỏ qua mọi mức phạt client tự gửi), xem trước ảnh hưởng (`D`, `K`, ngưỡng 4 vụ, `C`), nhận xử lý, yêu cầu bổ sung, gộp trùng, kết luận từng mục, phân loại lại `OTHER`, gọi `applyTutorIncident` trong `transaction()`, lưu `caseDecisions` bất biến, gửi `notify`, và ghi `recordAdminAudit`.
- **Thêm `server/src/services/adminRefunds.js`:** Quản lý hàng chờ `refundRequests`, duyệt 3 điều kiện UC5 (`parentConfirmed`, `tutorConfirmed`, `evidenceVerified`), bác kèm lý do, thực thi `refundApprovedCase` với idempotency & giữ trạng thái `pending_execution` kèm `attempts`/`lastError` khi thất bại, gửi `notify` (`tokenRefunded`), và ghi `recordAdminAudit`.
- **Sửa `server/src/routes/adminRoutes.js`:** Gắn nhóm `/api/admin/cases*` (quyền `cases`) và `/api/admin/refunds*` (quyền `refunds`) với CSRF `protect` cho mọi thao tác `POST`.
- **Thêm `server/test/adminCasesRefunds.test.js`:** Kiểm thử tách quyền `403`, luồng vụ việc gia sư (`T01`+`T02`, khóa `409`, `applyTutorIncident`, `rankingJobs`, khiếu nại `parentCaseId`, đảo quyết định, gộp trùng), vụ việc phụ huynh (`P03` -> `C = 90`), luồng bồi hoàn UC5 (bác, duyệt thiếu cờ -> execute `403` giữ `pending_execution`, duyệt đủ -> execute `200` cộng ví & idempotent, chặn trùng `connectionId` `409`), và kiểm tra khớp `GET /api/admin/dashboard`.
- **Thêm `client/src/pages/admin/AdminCasesPage.jsx` và `client/src/pages/admin/AdminRefundsPage.jsx`:** UI quản lý vụ việc & hàng chờ bồi hoàn tách biệt theo quyền.
- **Sửa `client/src/pages/admin/AdminSectionPage.jsx` và `client/src/styles/admin.css`:** Nối 2 trang vào `/admin/cases` và `/admin/refunds`, bổ sung style thống kê gọn, timeline quyết định, khung xem trước ảnh hưởng và badge trạng thái.
- **Cập nhật `docs/modules/admin.md` và `docs/symbol-index.md`:** Đồng bộ hợp đồng và tiến độ.
- **Không xóa file nào.**

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **Endpoints `/api/admin/cases*` (quyền `cases`):** `GET /cases`, `GET /cases/:id`, `POST /cases`, `POST /cases/:id/assign`, `POST /cases/:id/supplement`, `POST /cases/:id/preview`, `POST /cases/:id/decide`, `POST /cases/:id/reverse`, `POST /cases/:id/merge` (`server/src/routes/adminRoutes.js`), gọi từ `AdminCasesPage.jsx`.
- **Endpoints `/api/admin/refunds*` (quyền `refunds`):** `GET /refunds`, `GET /refunds/:id`, `POST /refunds`, `POST /refunds/:id/approve`, `POST /refunds/:id/execute`, `POST /refunds/:id/reject` (`server/src/routes/adminRoutes.js`), gọi từ `AdminRefundsPage.jsx`.
- **Tái sử dụng:** `applyTutorIncident` (`verification.js`), `refundApprovedCase` (`tokens.js`), `getActiveReportPolicy`/`DEFAULT_POLICY_REASONS` (`reportPolicies.js`), `recordAdminAudit` (`adminAudit.js`).

## Thay đổi dữ liệu, trạng thái và tương thích

- Sử dụng các collection `moderationCases`, `caseDecisions`, `refundRequests`, `incidentEffects`, `rankingJobs`, `tokenLedger`, `notifications`, `adminAudit` và trường `tutorIncidents` trên `User`.
- Đảm bảo khớp bộ lọc đếm của `adminDashboard.js`: `moderationCases.status` mở gồm `'open' | 'in_review' | 'pending_supplement'`, `decision === 'confirmed'` cho số vụ có căn cứ, và `refundRequests.status` chờ gồm `'pending' | 'pending_execution'`.

## Kiểm thử

- `node --test server/test/adminCasesRefunds.test.js`: **1/1 suite đạt** (kiểm thử toàn trình UC10 & UC5 trên `MongoMemoryReplSet`).
- `npm run test --workspace @educonect/server`: **38/38 đạt**.
- `npm run test --workspace @educonect/client`: **11/11 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 65 modules thành công).
- `git diff --check`: **Đạt** (chạy sau bước đồng bộ tài liệu).
- **Chưa chạy:** Kiểm thử trình duyệt thực tế cho `AdminCasesPage` / `AdminRefundsPage` và luồng người dùng cuối tự gửi tố cáo UC10 từ Client.

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/admin.md` và `docs/symbol-index.md`.
- **Quyết định thiết kế:** Để `GET /api/admin/cases` trả sẵn `reasonCatalog` cho Admin có quyền `'cases'` nhằm tránh buộc quyền chéo `'policies'` khi xử lý vụ việc.
- **Nợ kỹ thuật / phần tiếp nối:** Hiện đã có đủ dữ liệu `adminAudit` phát sinh từ các tác vụ bài đăng, cấu hình tố cáo, vụ việc và bồi hoàn; Tác vụ 6 sẽ mở màn hình `/admin/audit` tổng hợp để tra cứu và lọc theo quyền.

## Bước tiếp theo & trạng thái ACCEPT

- **Tác vụ tiếp theo (Admin · Tác vụ 6):** Triển khai nhật ký quản trị `/admin/audit` (`GET /api/admin/audit` với phân trang/bộ lọc `actorId`, `targetType`, `targetId`, `action`, `from`/`to`, lọc sạch dữ liệu nhạy cảm theo `admin.md`, kèm kiểm thử API và `AdminAuditPage.jsx`).
- **Trạng thái:** **Chờ ACCEPT** từ người dùng trước khi chuyển sang Tác vụ 6.
