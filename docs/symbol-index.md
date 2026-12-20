# Hợp đồng mục tiêu 18/12/2026

Phần kiểm kê 17/12 bên dưới là lịch sử. Các mục đã triển khai ngày 18/12 tại máy cần giữ nguyên và kiểm chứng trước khi sửa. Bảng dưới đề xuất giao diện tích hợp. Ưu tiên tái sử dụng route, service và kiểu ID đã có. Đối chiếu và thay tên đề xuất bằng tên thực khi triển khai.

| Caller → hợp đồng | Dữ liệu, quyền và tác động |
|---|---|
| Chat → connection:join | connectionId, afterSequence → quyền thành viên, mốc sequence hoặc lỗi |
| Chat → message:send | requestId, connectionId, text → ACK sau lưu gồm messageId, sequence, createdAt hoặc lỗi có mã |
| Server → message:created | Tin đã ghi, chỉ đúng cặp. Client hợp nhất theo ID |
| Server → connection:changed, proposal:changed, teaching:changed | ID, phiên bản, trạng thái cho đúng cặp. Nạp lại khi có khoảng trống |
| Server → token:changed | Chỉ chủ ví, báo phiên bản cần tải lại |
| Form UC8 → submitVerification | Tham chiếu bộ ảnh, CCCD, CV thuộc người nộp, version → mã hồ sơ, trạng thái |
| Admin → reviewVerification | ID hồ sơ, version, kết quả từng mục, lý do → trạng thái, thông báo, quyền |
| Bảng tin → listPosts | Loại bài, bộ lọc, cursor → bài được phép xem, cursor tiếp |
| Dashboard → GET /api/admin/dashboard | Quyền thống kê, from/to → mốc chụp, đếm theo vai trò, hàng chờ và doanh thu theo tháng nếu có quyền tài chính |
| Admin → /api/admin/parents, /tutors, /posts dưới cùng tiền tố | GET danh sách hoặc chi tiết, POST tạo, PATCH theo ID và version, DELETE mềm, POST khôi phục theo ID. Kiểm tra phạm vi, lý do và ghi audit |
| Admin → decideCase, publishPolicy, executeRefund | Quyền tách biệt, mã vụ hoặc chính sách, phiên bản, lý do, khóa lặp → kết luận, phiên bản có hiệu lực hoặc tham chiếu sổ UC5 |

Phân biệt lỗi chưa đăng nhập, sai quyền, dữ liệu không hợp lệ, xung đột phiên bản, quá hạn mức và dịch vụ tạm ngừng. Khi sửa code bổ sung vị trí file, tên hàm, caller, đường dẫn thực, guard, kiểu lỗi. Xóa các mục demo khỏi danh sách đang dùng sau khi gỡ mã.

# Chỉ mục API và luồng dữ liệu

Mốc kiểm kê 17/12/2026. Đối chiếu trực tiếp server/src/app.js và server/src/routes. Các đường dẫn dưới đây là đường dẫn từ root repo. Các mục triển khai ngày 18/12 ở cuối file thay thế thông tin kiểm kê cũ.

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
| client/src/pages/RealDashboardPage.jsx | RealDashboardPage | Đọc kết nối, lớp, thông báo, bài hoặc ví theo vai trò Client |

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

Các route UI tại client/src/App.jsx gồm /, /tutors, /tutors/:tutorId, /posts, /login, /register, /support, /account/profile, /parent/dashboard, /tutor/dashboard, /tutor/credits và /admin. /support dùng SupportPage. /admin/login và /admin/:area? tách khỏi PublicLayout, AdminLayout đọc quyền phiên.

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

## Mở rộng v2 · thiết kế tham khảo, xem API thực tế cuối file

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

## UC1 · accounts · 18/12/2026

