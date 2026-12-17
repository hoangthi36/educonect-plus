# Chỉ mục API và luồng dữ liệu

Mốc kiểm kê 17/12/2026. Đối chiếu trực tiếp server/src/app.js và server/src/routes. Các đường dẫn dưới đây là đường dẫn từ root repo. Chưa có API thật cho chat, thanh toán, Token, lớp, bài đăng, tìm kiếm, đánh giá, tải giấy tờ hoặc khôi phục mật khẩu.

## HTTP hiện có

| Phương thức và đường dẫn | Đầu vào, quyền | Kết quả và nơi xử lý |
|---|---|---|
| GET /api/health | Công khai | status ok, app.js |
| GET /api/ready | Công khai | isDatabaseReady → 200 ready hoặc 503 not_ready |
| GET /api/auth/csrf | Phiên trình duyệt | issueCsrfToken → csrfToken |
| POST /api/auth/register | name, email, password, role parent hoặc tutor | validateRegistration → hashPassword → User.create → 201 user. Đăng nhập riêng |
| POST /api/auth/login | email, password | validateLogin → verifyPassword → regenerateSession → saveSession → user |
| GET /api/auth/me | requireAuth | user của phiên |
| POST /api/auth/logout | Cookie và CSRF | destroySession, xóa cookie, 204 |
| GET /api/me/profile | requireAuth | user đã lọc của chính chủ |
| PATCH /api/me/profile | requireAuth, các trường sửa | validateProfilePatch → User.findByIdAndUpdate → user mới |
| GET /api/admin/summary | requireAuth + requireRole('admin') | User.aggregate → users gồm total, parent, tutor, admin |

Các đường ghi hiện tại dùng createMutationProtection và header x-csrf-token. Đăng ký và đăng nhập có giới hạn tần suất. PATCH nhận name, phone, location, headline. Tutor thêm subjects, sessionFee (150.000–250.000), sessionDurationMinutes (30–240). Đây là ràng buộc mã cũ cần đối chiếu khi chuyển sang bảng giá theo môn.

## Client → API → dữ liệu

| File | Symbol | Nhiệm vụ |
|---|---|---|
| client/src/features/auth/api.js | apiRequest(path, options), ApiError | fetch same-origin, mã hóa body JSON, đọc payload, chuyển lỗi thành status, code, fields |
| client/src/features/auth/AuthContext.jsx | AuthProvider, useAuth, refresh | Nạp /api/auth/me, trả trạng thái loading, guest, authenticated hoặc error |
| Cùng file | getCsrfToken, mutate, register, login, logout, updateProfile | Lấy CSRF, gửi yêu cầu ghi, cập nhật state sau login, logout và PATCH. Các helper nội bộ chỉ dùng trong provider |
| Cùng file và RequireAuth.jsx | dashboardPathForRole, RequireAuth | Chọn trang đích và giới hạn route UI |
| client/src/pages/RealDashboardPage.jsx | RealDashboardPage | Đọc /api/admin/summary cho admin |
| client/src/fixtures/publicData.js và client/src/utils/filterTutors.js | tutors, posts, subjectOptions, locationOptions, filterTutors, normalize | Nguồn mẫu. Lọc subject, location, maxPrice tại client |
| client/src/features/demo/DemoStore.jsx | DemoProvider, useDemo, send, setPersona, resetDemo | Gửi action trong demo, đổi góc nhìn và đặt lại dữ liệu |
| client/src/features/demo/demoReducer.js | createInitialDemoState, demoReducer, hasProcessed, ledgerEntry | Tạo state, xử lý action, nhận diện lặp và mô phỏng sổ Token |

## Server

Các đường dẫn sau tính từ server/src/.

| File | Symbol và luồng |
|---|---|
| vercelHandler.js, app.js | api/index.js gọi createVercelHandler → normalizeVercelApiRequest → readConfig → connectDatabase → createApp |
| config/env.js, config/database.js | loadRootEnv, readConfig, connectDatabase, getDatabaseClient, isDatabaseReady, disconnectDatabase |
| middleware/auth.js | requireAuth đọc session.userId, tải User và gán req.authUser. requireRole kiểm tra role |
| middleware/security.js, rateLimits.js | issueCsrfToken, createMutationProtection, createLoginLimiter, createRegisterLimiter |
| routes/authRoutes.js, profileRoutes.js, adminRoutes.js | createAuthRouter, createProfileRouter, createAdminRouter gắn vào ba prefix trong app.js |
| utils/validation.js, password.js | normalizeEmail, validateRegistration, validateLogin, validateProfilePatch, hashPassword, verifyPassword |
| models/User.js, utils/safeUser.js | User → toSafeUser. Có email và điện thoại riêng, không dùng làm hồ sơ công khai |
| middleware/asyncHandler.js, errorHandler.js | asyncHandler chuyển lỗi về middleware, notFoundApi và errorHandler trả lỗi |

Các route UI tại client/src/App.jsx gồm /, /tutors, /tutors/:tutorId, /posts, /demo, /login, /register, /support, /account/profile, /parent/dashboard, /tutor/dashboard, /tutor/credits và /admin. /support dùng StatusPage. /admin hiện dùng RealDashboardPage trong PublicLayout.

Khi thêm hoặc sửa API, cập nhật phương thức, path, quyền, dữ liệu vào/ra, lỗi, nơi gọi và file định nghĩa. Khi bỏ symbol, loại khỏi bảng hiện hành và ghi tên cũ trong session.
