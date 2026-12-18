# 2026-12-18 · UC1 · accounts

- Thi · LIÊN TỤC. Thêm luồng khôi phục có điều kiện, mã ngẫu nhiên dùng một lần, lưu digest và hạn 15 phút, thu hồi phiên cũ bằng sessionVersion. Dashboard ưu tiên bảng giá. UC2 sửa regex tránh chặn câu kế tiếp.
- File và lý do: app, authRoutes, User, App, LoginPage, RecoveryPage, RealDashboardPage, services/connections, auth.integration.test và workflow.test.
- Hợp đồng: authRoutes.js POST /api/auth/recovery {email} → 202 hoặc 503 khi chưa có deliverReset trong createApp. POST /api/auth/reset {token,password} → 204, 400 nếu hết hạn/lặp. CSRF và rate limit. RecoveryPage tại /recovery kết nối từ LoginPage.
- Kiểm tra: npm test ban đầu 1 lỗi regex mã, sửa rồi đạt 13 client + 21 server. npm run lint, npm run build, npm run test:production và git diff --check đạt. Chrome 390 và 1440 trang khôi phục 503, lưu giá 350.000 và đọc lại dashboard đạt sau sửa selector QA khi đã có dòng.
- Đồng bộ modules/accounts.md và symbol-index.md. Nợ: Chưa có nhà cung cấp email, không gửi thư thật.
- Tiếp theo: Bổ sung UC8 khóa tài khoản. Không chờ ACCEPT.