Đã tách hồ sơ theo phiên. User.role và profile gốc giữ nguyên. otherProfile chỉ dành cho Client còn lại. Hồ sơ cũ giữ giá đơn, bảng offers mới không tự suy diễn. Thêm hồ sơ cần khu vực, gia sư thêm dòng giá. Chặn tự cấp Admin, hai lệnh tạo cùng lúc chỉ một thành công.

profileRoutes.js POST /api/me/profile/roles {role,profile} và /switch {role} → user. AuthContext.changeRole gọi từ AccountProfilePage. CSRF, 400 trường sai, 403 thiếu quyền, 409 trùng hoặc tab cũ. middleware/auth.requireAuth dùng session.activeRole và version. safeUser.rolesOf/profileOf/toSafeUser lọc theo vai trò. PATCH /api/me/profile hỗ trợ offers[{subject,level,fee,minutes,availability}] và thông tin nghề nghiệp. Admin summary tính cả hai hồ sơ, tổng theo tài khoản.

## UC8 · security · 18/12/2026

Hồ sơ nộp theo phiên bản, ảnh chụp thông tin, trạng thái từng tệp và kết luận riêng, lịch sử và thông báo trong transaction. Tệp MongoDB riêng, kiểm tra chủ sở hữu và quyền verification khi tải. Bốn incident riêng khóa vai trò gia sư, đảo kết luận theo revision.

routes/verification.js verificationRouter tại /api/verification: GET hồ sơ, POST {files,version}, POST /files/:kind dạng binary ≤3 MB, GET /files/:id bản gốc hiện hành. GET /queue và POST /:id/decision {version,documents,status,reason} cần adminPermissions verification. 400 thiếu CCCD/lý do, 403 sai quyền, 404 tệp cũ, 409 bản cũ. services/verification.js applyTutorIncident nhận sự kiện nội bộ UC10, verifiedTutor lọc quyền. services/domain.js transaction, notify, scheduleRankRefresh dùng chung.

## UC5 · tokens · 18/12/2026

Số dư mặc định 0, tokenBalances, tokenHolds và tokenLedger ghi cùng transaction. ID theo loại và mã gốc, khoản giữ chỉ trả hoặc dùng một lần. Bồi hoàn giữ nguyên số đã dùng và đánh dấu tính lại điểm.

services/tokens.js postTokens({type,reference,tutorId,parentId,caseId},session), readWallet, refundApprovedCase(caseId,session) nội bộ. routes/tokens.js GET /api/tokens?reference= cho gia sư → wallet, items. GET /api/tokens/audit?code= cho admin quyền tokens → items. 403 sai quyền, 409 xung đột/thiếu số dư.

## UC4 · payments · 18/12/2026

Đã có lõi tạo đơn 300.000 VND/2 Token và ghi có một lần, chỉ gọi trong test. Tham chiếu hoặc tiền sai chuyển review. Payment và UC5 commit cùng nhau. Giao diện thật chỉ tra cứu, không nhận chuyển tiền.

services/payments.js createOrder(tutorId,requestId) → order, reconcileTransfer({transferId,code,amount,currency,confirmed}) nội bộ → trạng thái, 409 khi trùng khác dữ liệu. routes/tokens.js GET /api/tokens/package và /orders/:code cho gia sư, 404 nếu khác chủ. TutorCreditsPage.Package/Order gọi qua useResource.

## UC2 · connections · 18/12/2026

Hai bên gửi, chỉ người nhận đồng ý hoặc từ chối. Cặp có một kết nối mở. Chat lưu MongoDB, đồng bộ qua Socket.IO, khôi phục theo sequence. Trước xác nhận chỉ text và regex, lọc cả đề xuất. Xác nhận đúng phiên bản dùng hold, tạo teachingRecords, báo UC10 trong transaction. Sau đó mở liên hệ tự nguyện, JPG, PNG, PDF riêng theo cặp.

