# 2026-12-18 · Admin Tác vụ 4 · Cấu hình tố cáo

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Triển khai đầy đủ cấu hình tố cáo `/admin/report-policies` theo UC10.7–10.8 và `docs/modules/admin.md` (danh mục lý do tách riêng cho hai vai trò `tutor` / `parent`, mức phạt chuẩn `5 / 10 / 20`, xử lý mục `Khác`, tạo nháp từ mẫu chuẩn hoặc nhân bản phiên bản cũ, chỉnh sửa có khóa `editVersion`, công bố bất biến tự động ngừng bản đang áp dụng trước đó, và ngừng áp dụng thủ công có lý do bắt buộc).
- **Kết quả thực tế:** Hoàn thành service giao dịch `reportPolicies.js`, 6 endpoint `/api/admin/report-policies*`, bộ kiểm thử integration trên `MongoMemoryReplSet`, và giao diện `AdminPoliciesPage.jsx` gắn vào `/admin/report-policies`.

## File thêm / sửa / xóa

- **Thêm `server/src/services/reportPolicies.js`:** Cài đặt `DEFAULT_POLICY_REASONS` (`T01`–`T07` + `OTHER`, `P01`–`P06` + `OTHER`), chuẩn hóa & kiểm tra lý do, truy vấn bản đang áp dụng `getActiveReportPolicy`, vòng đời `draft -> published -> retired` trong `transaction()`, khóa đồng thời `editVersion` (`409`), khóa bất biến sau công bố (`409`), và ghi `recordAdminAudit` (`targetType: 'report_policy'`).
- **Sửa `server/src/routes/adminRoutes.js`:** Gắn 6 endpoint `/report-policies*` được bảo vệ bởi `requirePermission('policies')` và `protect` cho thao tác `POST`/`PATCH`.
- **Thêm `server/test/adminPolicies.test.js`:** Kiểm thử quyền `403`, mẫu chuẩn hai vai trò, kiểm tra mức phạt sai/`code` trùng/`countsTowardK` sai vai trò (`400`), khóa `editVersion` (`409`), bất biến `published` (`409`), nhân bản `sourcePolicyId` và công bố v2 tự động `retire` v1, ngừng áp dụng thủ công, và đủ 4 hành động trong `adminAudit`.
- **Thêm `client/src/pages/admin/AdminPoliciesPage.jsx`:** UI 2 tab `tutor` / `parent`, lọc trạng thái/từ khóa đồng bộ URL, khung bản đang áp dụng, trình sửa nháp bảng lý do (thêm/xóa dòng, chọn `5/10/20`, `durationDays`, `countsTowardK`), chế độ xem chi tiết bản bất biến, và hộp xác nhận lý do công bố / ngừng áp dụng.
- **Sửa `client/src/pages/admin/AdminSectionPage.jsx` và `client/src/styles/admin.css`:** Nối `AdminPoliciesPage` cho `section === 'report-policies'` và thêm style badge trạng thái + bảng chỉnh sửa lý do.
- **Cập nhật `docs/modules/admin.md` và `docs/symbol-index.md`:** Đồng bộ trạng thái và ký hiệu mới.
- **Không xóa file nào.**

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **Endpoints mới:** `GET /api/admin/report-policies`, `GET /api/admin/report-policies/:id`, `POST /api/admin/report-policies`, `PATCH /api/admin/report-policies/:id`, `POST /api/admin/report-policies/:id/publish`, `POST /api/admin/report-policies/:id/retire` (`server/src/routes/adminRoutes.js`), gọi từ `AdminPoliciesPage.jsx`.
- **Symbol mới:** `DEFAULT_POLICY_REASONS`, `SUBJECT_ROLES`, `POLICY_STATUSES`, `STANDARD_PENALTIES`, `validateReasons`, `parseEffectiveFrom`, `listReportPolicies`, `getReportPolicy`, `getActiveReportPolicy`, `createDraftPolicy`, `updateDraftPolicy`, `publishReportPolicy`, `retireReportPolicy` (`server/src/services/reportPolicies.js`), `AdminPoliciesPage` (`client/src/pages/admin/AdminPoliciesPage.jsx`).

## Thay đổi dữ liệu, trạng thái và tương thích

- Sử dụng collection `reportPolicies` và ghi nhật ký vào `adminAudit` (`targetType: 'report_policy'`); chưa chỉnh sửa hay di cư dữ liệu người dùng hoặc vụ việc cũ.
- Khi công bố một phiên bản mới cho `subjectRole`, phiên bản `published` trước đó của cùng vai trò chuyển sang `retired` nhưng vẫn giữ nguyên bản ghi và `reasons` để vụ việc lịch sử đối chiếu theo snapshot/version cũ.

## Kiểm thử

- `node --test server/test/adminPolicies.test.js`: **1/1 suite đạt** (test `UC10.7-10.8 Admin /api/admin/report-policies` chạy trên `MongoMemoryReplSet`).
- `npm run test --workspace @educonect/server`: **37/37 đạt**.
- `npm run test --workspace @educonect/client`: **11/11 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 63 modules thành công).
- `git diff --check`: **Đạt** (exit code 0).
- **Chưa chạy:** Kiểm thử UI trình duyệt thực tế cho `AdminPoliciesPage` và tích hợp `getActiveReportPolicy` vào biểu mẫu gửi tố cáo phía Client.

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/admin.md` và `docs/symbol-index.md`.
- **Quyết định thiết kế:** Tách `version` (phiên bản nghiệp vụ tăng dần theo `subjectRole`) khỏi `editVersion` (khóa lạc quan cho thao tác sửa/công bố/ngừng áp dụng) để tránh nhầm lẫn số hiệu phiên bản chính sách với xung đột chỉnh sửa đồng thời.
- **Nợ kỹ thuật / phần tiếp nối:** Hiện `getActiveReportPolicy` đã sẵn sàng trên server; khi triển khai Tác vụ 5 (`/admin/cases`) và luồng gửi tố cáo UC10 phía Client sẽ đọc cấu hình đang `published` từ helper này.

## Bước tiếp theo & trạng thái ACCEPT

- **Tác vụ tiếp theo (Admin · Tác vụ 5):** Triển khai xử lý vụ việc & kháng cáo (`/admin/cases` gọi `applyTutorIncident` và `scheduleRankRefresh`) và hoàn tiền vụ việc đã duyệt (`/admin/refunds` gọi `refundApprovedCase` của UC5) kèm API, kiểm thử giao dịch trên replica set và UI Admin.
- **Trạng thái:** **Chờ ACCEPT** từ người dùng trước khi chuyển sang Tác vụ 5.
