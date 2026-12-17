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

## Hợp đồng đề xuất cho ranking v1 · chưa triển khai

Các tên bên dưới dành cho thiết kế, chưa thuộc 10 endpoint hiện hữu. Quy tắc tính tại spec.md UC10, dữ liệu và cập nhật tại architecture.md.

| Đường dẫn đề xuất | Quyền, đầu vào | Đầu ra và nơi dùng |
|---|---|---|
| GET /api/tutors/featured | Công khai, nhu cầu tùy chọn | Danh sách thẻ trang chủ, tối đa 10 |
| GET /api/tutors | Công khai, lọc UC3, sort, cursor | items, nextCursor, asOf cho TutorsPage |
| GET /api/tutors/:id | Công khai nếu hợp lệ | Hồ sơ, ratingAvg, ratingCount, positiveRate, criteriaSummary cho TutorProfilePage |
| GET /api/posts | Công khai, tab và cursor | Bài được phép xem và tóm tắt sao tác giả nếu là gia sư |
| GET /api/me/tutor-ranking | Gia sư hiện tại | P, nhóm, thành phần, ngày hết phạt, computedAt, trạng thái đang tính lại |
| GET /api/admin/tutors/:id/ranking | Admin có quyền | Thành phần, lịch sử, quyết định liên quan, revision |
| PUT /api/teaching/:id/reviews/:periodKey | Phụ huynh thuộc lớp, CSRF, formVersion, answers và nhận xét | Upsert phiếu đúng kỳ, trả trạng thái cập nhật. Lặp cùng nội dung không tạo phiếu mới |

400 cho bộ lọc hoặc sao sai, 401 thiếu phiên riêng, 403 sai quyền, 404 hồ sơ ẩn trên tuyến công khai, 409 kỳ không hợp lệ. Khai báo featured trước :id. Không trả T, D, số vụ, vị trí chính xác hay điểm nội bộ cho client công khai.

| Hàm dự kiến | Nơi gọi và nhiệm vụ |
|---|---|
| scheduleRankRefresh(tutorId, reason, session) | UC4/5/6/8/10 đánh dấu cần tính lại trong transaction nguồn, mỗi thay đổi một lần |
| collectRankInputs(tutorId, asOf) | Worker đọc nguồn, loại trùng theo cặp, lấy khoản phạt và mốc kế tiếp |
| computeTutorRank(inputs, policy, asOf) | UC10 tính thuần cho một gia sư, trả điểm, thành phần và tier |
| rebuildTutorStats(tutorId, revision) | Cập nhật có điều kiện, ghi lịch sử và thông báo sau commit |
| selectFeatured, rankSearch, rankPosts | UC1/3/7 lọc quyền và tính theo kênh, trả danh sách phân trang |
| invalidateTutorViews(tutorId, revision) | Client dùng apiRequest làm mới dữ liệu và loại bản cũ |

## Mở rộng v2 · hợp đồng dự kiến, chưa có trong source

| API | Người gọi, dữ liệu và tác động |
|---|---|
| GET /api/teaching/:id/review-form | Phụ huynh thuộc lớp. Trả kỳ được phép, formVersion, năm dòng, gợi ý, minScored |
| PUT /api/teaching/:id/reviews/:periodKey | Mở rộng hợp đồng trên. answers, formVersion, comment, shareComment. Trả SCORED hoặc FEEDBACK_ONLY, điểm nullable. Kiểm tra phiên bản và khóa phiếu theo kỳ |
| GET /api/report-reasons | Theo ngữ cảnh tài khoản, bài hoặc kết nối. Trả đúng nhóm, mã, nhãn, điều kiện chứng cứ và phiên bản |
| POST /api/reports/evidence | Người gửi có quyền, lưu chứng cứ riêng và trả evidenceId đã kiểm tra, không mở chat file |
| POST /api/reports | contextId, occurredAt, policyVersion, items kèm evidenceIds. Xác minh quyền từng mục, chống gửi lặp |
| GET /api/admin/cases | Lọc theo vai trò bị phản ánh, nhóm, trạng thái, người xử lý và cursor. Trả danh sách, số lượng từng cụm theo mã vụ |
| GET /api/admin/cases/:id | Admin được cấp quyền. Trả từng mục, bằng chứng được phép, giải trình, lịch sử và tác động dự kiến |
| POST /api/admin/cases/:id/decisions | decisionVersion, kết luận từng mục, mã phân loại và lý do. Kiểm tra quyền, tạo phiên bản mới, kích hoạt cập nhật điểm theo nguồn |
| POST /api/admin/report-policies | Quản lý chính sách tạo phiên bản nháp hoặc công bố phiên bản sau khi duyệt. Kiểm tra ngày hiệu lực, lưu nhật ký |

Các thao tác ghi dùng phiên và CSRF. Sai dữ liệu trả lỗi theo trường, kèm vị trí items[i].evidenceIds nếu thiếu chứng cứ. Phân quyền 403, xung đột phiên bản 409. Không cho phép gửi ratingAvg, D, C hoặc P trực tiếp.

- scoreReview(form, answers) → trạng thái, scoreUnits, số dòng quan sát. UC10 gọi sau khi kiểm tra quyền.
- selectRepresentativeReview và aggregateCriteria → chọn một phiếu/cặp rồi tính S, N, G và mẫu số từng dòng. Dùng trước computeTutorRank.
- validateEvidence(items, context) → xác minh quyền sở hữu, ngữ cảnh và điều kiện từng mã.
- resolveIncident(caseItems, policy, asOf) → mức phạt tối đa của một sự việc, điều kiện K, thời điểm hết hạn và vai trò chịu tác động. UC10 ghi kết luận và gọi scheduleRankRefresh với khóa theo vai trò.
- computeParentCompliance → C và cờ cần duyệt bài. UC7 đọc quyền trước khi cho đăng.