routes/connections.js và services/connections.js tại /api/connections. GET danh sách của vai trò, GET /tutors cho parent, POST {targetId,requestId} → sendRequest. POST /:id/actions {action,version,proposalId?,content?,schedule?,fee?} → transition. GET /:id/messages?after=, POST {text,requestId} → sendMessage. POST /:id/files binary với x-request-id, GET /:id/files/:file. 400 dữ liệu/hasContact, 403 sai quyền, 404 ngoài cặp, 409 phiên bản/hold.

## UC6 · teaching · 18/12/2026

UC2 tạo một teachingRecords active theo connectionId. Một bên kết thúc chuyển ended, lưu người và thời điểm, bỏ nhắc kỳ, không hoàn Token. Phụ huynh nộp đủ 5 mục hoặc null cùng phản hồi. Gia sư phải nêu lý do riêng và tạo yêu cầu cuối. Ghi finalReviewInputs chờ UC10, không tự tính điểm.

routes/teaching.js và services/teaching.js GET /api/teaching và /notifications theo vai trò chủ cặp. POST /:id/end với reason hoặc review → endTeaching trả status, endedBy, endedAt. POST /:id/final phụ huynh → submitFinal 204. finalResponse kiểm tra criteria-v2. mayRemind kiểm tra lớp đang dạy. 400 thiếu dữ liệu, 403 sai quyền, 404 ngoài cặp, 409 phiên bản/kỳ.

## UC1 · accounts · 18/12/2026

Thêm luồng khôi phục có điều kiện, mã ngẫu nhiên dùng một lần, lưu digest và hạn 15 phút, thu hồi phiên cũ bằng sessionVersion. Dashboard ưu tiên bảng giá. UC2 sửa regex tránh chặn câu kế tiếp.

authRoutes.js POST /api/auth/recovery {email} → 202 hoặc 503 khi chưa có deliverReset trong createApp. POST /api/auth/reset {token,password} → 204, 400 nếu hết hạn/lặp. CSRF và rate limit. RecoveryPage tại /recovery kết nối từ LoginPage.

## UC8 · security · 18/12/2026

Admin có quyền accounts tra cứu chính xác theo mã, tên hoặc email. Khóa/mở Client có lý do và version. Ghi accountDecisions, tăng sessionVersion, giữ lý do khóa gia sư do incident. Không thể xử lý Admin.

adminRoutes.createAdminRouter(protect) GET /api/admin/accounts?q= trả items với trạng thái và lịch sử. POST /api/admin/accounts/:id/status {status,version,reason} trả phiên bản mới. 400 thiếu lý do, 403 thiếu quyền, 409 bản cũ. AccountControl và AccountResults gọi từ dashboard.

## UC2 · connections · 18/12/2026

Mã chống gửi lặp nằm trong connectionRequests và messageRequests. Mã kết nối và tin nhắn công khai trong cặp dùng UUID máy chủ. Trả lại kết quả cũ khi retry. Phân biệt lớp đã nghỉ và khoản giữ trong phòng chat.

services/connections.js sendRequest và sendMessage giữ nguyên HTTP, tách requestId khỏi _id, chống rò liên hệ qua khóa do Client chọn. ConnectionsPage.Room hiển thị mã tham chiếu và trạng thái.

## [Gỡ nguồn minh họa](sessions/2026-12-18-uc1-go-demo.md)

SiteHeader, SiteFooter và NotFoundPage bỏ đường dẫn cũ. HomePage / → GET /api/tutors/featured, TutorsPage /tutors → /api/tutors, TutorProfilePage /tutors/:tutorId → /api/tutors/:id, PostsPage /posts → /api/posts qua components/Resource.Result và useResource. apiRequest từ chối HTML, hiện 401/403 và lỗi, không tạo bản ghi thay thế. TutorCard dùng kết quả API.

## [Nguồn dữ liệu thật](sessions/2026-12-19-uc3-api.md)

