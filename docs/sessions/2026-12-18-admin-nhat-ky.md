# 2026-12-18 · Admin Tác vụ 6 · Nhật ký quản trị

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Triển khai nhật ký quản trị tổng hợp (`/admin/audit`) theo [admin.md](../modules/admin.md): ghi và đọc `actor`, đối tượng, loại thao tác, thời gian, lý do, trạng thái trước/sau đã lọc sạch dữ liệu nhạy cảm (`CCCD`, `CV`, `cookie`, mật khẩu, tệp riêng, `internalNote`, email, SĐT) và mã liên kết; kèm lọc, phân trang cursor và giao diện `/admin/audit`.
- **Kết quả thực tế:** Hoàn thành mở rộng `adminAudit.js`, endpoint `GET /api/admin/audit`, kiểm thử integration trên `MongoMemoryReplSet`, và trang `AdminAuditPage.jsx`. Đây là tác vụ cuối (6/6) của phần Admin được giao cho Duy Anh.

## File thêm / sửa / xóa

- **Sửa `server/src/services/adminAudit.js`:** Thêm `AUDIT_TARGET_TYPES`, `sanitizeAuditValue(value, depth)` (lọc lúc ghi và lúc đọc), `listAdminAudit(query)` tổng hợp từ `adminAudit`, `accountDecisions` và `verificationHistory`, làm giàu `actorName` từ `User` (chỉ đọc `name`), lọc `targetType`/`actorId`/`targetId`/`action`/`referenceId`/`from`/`to`/`q` và phân trang bằng `encodeCursor`/`decodeCursor`.
- **Sửa `server/src/routes/adminRoutes.js`:** Gắn `GET /api/admin/audit` với middleware `requirePermission('audit')`.
- **Thêm `server/test/adminAudit.test.js`:** Kiểm thử quyền `403`, loại bỏ hoàn toàn trường nhạy cảm khi ghi và đọc, tổng hợp 3 nguồn (`adminAudit`, `accountDecisions`, `verificationHistory`), lọc theo loại/ngày UTC+7/từ khóa, kiểm tra `400` khi tham số sai và phân trang cursor `limit=2`.
- **Thêm `client/src/pages/admin/AdminAuditPage.jsx`:** Bộ lọc đồng bộ URL, bảng lịch sử thao tác, xem chi tiết `before`/`after` dạng JSON đã lọc và nút `Tải thêm nhật ký`.
- **Sửa `client/src/pages/admin/AdminSectionPage.jsx` và `client/src/styles/admin.css`:** Nối `AdminAuditPage` cho `section === 'audit'` và bổ sung `.admin-audit-grid`, `.admin-audit-pre`.
- **Cập nhật `docs/modules/admin.md` và `docs/symbol-index.md`:** Đồng bộ hợp đồng và đánh dấu hoàn thành 6/6 tác vụ Admin của Duy Anh.
- **Không xóa file nào.**

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **Endpoint mới:** `GET /api/admin/audit` (`server/src/routes/adminRoutes.js`), gọi từ `AdminAuditPage.jsx`.
- **Symbol cập nhật / mới:** `AUDIT_TARGET_TYPES`, `sanitizeAuditValue`, `recordAdminAudit`, `listAdminAudit` (`server/src/services/adminAudit.js`), `AdminAuditPage` (`client/src/pages/admin/AdminAuditPage.jsx`).

## Thay đổi dữ liệu, trạng thái và tương thích

- Chỉ đọc bổ sung từ `accountDecisions` và `verificationHistory`, không làm thay đổi schema hay dữ liệu cũ; mọi bản ghi mới ghi qua `recordAdminAudit` tự động được làm sạch `before`/`after` trước khi lưu vào `adminAudit`.
- `verificationHistory` không trả mảng `documents` gốc mà chỉ tóm tắt `{ status, version, documentCount }`.

## Kiểm thử

- `node --test server/test/adminAudit.test.js`: **1/1 suite đạt**.
- `npm run test --workspace @educonect/server`: **39/39 đạt**.
- `npm run test --workspace @educonect/client`: **11/11 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 66 modules thành công).
- `git diff --check`: **Đạt** (chạy kiểm tra cuối sau khi cập nhật tài liệu).
- **Chưa chạy:** Kiểm thử trình duyệt thực tế trên UI `/admin/audit`.

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/admin.md` và `docs/symbol-index.md`.
- **Quyết định thiết kế:** Gộp đọc tại service từ `adminAudit`, `accountDecisions` và `verificationHistory` để không phải sửa code các module `accounts`/`verification` vốn thuộc phạm vi phân công khác. Khi lưu lượng nhật ký tăng cao ở giai đoạn tối ưu sau, có thể bổ sung chỉ mục `{ createdAt: -1 }` hoặc đồng bộ ghi thêm vào `adminAudit`.

## Bước tiếp theo & trạng thái ACCEPT

- **Hoàn thành 6/6 tác vụ Admin của Duy Anh** (`/admin/login` + `AdminLayout`, `dashboard` + biểu đồ doanh thu, `/admin/posts`, `/admin/report-policies`, `/admin/cases` + `/admin/refunds`, `/admin/audit`).
- **Gợi ý bước tiếp theo (chờ xác nhận hướng tiếp tục từ người dùng):** Nghiệm thu toàn bộ phần Admin đã làm, hoặc ghép tiếp các phần Client còn lại (ví dụ UC7 `/posts`, UC10 gửi đánh giá/tố cáo phía Client, hoặc nối `/admin/connections` & `/admin/support` khi có API tương ứng).
- **Trạng thái:** **Chờ ACCEPT** từ người dùng.
