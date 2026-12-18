# 2026-12-18 · UC8 · security

- Thi · LIÊN TỤC. Admin có quyền accounts tra cứu chính xác theo mã, tên hoặc email. Khóa/mở Client có lý do và version. Ghi accountDecisions, tăng sessionVersion, giữ lý do khóa gia sư do incident. Không thể xử lý Admin.
- File và lý do: adminRoutes, app, AccountControl, RealDashboardPage và workflow.test.js.
- Hợp đồng: adminRoutes.createAdminRouter(protect) GET /api/admin/accounts?q= trả items với trạng thái và lịch sử. POST /api/admin/accounts/:id/status {status,version,reason} trả phiên bản mới. 400 thiếu lý do, 403 thiếu quyền, 409 bản cũ. AccountControl và AccountResults gọi từ dashboard.
- Kiểm tra: npm test 13 client + 22 server đạt. npm run lint, npm run build, npm run test:production và git diff --check đạt. Chrome headless 390/1440 tra cứu trống, khóa/mở trên DB test đạt.
- Đồng bộ modules/security.md và symbol-index.md. Nợ: Cần cấp quyền accounts, tokens, verification qua quản trị nội bộ. Chưa có phân trang lịch sử hoặc bộ lọc nâng cao.
- Tiếp theo: Ghép theo các quyết định còn mở. Không chờ ACCEPT.