app.js → routes/directory.directoryRouter, publicTutor, pageOf. HomePage/TutorsPage/TutorProfilePage gọi GET /api/tutors[/featured|/:id] đọc users, verification, tutorStats, 404 hồ sơ ẩn. SupportPage.Tickets GET /api/faq và GET/POST /api/support body,requestId → tickets, 409 khi đổi nội dung. RealDashboardPage, Classes.EndForm gọi teaching/notifications, teaching, end, final. TutorCreditsPage.Entries và routes/tokens đọc page. package.json và server/scripts/ui.mjs chạy Chrome.

## [Điều hướng theo phiên](sessions/2026-12-19-uc1-client.md)

App, layouts/PublicLayout và ClientLayout, components/SiteHeader, styles/workspace.css, pages/LoginPage.landing, PostsPage, RealDashboardPage, AuthContext.sessionChanged. RequireAuth kiểm tra phiên, API vẫn kiểm tra x-active-role, 403/409.

## [Hồ sơ gia sư](sessions/2026-12-19-uc8-tai-lieu.md)

RegisterPage, AccountProfilePage, Verification.Decisions và Choice → routes/verification GET /api/verification, POST /files/:kind, GET /files/:id, POST /, GET /queue, POST /:id/claim và /decision theo version, group. verificationDrafts, additionalVerification, verificationHistory, portraits. services/verification.validateDocument dùng sharp/pdf-lib, publishPortrait, verifiedTutor. routes/directory GET /api/tutors/:id/portrait. Thiếu tệp 400, sai quyền 403/404, tranh hồ sơ 409.

## [Bài đăng và kết nối hai chiều](sessions/2026-12-19-uc7-bang-tin.md)

app.js → routes/posts.js listPosts, authorOf, postFields, createPost. GET /api/posts, GET /mine và POST, PATCH /:id theo quyền, 400 liên hệ, 403 hạn chế, 409 bài cũ. PostsPage.PostForm/Connect, TutorProfilePage gửi targetId, postId, postVersion đến services/connections.sendRequest. ConnectionsPage bỏ Directory và ô mã, dùng ?id=.

## [Chat Socket.IO](sessions/2026-12-19-uc2-socket.md)

server/src/realtime.attachRealtime, identity, deliver, change, message, revoke. server.js, app.locals.session, Vite proxy /socket.io. routes/{authRoutes,adminRoutes,profileRoutes,connections,teaching} báo sau ghi. services/connections.sendMessage 409 khi cùng mã khác nội dung. App, LiveProvider, Messages và useResource xử lý connection:join/leave, message:send/created, connection/proposal/teaching/token:changed, 401/403 mất quyền. Unique messages(connectionId,sequence).

## [Quản trị theo quyền](sessions/2026-12-19-admin-van-hanh.md)

App, LoginPage, RequireAuth, AuthContext, layouts/AdminLayout.Dashboard/Panel/List/Manage, Verification, Reports.MyCases/Report/Cases, PostsPage.PostForm, ConnectionsPage và SupportPage. app → routes/adminRoutes.operations, routes/operations.js dashboard, monthRange, accountAction, audit, list. GET /api/admin/dashboard, /:area và POST /:area/:id/manage theo quyền, version, reason, CSRF. routes/moderation.moderationRouter, report, decide, changePolicy, GET /api/reports, /report-reasons, POST /reports/:id[/evidence|/respond], GET /api/admin/{cases,refunds,report-policies}, POST /:id/manage. 403 phạm vi, 409 version hoặc thiếu xác nhận. User.deletedRoles, safeUser.rolesOf, authRoutes.login và seedAdmin.ADMIN_PERMISSIONS.

## [Nhiều mục và nguồn phản ánh](sessions/2026-12-19-uc10-nguon.md)

routes/moderation.js context, itemFor, report, resolveItems, decide. Reports.Report/MyCases/CaseForm, PostsPage, TutorProfilePage, AdminLayout. POST /api/reports/:id với items; id là mã kết nối, post:<id> hoặc profile:<id>. GET /api/admin/cases/:id/evidence?item=n theo người nhận. Phiên bản cũ 409, sai quyền 403, hoàn ngoài lớp 400.

## [Kiểm thử tích hợp giao diện](sessions/2026-12-19-ui-e2e.md)

server/scripts/ui.mjs open, check, register, upload, send, wallet. npm run test:ui. Bổ sung logReview và lọc hàng chờ ở routes/verification, GET /api/admin/counts theo quyền ở operations. realtime.postsChanged → LiveProvider, useResource tải lại bài. Xem danh sách tệp ở session.

## [UC2 qua Vite](sessions/2026-12-19-uc2-vite.md)

server/scripts/ui.mjs thêm --vite, kiểm tra proxy /api và /socket.io có ws trước khi trỏ sang backend test. Không thay đổi API hay dữ liệu dev.

## [UC10 · Chứng cứ tin nhắn và phân loại Khác](sessions/2026-12-20-uc10-tin-nhan.md)

server/src/routes/moderation.js selectMessage, classify, decide, report, moderationRouter. POST /api/reports/:id/message nhận messageId → id chứng cứ, sai phòng 404. POST /api/admin/cases/:id/manage nhận codes theo mục, sai vai trò 400. GET /api/admin/cases trả summary theo mã chính. client/src/features/Live.Messages, Reports.Report, EvidenceInput, CaseForm, Cases, pages/ConnectionsPage.Room. server/test/workflow.test.js và server/scripts/ui.mjs.

## [Admin · Đối chiếu tài khoản và khôi phục bài](sessions/2026-12-20-admin-kiem-soat.md)

routes/operations.js member, clients, queues, list, accountAction, dashboard. GET /api/admin/clients và summary cần accounts. POST /api/admin/:area/:id/manage trả 409 khi vướng khoản giữ, lớp, tranh chấp, bồi hoàn hoặc sai trạng thái bài. adminRoutes ghi audit, verification cập nhật bảng tin. routes/connections đọc profileOf hiện tại. AuthContext.mutate và useResource làm mới counts, AdminLayout.Dashboard, Manage, Panel, Verification.Decisions và URL bộ lọc. server/test/{workflow,auth.integration}.test.js và server/scripts/ui.mjs.

## [UC10 · Xem trước và gộp sự việc](sessions/2026-12-20-uc10-tac-dong.md)

server/src/services/incidents.js incidentTotals, bindIncidents, impactOf. routes/moderation.js resolveItems, decide. client/src/features/Reports.jsx CaseForm, Impact → POST /api/admin/cases/:id/preview nhận version, action, codes, verdicts, links, stopped. Trả before/after và changes, không ghi. Cần quyền cases và là người xử lý, từ chối sai T02 hoặc khác người, lỗi 400/403/409. manage ghi incidentId, incidentAt từng mục, impact và lịch sử theo version. server/test/workflow.test.js, server/scripts/ui.mjs.

## [UC5 và UC10 · Đối chiếu bồi hoàn](sessions/2026-12-20-uc5-boi-hoan.md)

server/src/services/incidents.js incidentSummary, routes/operations.dashboard và routes/moderation.moderationRouter, decide. POST /api/reports/:id/supplement trả id tệp, POST /respond gắn vào caseResponses theo phiên bản, chủ tệp và vai trò. GET /api/admin/cases/:id/evidence?response= chỉ người xử lý. Nhánh refunds kiểm quyền riêng. Sai quyền 403/404, hồ sơ cũ 409. client/src/features/Reports.jsx MyCases, CaseForm, Cases. server/scripts/ui.mjs và server/test/workflow.test.js.

## [UC2 · Mất ACK, xét duyệt và phiên nhiều tab](sessions/2026-12-20-uc2-ack.md)

server/src/realtime.js · attachRealtime, deliver và handler connection:join/leave dùng phiên, vai trò, phiên bản lượt vào phòng. message:send trả UUID, sequence sau commit, từ chối người ngoài cặp. server/src/routes/connections.js · POST /api/connections/:id/files gọi validateDocument sau kiểm tra quyền và xác nhận, 400 nếu không đọc được JPG/PNG/PDF. client/src/features/Live.jsx · LiveProvider đồng bộ refresh khi bị thu hồi. auth/AuthContext.jsx · AuthProvider bỏ phản hồi /me cũ. pages/LoginPage.jsx · LoginPage và safeNextPath điều hướng một lần theo next nội bộ sau đăng nhập. features/Verification.jsx · Decisions, Verification phân biệt hai thông báo /claim và /decision. server/test/workflow.test.js kiểm tệp hỏng. server/scripts/ui.mjs · register, probe, dropAck và kiểm tra qua Chrome.

## [UC8, UC9 và UC10 · Giải trình khi bị khóa vai trò](sessions/2026-12-20-uc8-giai-trinh.md)

server/src/middleware/auth.js · requireAuth gọi allowedDuringTutorLock theo method, đường dẫn và action. Giữ guard phiên, vai trò và kiểm tra chủ sở hữu. GET /api/{tokens,teaching/notifications,reports,support}, POST /api/support và /api/reports/:id/{respond,supplement} theo quyền. 403 cho thao tác bị cấm, 404/409 cho tệp hoặc phiên bản không hợp lệ. server/src/routes/operations.js · operations xử lý reply/finish của POST /api/admin/support/:id/manage và gọi notify với mã phiếu + version. client/src/App.jsx, components/SiteHeader.jsx, layouts/{ClientLayout,AdminLayout}.jsx, pages/{RealDashboardPage,AccountProfilePage,TutorCreditsPage,PostsPage}.jsx, features/Reports.jsx · App, SiteHeader, ClientLayout, AdminLayout, List, RealDashboardPage, AccountProfilePage, TutorCreditsPage, PostsPage, Connect, MyCases ẩn thao tác cấm và mở lại kênh hỗ trợ. server/test/workflow.test.js, server/scripts/ui.mjs · onTicket, probe, applyTutorIncident trong DB cô lập.

## [Admin · Theo dõi uy tín và trạng thái khóa](sessions/2026-12-20-admin-uy-tin.md)

server/src/routes/operations.js · list gọi rankingList cho GET /api/admin/ranking với q, status locked/unlocked, from, to, page, order. Quyền ranking để đọc, accounts để tìm/xem tên, tokens để xem T. Lỗi 400 bộ lọc sai, 403 thiếu quyền. Kết hợp users, rankingJobs cũ và mới, tutorStats và rankingHistory theo danh sách trường. client/src/layouts/AdminLayout.jsx · Panel, List, DetailValue, RankingStatus, localTime. server/test/workflow.test.js, server/scripts/ui.mjs.

## [Admin · Chống tạo trùng và bàn giao](sessions/2026-12-20-admin-tao-moi.md)

server/src/routes/operations.js · claimAdminCreation, operations. routes/moderation.js · changePolicy. routes/posts.js · createPost nhận thêm id do máy chủ cấp, đường Client vẫn tự sinh. POST /api/admin/{posts,faq,report-policies}/new/manage cần requestId, action, reason và các trường tương ứng. Quyền posts, support hoặc policies. Thiếu mã 400, thiếu quyền 403, thay nội dung với khóa cũ hoặc xung đột đồng thời 409. Lặp sau commit nhận id và repeat. client/src/layouts/AdminLayout.jsx · Manage.save, features/Reports.jsx · CaseForm.submit giữ khóa đến lúc thành công. pages/SupportPage.jsx · SupportPage tách đoạn trả lời. server/test/workflow.test.js kiểm song song, transaction lỗi, thử lại. server/scripts/ui.mjs kiểm theo giao diện.
