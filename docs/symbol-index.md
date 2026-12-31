# Hợp đồng mục tiêu 18/12/2026

## CI/CD và cấu hình origin · 28/12/2026

| Điểm định nghĩa / caller | Hợp đồng |
|---|---|
| `.github/workflows/ci.yml` | Push/PR integration hoặc main → install/lint/test/build/production smoke; quyền contents:read, fixture DB tạm, không có credentials deploy. |
| `render.yaml` | Node Free Singapore, branch integration, checksPass, npm build/start, health /api/ready; Mongo URI nhập riêng, SESSION_SECRET sinh trên Render; OTP/sandbox/worker false. |
| `config/env.js`: `readConfig` | Production: APP_ORIGIN nếu có, nếu không dùng RENDER_EXTERNAL_URL. Cả hai vẫn phải là HTTPS origin không có path. Dev vẫn yêu cầu APP_ORIGIN. |

[Hướng dẫn CI/CD](modules/deployment.md).

## UC1 · Không OTP mặc định, giữ Gmail SMTP · 28/12/2026

| Điểm định nghĩa / caller | Hợp đồng |
|---|---|
| `config/env.js`: `readGmail`, `readConfig`; `app.js`: `createApp` | `ENABLE_EMAIL_OTP` mặc định false: `config.gmail=null`, không đọc/tạo SMTP. Cờ true: đọc `GMAIL_USER` + `GMAIL_APP_PASSWORD`, kiểm định như trước và nối adapter cho Node/Vercel. Giữ delivery injection trong test. Không còn cấu hình Brevo. |
| `services/gmail.js`: `createGmailDelivery` | Nodemailer SMTP Gmail TLS 465, `deliverOtp(email,code)`, `deliverReset(email,link)`, `verify()`. Không chấp nhận kết quả gửi bị reject. |
| `services/emailVerification.js`: `createEmailVerification`, `validateChallengeId` | Chỉ nhận tài khoản registrationPending=true. `issue`, `resend`, `verify` cập nhật `User.emailVerification` nguyên tử; OTP 6 số, HMAC, 10 phút, 5 lần thử, resend 60s; tiêu thụ mã ghi `emailVerifiedAt`, pending=false và xóa challenge. |
| `routes/authRoutes.js`: `POST /api/auth/register` | Mặc định `{name,email,password,role}` → 201 `{user}` chưa xác minh, pending=false; không gửi thư/không tạo phiên, email thử nghiệm đúng định dạng được chấp nhận. Cờ true giữ luồng 202 challenge/OTP trước đây. 400 validation, 409 email trùng, 429 giới hạn; lỗi 503 kênh gửi chỉ thuộc nhánh OTP. |
| `routes/authRoutes.js`: `POST /api/auth/login` | Email/mật khẩu hợp lệ → 200 user và rotate session. Cờ false: tài khoản pending cũ bỏ pending/challenge sau đúng mật khẩu, không gán emailVerifiedAt. Cờ true: pending → 403 REGISTRATION_INCOMPLETE. Không gửi OTP ở login. |
| `routes/authRoutes.js`: `POST /api/auth/verify-email`, `/resend-verification` | Chỉ mount khi cờ true, false trả 404. Khi bật: verify → 200 `{verified:true}`, resend → 202 challenge mới; giữ CSRF/Origin/rate limit, cooldown, hạn và lượt thử cũ. |
| `routes/authRoutes.js`: `POST /api/auth/reset`; `middleware/auth.js`: `authenticate` | Reset từ liên kết thư cũng ghi emailVerifiedAt, pending=false, xóa OTP, tăng sessionVersion. Phiên registrationPending=true → 401 REGISTRATION_INCOMPLETE. User.registrationPending mặc định false cho tài khoản cũ. `safeUser.toSafeUser` chỉ thêm boolean emailVerified. |
| `features/auth/EmailVerification.jsx`; `AuthContext.login`; `RegisterPage`/`LoginPage` | Chỉ RegisterPage nhận challenge, nhập OTP/gửi lại, lỗi và cooldown; xác thực xong về login. LoginPage chỉ đăng nhập email/mật khẩu, có link Hoàn tất đăng ký khi server trả REGISTRATION_INCOMPLETE; không render OTP. |
| `scripts/verifyGmail.mjs`, `scripts/authUi.mjs` | `mail:verify` giữ lệnh kiểm tra SMTP thủ công, không cần cho deploy thử. `test:ui:auth` kiểm đăng ký không OTP; `test:ui:otp` kiểm nhánh OTP được giữ lại qua `--otp`, DB và delivery giả lập. |

[Bàn giao không OTP](sessions/2026-12-28-uc1-tat-otp.md). [Lịch sử Gmail](sessions/2026-12-28-uc1-gmail-otp.md).

> C?p nh?t 27/12/2026: `/admin/*` ch? d?ng `ConsoleLayout` + `AdminSectionPage`; ?? g? `client/src/layouts/AdminLayout.jsx`. `/admin/console/*` l? chuy?n h??ng t??ng th?ch gi? query/hash. C?c m?c nh?c `AdminLayout` b?n d??i l? ghi ch? l?ch s? tr??c khi b? giao di?n v?n h?nh.

## UC7 UI/UX · 27/12/2026

- `PostFeedPage`: routes `/posts`, `/posts/mine`, `/posts/new`, `/posts/:id`, `/posts/:id/edit`; form độc lập theo pathname, hủy có kiểm tra thay đổi, lỗi theo fields, tiền tách định dạng/giá trị, PendingImage thu hồi objectURL. `postWorkspace.css` bố cục responsive 390/1440.
- `navigation.getPrimaryNavItems`, `ClientLayout`: Bảng tin và Bài của tôi; `postFormat.POST_IMAGE_STATUS_LABELS`: Ảnh đang chờ duyệt/Đã duyệt.
- `routes/posts.postsRouter`: DELETE `/:id` body `{version}`; auth, role, CSRF, owner; 400 thiếu version, 403 khác chủ, 404 bài đã xóa/không tồn tại, 409 không phải nháp hoặc version cũ. Transaction xóa mềm, không xóa nội dung nhị phân hay kết nối.
- `adminPosts.readTextField`: riêng schedule bỏ các giờ HH:mm hợp lệ trước dò liên hệ; các trường còn lại giữ bộ lọc. `posts.loadEligibleAuthorIds/listMyPosts` dùng tên tài khoản hiện tại khi trả bài.
- `server/scripts/postUx.mjs`: UI thật trên DB cô lập; `server/test/posts.test.js`: quyền xóa nháp và version. [Bàn giao](sessions/2026-12-27-uc7-ui-ux.md).

## 27/12/2026 · UC7 · Một Bảng tin và một bộ xử lý

| Định nghĩa | Caller, hợp đồng, quyền và tác động |
|---|---|
| `App.jsx`: `PostFeedRedirect`; `PostFeedPage` | `/posts` mở Bảng tin đầy đủ; `/posts/feed` Navigate replace về `/posts`, giữ search/hash. ClientLayout dùng `?tab=mine`; link cũ mine=1 còn đọc được. |
| `routes/posts.js`: `postsRouter`; `services/posts.js` | CRUD/ảnh/OCR/nháp/lọc/kết nối chỉ qua các hàm bài đầy đủ. Bỏ chọn handler theo view=text/area/budget/action. POST/PATCH dùng content/location/fee, trả `{post,...}`; POST `/:id/close` và `/:id/connect` giữ quyền, CSRF và version. |
| `RealDashboardPage` | GET `/api/posts/mine?status=published` lấy total, link tới cùng tab Bài của tôi; không còn đếm bài quick/open. |
| `AdminLayout`, `AdminSectionPage`: `AdminPostsPage` | Cùng component và `/api/admin/posts*`; bỏ PostForm và CRUD bài nhanh qua operations `/:id/manage`. `operations.queues` đếm bài pending/ảnh chờ OCR trong nguồn chung. |
| `services/postMigration.js`: `migrateLegacyPosts(db)` | `config/database.connectDatabase` gọi sau mongoose.connect, trước HTTP. Cập nhật nguyên tử theo _id/version/authorId chưa tồn tại; map owner/role/description/area/budget/open sang schema chung. Không đổi ID/version/mốc công khai; giữ trường cũ và lifecycle snapshot; xóa mềm vẫn riêng qua deletedAt/statusBeforeDelete. Chạy lại không nhân bản bài. |
| `services/connections.js`: `sendRequest`; `posts.connectFromPost` | Cùng kiểm tra sourcePostId + tác giả/vai trò + published/deletedAt/version trong transaction. Body postId và receipt cũ được ánh xạ khi đọc, ghi mới chỉ sourcePostId; 409 bài đã đổi/đóng hoặc requestId đổi nội dung, 403 sai quyền. Version mặc định từ bài vừa đọc nếu client cũ không truyền. |
| `services/adminConnections.js` | List/detail trả sourcePostId, đọc dự phòng từ postId cũ; không sửa lịch sử kết nối. |
| `routes/moderation.js`: `context` | Phản ánh cũ trên bài đọc cùng authorId/authorRole/published/deletedAt, xét quyền bằng `assertAuthorEligible`; không phụ thuộc helper trong router bài nhanh. |

Đã bỏ `pages/PostsPage.jsx`, `PostForm`, `Connect` của bài nhanh; `routes/posts.js`: `fields`, `postFields`, `authorOf`, `createPost`, `listPosts`, `createTextPost`, `updateTextPost`. Các mục có ngày cũ bên dưới lưu lịch sử, được thay bằng hợp đồng này. [Phiên và kiểm thử](sessions/2026-12-27-uc7-thong-nhat.md).

## 27/12/2026 · Log backend

| Định nghĩa | Caller, hợp đồng và tác động |
|---|---|
| `server/src/utils/logger.js`: `createLogger({enabled,secrets,sink})` | `createApp` và entry `server.js` dùng `info/warn/error(message,context)`. In timestamp UTC, mức log, context và stack của `context.error`; che MongoDB URI, URL HTTP có mật khẩu và secrets cấu hình. Không ghi file hoặc thêm dependency. |
| `server/src/middleware/requestLogger.js`: `requestLogger(logger)` | `createApp` gắn trước parser/phiên; sinh `req.id`, `req.logContext`, response header `X-Request-Id`. Log bắt đầu/kết thúc hoặc abort, status/duration/code; loại query, body và headers. |
| `server/src/middleware/errorHandler.js`: `errorHandler(error,req,res,next)` | Ghi mã lỗi vào `res.locals.errorCode`, log stack cho lỗi ngoài dự kiến hoặc HttpError 5xx qua `app.locals.logger`; chuyển `next(error)` nếu đã gửi header. Giữ status và JSON lỗi hiện hành. |
| `server/src/app.js`: `createApp({...options,logger})` | Cho truyền logger để kiểm thử; mặc định che mongoUri/sessionSecret, tắt khi nodeEnv=test. Gắn logger vào app.locals và ghi lỗi session store. |
| `server/src/server.js`: khởi động và `shutdown(signal,exitCode)` | Log bước cấu hình, MongoDB, Express, chỉ mục Socket.IO, HTTP listen, worker bật/tắt và shutdown; lỗi khởi động ghi stage/stack, dọn kết nối rồi thoát 1. |
| `server/src/realtime.js`: `attachRealtime` | Dùng app.locals.logger để ghi kết nối/ngắt, lỗi handshake, xác thực, command và phát sự kiện; không ghi payload hoặc thay đổi ACK/phân quyền. |

Kiểm thử: `server/test/logging.test.js`. [Biên bản](sessions/2026-12-27-backend-log.md).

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
| client/src/features/auth/AuthContext.jsx | AuthProvider, useAuth, refresh, login, logout, changeRole | Nạp /api/auth/me và đồng bộ các tab khác qua sessionChannel, một BroadcastChannel edu-session mỗi tab |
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
| GET /api/tutors/:id | Công khai nếu hợp lệ | Hồ sơ, ratingAvg, ratingCount cho TutorProfilePage |
| GET /api/reviews/tutor/:tutorId | Công khai | Nhận xét đã lọc theo UC10.6, tên che một phần, sao và thời gian. Phân trang bằng limit và cursor. |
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

server/src/realtime.js → attachRealtime, identity, deliver, publish, revoke. server.js, app.locals.sessionMiddleware, Vite proxy /socket.io. services/domain.js phát sự kiện sau khi giao dịch được xác nhận. services/connections.sendMessage 409 khi cùng mã khác nội dung. App, LiveProvider, ChatMessages và useResource xử lý connection:join/leave, message:send/created, connection/proposal/teaching/token:changed, 401/403 mất quyền. Unique messages(connectionId,sequence).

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

## UC3 · search · 18/12/2026

- **Mount và router:** `server/src/app.js` gắn `tutorsRouter()` (`server/src/routes/tutors.js`) tại `/api/tutors` (`/featured` khai báo trước `/:id`). Quyền: công khai (lọc nội bộ theo UC8: `verification.status === 'verified'`, `User.accountStatus === 'active'`, `tutorIncidents.length < 4`).
- **Endpoints và hàm gọi:**
  - `GET /api/tutors/featured` → `listFeaturedTutors(query)` — đầu vào tùy chọn `subject`, `level`, `location`, `minPrice`, `maxPrice`; trả `{ items, asOf }` tối đa 10 thẻ theo công thức `9 + 1`. Caller: `client/src/pages/HomePage.jsx` qua `Resource`.
  - `GET /api/tutors` → `searchTutors(query)` — đầu vào `q`, `subject`, `level`, `location`, `minPrice`, `maxPrice`, `near`, `lat`, `lng`, `radius`, `sort` (`relevance` | `price_asc` | `price_desc` | `distance`), `limit` (1–50, mặc định 12), `cursor`; trả `{ items, total, nextCursor, asOf, sort }`. Lỗi `400 VALIDATION_ERROR` khi bộ lọc/tọa độ/cursor sai. Caller: `client/src/pages/TutorsPage.jsx` qua `Resource`.
  - `GET /api/tutors/:id` → `getPublicTutor(id)` — trả chi tiết công khai cho hồ sơ hợp lệ (gồm `education`, `occupation`, `institution`, `degree`, `major`, `introduction`, `approach`, `achievements`, `availability`, `ratingAvg`, `ratingCount`, `offers`, `verifiedDocuments` không gồm `identity`); trả `404 DOMAIN_404` nếu ID không hợp lệ, chưa duyệt, bị vô hiệu hoặc khóa 4 vụ. Caller: `client/src/pages/TutorProfilePage.jsx` qua `Resource`.
- **Hàm thuần và ánh xạ (`server/src/services/tutors.js`):** `normalizeText`, `haversineKm`, `extractCoords`, `encodeCursor`, `decodeCursor`, `parseSearchQuery`, `matchOffers`, `computeSearchRank`, `selectFeatured`, `toPublicTutorCard`, `toPublicTutorDetail`. Đọc `verification`, `users` (`User`), `tutorStats` (nếu có); dùng `hasContact` từ `services/connections.js`.
- **Giao diện & helper Client (UC3 Tác vụ 2):**
  - `client/src/utils/tutorFormat.js`: `documentKindLabels`, `criteriaLabels`, `sortOptions`, `levelSuggestions`, `formatVnd`, `formatRating`, `formatDistance`, `buildActiveFilterChips`. Caller: `TutorCard.jsx`, `TutorsPage.jsx`, `TutorProfilePage.jsx`.
  - `client/src/components/TutorCard.jsx`: thẻ gia sư hiển thị học phí khớp (`matchedOffer`), nhãn minh chứng (không gồm `identity`), khoảng cách và `Chưa có đánh giá` khi `N = 0`.
  - `client/src/pages/TutorsPage.jsx`: gọi `GET /api/tutors` qua `apiRequest` với debounce `200ms` + `AbortController` + nối trang bằng `nextCursor`, quản lý tham số URL (`q`, `subject`, `level`, `location`, `minPrice`, `maxPrice`, `sort`, `near`, `lat`, `lng`, `radius`), `ActiveFilterChips` và `navigator.geolocation`.
  - `client/src/pages/TutorProfilePage.jsx`: gọi `GET /api/tutors/:id` qua `useResource`/`Result`, render `NotFoundPage` khi `404`, hiển thị bảng `offers`, `ratingAvg`, `ratingCount` và gọi `POST /api/connections` qua `AuthContext.mutate` khi phụ huynh gửi yêu cầu trao đổi (điều hướng tới `/connections`).
- **Phân tách điều hướng & vai trò Client (UC3 Tác vụ 3):**
  - `client/src/utils/navigation.js`: `canBrowseTutors(role)`, `getPrimaryNavItems(role)`, `getFooterExploreLinks(role)`. Loại `/tutors` khi `role === 'tutor'`.
  - `client/src/components/SiteHeader.jsx` và `client/src/components/SiteFooter.jsx`: render menu/footer theo vai trò từ `navigation.js`.
  - `client/src/pages/TutorsPage.jsx` và `client/src/pages/HomePage.jsx`: đọc `useAuth()`, trì hoãn gọi `/api/tutors` và `/api/tutors/featured` khi `status === 'loading'`; khi `role === 'tutor'`, `TutorsPage` chuyển hướng về `/posts`, còn `HomePage` ẩn khối tìm/gợi ý gia sư và hiện lối vào không gian gia sư.

## Admin · 18/12/2026 · Tác vụ 1

- **Cấu hình điều hướng & phân quyền UI (`client/src/utils/adminNav.js`):** `ADMIN_GROUPS`, `ADMIN_SECTIONS` (12 mục), `hasAdminPermission(permissions, required)`, `getVisibleAdminGroups(permissions)`, `getAdminSectionMeta(key)`, `findAdminSection(pathname)`.
- **Guard & Routing:**
  - `client/src/features/auth/RequireAuth.jsx`: `RequireAuth({ children, roles, loginPath = '/login' })` cho phép chuyển hướng `/admin/*` chưa đăng nhập tới `/admin/login?next=...`.
  - `client/src/App.jsx`: tách `/admin/login` (`AdminLoginPage`) và nhánh `/admin/*` (`RequireAuth roles={['admin']} loginPath="/admin/login"` → `AdminLayout`) khỏi `PublicLayout`.
- **Giao diện quản trị:**
  - `client/src/pages/admin/AdminLoginPage.jsx`: đăng nhập nội bộ tại `/admin/login`, gọi `AuthContext.login`, tự `logout` và báo lỗi nếu tài khoản không có `role === 'admin'`, hiển thị `ForbiddenPage` nếu Client đã đăng nhập truy cập.
  - `client/src/layouts/AdminLayout.jsx` và `client/src/styles/admin.css`: khung sidebar + topbar tách biệt Client, nút đăng xuất điều hướng `/admin/login`.
  - `client/src/pages/admin/AdminOverviewPage.jsx` gọi `GET /api/admin/overview` qua `useResource`/`Result`. ConsoleLayout lọc điều hướng theo `user.permissions`.
  - `client/src/pages/admin/AdminSectionPage.jsx`: kiểm tra `hasAdminPermission`, tái sử dụng `AccountControl`, `Verification(admin=true)`, `Ledger(audit=true)` cho `parents`/`tutors`/`verifications`/`tokens`; hiển thị trạng thái chờ triển khai cho `posts`, `connections`, `refunds`, `cases`, `report-policies`, `support`, `audit`.

## Admin · 18/12/2026 · Tác vụ 2

- **Endpoint & Service:**
  - `GET /api/admin/overview` trong `server/src/routes/adminRoutes.js` (`requireAuth`, `requireRole('admin')`, `requirePermission('dashboard')`) → `getAdminDashboard(query, req.authUser)` tại `server/src/services/adminDashboard.js`. Đầu vào `months` (1–24, mặc định 12) hoặc `from` & `to` (`YYYY-MM`); lỗi `400 VALIDATION_ERROR` khi tham số sai; ẩn `revenue` (`restricted: true`) nếu thiếu quyền `tokens`.
  - Hàm export tại `server/src/services/adminDashboard.js`: `DASHBOARD_TIMEZONE`, `getVietnamYearMonth`, `formatYearMonth`, `shiftYearMonth`, `monthStartUtc`, `buildMonthRange`, `aggregateMonthlyRevenue`, `getAdminDashboard`. Đọc `users`, `verification`, `moderationCases`, `posts`, `payments`, `refundRequests`, `teachingRecords`, `tokenLedger`.
- **UI Dashboard:**
  - `client/src/components/admin/RevenueChart.jsx`: biểu đồ cột doanh thu theo tháng có tooltip, bấm cột chuyển `/admin/tokens?month=YYYY-MM` và bảng số liệu thay thế.
  - `client/src/pages/admin/AdminOverviewPage.jsx` đọc `GET /api/admin/overview` qua `useResource`/`Result`, đồng bộ `months`/`from`/`to` trên URL, render 4 hàng theo [admin.md](modules/admin.md).
  - `client/src/pages/admin/AdminSectionPage.jsx`: nhận `?month=YYYY-MM` khi ở mục `tokens`.

## Admin · 18/12/2026 · Tác vụ 3

- **Audit & Bài đăng (`server/src/services/adminAudit.js`, `server/src/services/adminPosts.js`, `server/src/routes/adminRoutes.js`):**
  - `recordAdminAudit(entry, session)` ghi nhật ký thao tác vào collection `adminAudit`.
  - Endpoints bảo vệ bằng `requirePermission('posts')` + `protect`: `GET /api/admin/posts`, `GET /api/admin/posts/:id`, `POST /api/admin/posts` (201), `PATCH /api/admin/posts/:id`, `DELETE /api/admin/posts/:id`, `POST /api/admin/posts/:id/restore`.
  - Service `listAdminPosts`, `getAdminPost`, `createAdminPost`, `updateAdminPost`, `softDeleteAdminPost`, `restoreAdminPost`: kiểm tra `parent`/`verifiedTutor`, chặn liên hệ bằng `hasContact`, giữ `firstPublishedAt`, khóa `version` (`409`), xóa mềm không đụng `connections`, ghi `adminAudit` trong `transaction`.
- **UI Bài đăng Admin:**
  - `client/src/pages/admin/AdminPostsPage.jsx` gắn trong `AdminSectionPage.jsx` (`section === 'posts'`): 2 tab theo `kind`, bộ lọc đồng bộ URL, tạo/sửa/xem trước, duyệt, ẩn, yêu cầu sửa, xóa mềm và khôi phục kèm `reason` và `version`.

## Admin · 18/12/2026 · Tác vụ 4

- **Nghiệp vụ cấu hình tố cáo (`server/src/services/reportPolicies.js`):**
  - `DEFAULT_POLICY_REASONS`, `SUBJECT_ROLES`, `POLICY_STATUSES`, `STANDARD_PENALTIES`: bảng lý do chuẩn UC10.7 cho `tutor` (`T01`–`T07`, `OTHER`) và `parent` (`P01`–`P06`, `OTHER`), mức phạt chuẩn `5 / 10 / 20`.
  - `validateReasons(rawReasons, subjectRole, fields)` và `parseEffectiveFrom(raw, fields)`: chuẩn hóa mã lý do duy nhất, kiểm tra `penaltyPoints`/`durationDays`/`countsTowardK`, giữ `OTHER` luôn `0` điểm.
  - `listReportPolicies(query)`, `getReportPolicy(id)`, `getActiveReportPolicy(subjectRole)`: truy vấn danh sách, phiên bản theo `_id`, và bản `published` mới nhất theo vai trò.
  - `createDraftPolicy(body, adminUser)`, `updateDraftPolicy(id, body, adminUser)`, `publishReportPolicy(id, body, adminUser)`, `retireReportPolicy(id, body, adminUser)`: tạo nháp/nhân bản từ `sourcePolicyId`, khóa `editVersion` (`409`), khóa bất biến `published`/`retired` (`409`), công bố tự động ngừng bản cũ trong `transaction()` và ghi `adminAudit` (`targetType: 'report_policy'`).
- **API cấu hình tố cáo (`server/src/routes/adminRoutes.js`, quyền `policies`):**
  - `GET /api/admin/report-policies`, `GET /api/admin/report-policies/:id`, `POST /api/admin/report-policies`, `PATCH /api/admin/report-policies/:id`, `POST /api/admin/report-policies/:id/publish`, `POST /api/admin/report-policies/:id/retire`.
- **UI Cấu hình tố cáo Admin:**
  - `client/src/pages/admin/AdminPoliciesPage.jsx` gắn trong `AdminSectionPage.jsx` (`section === 'report-policies'`): 2 tab vai trò bị tố cáo, lọc trạng thái/từ khóa qua URL, banner bản đang áp dụng, trình sửa nháp bảng lý do + ngày hiệu lực + khóa `editVersion`, chế độ xem bất biến, và xác nhận lý do công bố/ngừng áp dụng.

## Admin · 18/12/2026 · Tác vụ 5

- **Nghiệp vụ vụ việc (`server/src/services/adminCases.js`):**
  - `CASE_STATUSES`, `CASE_DECISIONS`, `ITEM_VERDICTS`, `resolveReasonCatalog(subjectRole, session)`, `computeCaseImpactPreview(caseDoc, proposedMap, session)`.
  - `listAdminCases`, `getAdminCase`, `previewCaseImpact`, `createAdminCase`, `assignAdminCase`, `requestCaseSupplement`, `decideAdminCase`, `reverseAdminCase`, `mergeDuplicateCase`: khóa `version` (`409`), gọi `applyTutorIncident` (UC10) trong `transaction()`, lưu bản ghi bất biến tại `caseDecisions`, gửi thông báo `notify`, và ghi `adminAudit` (`targetType: 'moderation_case'`).
- **Nghiệp vụ bồi hoàn (`server/src/services/adminRefunds.js`):**
  - `REFUND_STATUSES`, `listAdminRefunds`, `getAdminRefund`, `createRefundRequest`, `approveRefundRequest`, `executeRefundRequest`, `rejectRefundRequest`: thực thi duy nhất một lần qua `refundApprovedCase` (UC5), giữ `pending_execution` + `attempts`/`lastError` khi lỗi để cho thử lại, trả `idempotent: true` nếu đã `completed`, và ghi `adminAudit` (`targetType: 'refund_request'`).
- **API routes (`server/src/routes/adminRoutes.js`):**
  - Nhóm quyền `cases`: `GET /api/admin/cases`, `GET /api/admin/cases/:id`, `POST /api/admin/cases`, `POST /api/admin/cases/:id/assign`, `POST /api/admin/cases/:id/supplement`, `POST /api/admin/cases/:id/preview`, `POST /api/admin/cases/:id/decide`, `POST /api/admin/cases/:id/reverse`, `POST /api/admin/cases/:id/merge`.
  - Nhóm quyền `refunds`: `GET /api/admin/refunds`, `GET /api/admin/refunds/:id`, `POST /api/admin/refunds`, `POST /api/admin/refunds/:id/approve`, `POST /api/admin/refunds/:id/execute`, `POST /api/admin/refunds/:id/reject`.
- **UI Vụ việc & Bồi hoàn:**
  - `client/src/pages/admin/AdminCasesPage.jsx` (`section === 'cases'`) và `client/src/pages/admin/AdminRefundsPage.jsx` (`section === 'refunds'`) gắn trong `AdminSectionPage.jsx`.

## Admin · 18/12/2026 · Tác vụ 6

- **Nhật ký quản trị (`server/src/services/adminAudit.js`, `server/src/routes/adminRoutes.js`):**
  - `AUDIT_TARGET_TYPES`, `sanitizeAuditValue(value, depth)`, `recordAdminAudit(entry, session)`, `listAdminAudit(query)`: lọc bỏ mọi khóa nhạy cảm (`passwordHash`, `cookie`, `cccd`, `cv`, `documents`, `objectKey`, `phone`, `address`, `emailNormalized`, `internalNote`, `secret`, v.v.) cả khi ghi và khi đọc; tổng hợp từ `adminAudit`, `accountDecisions` và `verificationHistory`; hỗ trợ lọc `targetType`, `actorId`, `targetId`, `action`, `referenceId`, `from`/`to` (theo ngày UTC+7), `q` và phân trang cursor (`limit`, `cursor`).
  - Endpoint `GET /api/admin/audit` bảo vệ bằng `requirePermission('audit')`.
- **UI Nhật ký Admin:**
  - `client/src/pages/admin/AdminAuditPage.jsx` gắn trong `AdminSectionPage.jsx` (`section === 'audit'`): bộ lọc đồng bộ URL, xem chi tiết `before`/`after` đã lọc sạch dữ liệu nhạy cảm, và phân trang `Tải thêm` theo `nextCursor`.

## UC7 · 18/12/2026 · Tác vụ 1 · API Bảng tin & Bài đăng Client

- **Helper dùng chung (`server/src/services/adminPosts.js`):**
  - Export thêm `validatePostFields(body, { partial })` và `assertAuthorEligible(authorId, kind, session)` để tái sử dụng thống nhất giữa Admin và Client.
- **Nghiệp vụ bài đăng & xếp hạng UC10.4 (`server/src/services/posts.js`):**
  - `DEFAULT_PRIORITY_SCORE`, `computePostFeedScoreF(post, stats, nowMs)`, `rankTutorPromoPosts(posts, statsByTutorId, nowMs)`, `interleaveFeed(parentPosts, tutorPosts)`, `computeParentComplianceC(parentId, session)`, `serializePublicPost(post, stats)`, `serializeOwnerPost(post, stats)`.
  - `listPublicPosts(query)`: lọc `kind`, `subject`, `level`, `location`, `q`, `minFee`/`maxFee`, phân trang cursor, chỉ trả bài `published` của tác giả đủ điều kiện (`parent` active hoặc `verifiedTutor` < 4 vụ), xếp `tutor_promo` theo `F = 0,60 × P + 0,40 × L` (tối đa 1 bài/gia sư trong top 10), `parent_need` theo thời gian giảm dần và `all` luân phiên 1–1.
  - `listMyPosts(query, authUser, activeRole)`: trả bài của chính chủ theo vai trò hiện hành (`complianceC` đi kèm cho `parent`).
  - `getPostById(id, authUser, activeRole)`, `createClientPost`, `updateClientPost` (chặn `hasContact`, giữ `firstPublishedAt`, khóa `version`, `C < 80` tự chuyển `pending`), `closeClientPost` (không đóng `connections`/`teachingRecords`), `connectFromPost(req)` (gọi `sendRequest` UC2).
- **API routes (`server/src/routes/posts.js`, gắn `/api/posts` trong `server/src/app.js`):**
  - `GET /api/posts`, `GET /api/posts/mine`, `GET /api/posts/:id`, `POST /api/posts`, `PATCH /api/posts/:id`, `POST /api/posts/:id/close`, `POST /api/posts/:id/connect`.

## UC7 · 18/12/2026 · Tác vụ 2 · Ảnh bài đăng, OCR & hàng chờ Admin

- **Adapter & kiểm tra OCR (`server/src/services/postOcr.js`):**
  - `IMAGE_OCR_STATUSES`, `ALLOWED_POST_IMAGE_MIMES` (`image/jpeg`, `image/png`), `MAX_IMAGES_PER_POST` (`4`), `MAX_OCR_SNIPPET_LENGTH` (`200`).
  - `validatePostImageBuffer(buffer)` dùng `checkFile(buffer)`; `runPostImageOcr(buffer, mime, adapter)` trả `pending_ocr` khi chưa có engine ngoài, `flagged` khi `hasContact(text)`, `clean` khi sạch, `failed` khi adapter lỗi; `countPendingImages(images)`.
- **Ảnh bài đăng Client (`server/src/services/posts.js`, `server/src/routes/posts.js`):**
  - `uploadPostImage`, `readPostImage`, `deletePostImage`: lưu nhị phân tách riêng trong `postImages`, chỉ trả công khai khi `ocrStatus === 'clean' && post.status === 'published'`, giới hạn tối đa 4 ảnh/bài.
  - Endpoints: `POST /api/posts/:id/images` (`raw` `application/octet-stream` ≤ 3 MB), `GET /api/posts/:id/images/:imageId`, `DELETE /api/posts/:id/images/:imageId`.
  - `createApp({ ..., postOcrAdapter = null })` truyền adapter cho `postsRouter` và `createAdminRouter`.
- **Hàng chờ & duyệt ảnh Admin (`server/src/services/adminPosts.js`, `server/src/routes/adminRoutes.js`, `client/src/pages/admin/AdminPostsPage.jsx`):**
  - `listAdminPosts` hỗ trợ `status=pending_images`; thêm `reviewAdminPostImage` (`clean`/`rejected` + lý do + `adminAudit` `review_image`) và `retryAdminPostImageOcr` (`adminAudit` `retry_ocr`).
  - Endpoints (quyền `posts` + `protect`): `POST /api/admin/posts/:id/images/:imageId/review`, `POST /api/admin/posts/:id/images/:imageId/retry-ocr`.
  - `AdminPostsPage.jsx` thêm bộ lọc `Có ảnh chờ duyệt OCR` và khu vực xem/duyệt/từ chối/chạy lại OCR ảnh.

## UC7 · 18/12/2026 · Tác vụ 3 · Giao diện Bảng tin thật (`PostsPage.jsx`)

- **Helper UI (`client/src/utils/postFormat.js`):**
  - `POST_STATUS_LABELS`, `POST_IMAGE_STATUS_LABELS`, `canConnectFromPost(user, post)`, `formatPostDate(value)`.
- **Trang Bảng tin (`client/src/pages/PostsPage.jsx`, `client/src/styles/pages.css`):**
  - Tab `Tất cả`, `Nhu cầu phụ huynh`, `Giới thiệu gia sư`, `Bài của tôi` (`role === 'parent' || 'tutor'`), bộ lọc URL (`q`, `subject`, `level`, `location`, `minFee`, `maxFee`, `status`), phân trang `Tải thêm`, cảnh báo `C < 80`, tạo/sửa/xem trước/lưu nháp/đóng bài (xác nhận inline), tải/xóa ảnh JPG/PNG với trạng thái OCR rõ ràng, hiển thị đánh giá gia sư và gửi kết nối UC2 (`POST /api/posts/:id/connect`).

## Tích hợp ngày 20/12/2026

- server/src/app.js → createApp gắn HTTP, sessionMiddleware chung và các router. server.js gắn attachRealtime một lần. services/domain.js → afterCommit và committed chuyển sự kiện sau giao dịch. AuthContext cấp socket duy nhất cho LiveProvider và useResource. Chat trả message, messageId, sequence, createdAt. server/scripts/ui.mjs → withClientSocket đợi trình duyệt nhận xác nhận từ Socket.IO trước khi kiểm tra số kết nối và tải lại trang.
- server/src/services/verificationReview.js → claimReview, unclaimReview, decideReview dùng chung cho routes/verification.js và services/adminVerifications.js. Kiểm tra version, người nhận việc, bốn tệp và portraitChecked. 400 khi thiếu tài liệu, 409 khi sai trạng thái. Chỉ công bố ảnh đã xử lý.
- routes/adminRoutes.js → createAdminRouter, routes/moderation.js → moderationAdminRouter và operations.js → operations. /admin dùng AdminLayout, /admin/console dùng ConsoleLayout và AdminSectionPage. /api/admin/overview cho biểu đồ, view=operations cho danh sách theo trang.
- routes/posts.js → postsRouter, createTextPost, updateTextPost. Pages PostsPage và PostFeedPage dùng chung /api/posts. services/connections.js → sendRequest kiểm tra bài gốc và receipt. services/tutors.js → liveRecord đọc hồ sơ đang dùng và giữ tọa độ phục vụ xếp hạng.
- SupportPage dùng /api/support và /api/me/support, /api/faq, MyCases và CaseActions. TutorCreditsPage dùng Ledger phân trang và Package theo cấu hình. Duyệt bồi hoàn yêu cầu parentConfirmedAt và tutorConfirmedAt do hai tài khoản tự gửi.

- client/src/features/ChatMessages.jsx → ChatMessages nhận path, record và onSelect từ ConnectionsPage. Gửi message:send với requestId, tải tin theo before/after, trả tin đã chọn cho báo cáo. Live.jsx chỉ cung cấp LiveProvider và LiveStatus.
- utils/safeUser.js → assignedRolesOf giữ danh sách vai trò để khôi phục. rolesOf lọc deletedRoles trước khi cấp quyền. services/adminAccounts.js → checkRoleDeleteBlockers dùng chung cả hai giao diện.
- routes/reports.js → POST /api/reports/:id/evidence chọn uploadReportEvidence cho vụ có primaryGroup, uploadContextEvidence của routes/moderation.js cho ngữ cảnh kết nối, bài hoặc hồ sơ. Chỉ nhận sau kiểm tra quyền và CSRF.
- routes/teaching.js → teachingRouter gắn teachingReviewsRouter của routes/reviews.js sau xác thực. GET /api/teaching/:id/review-form và PUT /api/teaching/:id/reviews/:periodKey do TeachingPanel gọi. services/reviews.js → submitPeriodicReview và moderateAdminReview nhận autoRefresh. services/incidents.js → scoringCases cấp dữ liệu cho services/ranking.js.
- config/env.js → readConfig đọc ENABLE_REVIEW_WORKER, SUPPORT_PHONE và bộ VIETQR_BANK_BIN, VIETQR_ACCOUNT_NUMBER, VIETQR_ACCOUNT_NAME. Không khởi chạy worker nền trong vercelHandler.js.

Xem [phiên tích hợp](./sessions/2026-12-20-integration.md). Các ghi chú trước đó mô tả từng nhánh trước khi hợp nhất.

## 26/12/2026 · UC4 + UC5 + UC2 · VietQR sandbox và chuông thông báo

| Định nghĩa | Caller, hợp đồng, quyền và tác động |
|---|---|
| `config/env.js`: `readConfig` | Thêm `paymentSandbox` từ `PAYMENT_SANDBOX=true`, mặc định false; ném lỗi nếu production bật cờ. `createApp` chặn thêm `production`/`nodeEnv` trước khi đăng ký route giả lập. |
| `services/payments.js`: `sandboxReceiver`, `createOrder(tutorId,requestId,receiver,{sandbox})` | `tokenRouter` chọn người nhận mẫu khi sandbox; ghi cờ `payments.sandbox`. Giữ giá server và requestId chống trùng; 403 gia sư chưa xác minh, 400 đầu vào sai. |
| `services/payments.js`: `tutorOrder(order,receiver,sandbox)` | GET đơn chiếu thêm `sandbox`, `canConfirmSandbox` và QR pending khi đúng người nhận. Không trả tutorId/transfer nội bộ. |
| `services/payments.js`: `confirmSandboxPayment(tutorId,code,{enabled})`, `reconcileInSession` | POST `/api/tokens/orders/:code/sandbox-confirm`, body `{}`. 404 sandbox tắt/khác chủ, 403 sai vai trò/xác minh/CSRF, 400 giả mạo giá, 409 đơn thường/trạng thái/gói không hợp lệ. Mã `SANDBOX/<code>` cố định; cùng transaction `postTokens`, đơn paid, notifications và audit; phát sau commit. Gửi lặp trả paid, không ghi thêm. |
| `services/payments.js`: `reconcileTransfer`, `reportTransfer` | `reconcileTransfer` dùng lõi `reconcileInSession`; chỉ ghi notification khi thực sự chuyển paid. Đơn thật giữ report → Admin đối soát; chặn dùng nhánh ngân hàng cho đơn sandbox. |
| `routes/tokens.js`: `tokenRouter(protect,receiver,sandbox)` | Package trả `sandbox`; tạo đơn truyền cờ, chỉ đăng ký sandbox-confirm khi được bật. GET đơn projection thêm sandbox. `TutorCreditsPage.Package/Order` gọi và hiện nút **Đã thanh toán** cùng nhãn giả lập. |
| `services/adminTokens.js`: `listAdminPayments` | Giữ cờ sandbox trong kết quả `items`; `AdminTokensPage` hiện nhãn, ẩn nút đối soát của đơn thử; `AdminLayout.List` hiện giải thích giao dịch giả lập. |
| `services/notifications.js`: `notificationScope`, `listNotifications(user,role,query)` | `routes/notifications.js`: GET `/api/notifications?limit=20&cursor=...` → `{items,unreadCount,nextCursor}`. Lọc người nhận + vai trò, Admin thiếu tokens không thấy payment types. Limit 1–50; cursor base64url `{id,createdAt}`; 400 cursor/limit sai. Chỉ chiếu `_id,type,reference,createdAt,readAt`. |
| `services/notifications.js`: `markNotificationsRead(user,role,ids,session)` | POST `/api/notifications/read` với `{ids:[...]}` tối đa 50, cần phiên + CSRF. Cập nhật chỉ thông báo chính chủ/vai trò chưa đọc → `{updated}`. Ghi `readAt`, phát notification:changed sau commit; IDs ngoài quyền không được cập nhật. |
| `middleware/auth.js`: `allowedDuringTutorLock` | Cho GET `/api/notifications` và POST `/api/notifications/read` khi khóa vai trò gia sư, vẫn áp dụng quyền chủ/vai trò/CSRF. Khóa toàn tài khoản tiếp tục 403. |
| `realtime.js`: `identity`, `roomAccess`, `attachRealtime` | Nhận phiên Admin cho phòng `admin:<id>`; giữ guard vai trò Client tại roomAccess. Tạo index notifications `(recipientId,recipientRole,createdAt DESC,_id DESC)`. Phát invalidation rỗng cho đúng phòng sau commit. |
| `components/NotificationBell.jsx`: `NotificationBell`, `Bell`, `destination` | SiteHeader/AdminLayout/ConsoleLayout dùng chung; tách key id:role, sắp mới nhất, badge, phân trang, đánh dấu và điều hướng. Nhận notification:changed qua useResource; setInterval 30 giây khi trang hiển thị, lấy bù khi visibilitychange; cleanup khi unmount. Không chạy cron server, không tải tin chat theo lịch. |
| `auth/AuthContext.jsx`, `auth/useResource.js` | Socket chung thêm Admin. `/api/notifications` nhận notification:changed; counts/badges Admin làm mới từ sự kiện này. Các trang Token nghe `edu:tokens-updated` sau thao tác để làm mới cả khi thiếu socket. |

Kiểm thử: `server/test/paymentSandbox.test.js`, `server/scripts/ui.mjs`. Không bỏ hàm/API cũ. [Biên bản](./sessions/2026-12-26-uc4-sandbox-thong-bao.md).

## 27/12/2026 · UC10 · Thông báo, chính sách và giao diện

| Nơi định nghĩa / ký hiệu | Hợp đồng và nơi gọi |
|---|---|
| `services/domain.js`: `notifyCaseAdmins(caseId,session)` | `reports.submitClientReport`, `adminCases.createAdminCase`, `routes/moderation.report`; upsert notification theo vụ/admin active và phát invalidation sau commit. Không phát nếu rollback/gửi lại. |
| `services/reportCatalog.js`: `REPORT_REASONS` | Mẫu UC10.7 dùng chung `DEFAULT_POLICY_REASONS` và `routes/moderation.proposed`; không công bố hay sửa DB. |
| `services/adminCases.js`: `planCaseDecision`, `computeCaseImpactPreview`, `resolveReasonCatalog(role,session,occurredAt)` | Dùng cùng kế hoạch cho preview/decide; dùng ranking hiện có, tra chính sách đúng ngày sự việc, T02 phải có `stopped:true` mới tính K. OTHER 0 không tăng bộ đếm khóa. |
| `previewCaseImpact(id,body,adminUser)` | POST `/api/admin/cases/:id/preview`: nhánh mới nhận version/itemVerdicts, kiểm người xử lý; trả impactPreview với canIssue/blockingReason. `decideAdminCase` chặn 403 chưa nhận, 409 bản cũ/chưa có chính sách công bố phù hợp. |
| `services/reportAccountSearch.js`: `searchReportAccounts(query)` | GET `/api/admin/report-accounts?q=&role=`: quyền cases; q 2–80 ký tự, vai trò parent/tutor, tối đa 20, tìm không dấu/regex được escape; chỉ trả id/name/displayName/role. 400 sai input, 403 sai quyền. |
| `getAdminCase`, `routes/moderation` GET `/cases/:id` | Nhánh mới trả messageEvidence đã chọn và metadata tệp; nhánh cũ trả legacy/decisions/responses/reasonCatalog. Cần cases, 404 không tồn tại. |
| `services/caseActions.js`: `listActions` | Thêm description vào cáo buộc chính chủ; vẫn không lộ người tố cáo/chứng cứ riêng/ghi chú nội bộ. |
| `pages/admin/AdminCasesPage.jsx`: `CasesList`, `CaseDetail`, `AccountPicker`, `CreateCase` | `/admin/cases` → `/admin/cases/:id`; lựa chọn theo tên, bằng chứng tại chỗ, tự cập nhật preview, claim/confirm/decide/supplement/reverse/merge theo API cũ/mới. |
| `components/ReportModal.jsx`, `CriteriaReviewForm.jsx`, `Uc10Modal.jsx` | Form phản ánh 3 bước dùng chung hai vai trò; đánh giá 5 tiêu chí dùng chung định kỳ/cuối. Modal portal giữ focus, cố định đầu/cuối và chỉ cuộn thân. |
| `components/EvidenceViewer.jsx`, `FilePicker.jsx`, `utils/uc10.js` | Tải chứng cứ theo phiên/vai trò, xem ảnh/PDF/tin nhắn tại chỗ; upload tiếng Việt; nhãn mã ngắn và ngày dd/mm/yyyy; không thay ID lưu DB. |
| `pages/SupportPage.jsx`, `features/CaseActions.jsx` | Một form `/api/me/support`, giữ danh sách phiếu cũ `/api/support` bên dưới; mở mục theo ?case=, gửi giải trình. |

Kiểm thử: `server/test/uc10.test.js`, `adminCasesRefunds.test.js`, `adminPolicies.test.js`, các ca UC10 được chọn trong `workflow.test.js`, `client/src/utils/uc10.test.js`, `server/scripts/uc10-ui.mjs`. [Biên bản và bảng chênh lệch UC10.7](./sessions/2026-12-27-uc10.md).

## 30/12/2026 · UI thống nhất, Hỗ trợ và UC10

- components/ActionMenu.jsx: actions/children, quyền do caller, disabled/loading, danger/divider, align; một menu toàn trang, portal, keyboard, focus. components/Drawer.jsx: native dialog; components/AccountMenu.jsx, ExpandableText.jsx, AdminDateInput.jsx và Icon.jsx dùng chung.
- utils/supportSuggestions.js: supportSuggestions/guideForQuestion; SupportPage dùng verification/tokens/connections/teaching/review-form hiện có để gợi ý và liên kết route, không tạo dữ liệu fallback giả.
- services/reportPolicies.js: applyReportPolicy(body, adminUser); POST /api/admin/report-policies/apply, quyền policies+CSRF. sourcePolicyId/editVersion/requestId/reasons/initialize/reason; idempotent, transaction, 400/409, giữ các endpoint nháp/công bố cũ.
- services/commentModeration.js: classifyPublicComment; dùng chung cho đánh giá định kỳ và phiếu cuối.
- services/ranking.js: refreshTutorRating(tutorId, session), chỉ cập nhật thống kê Rating; priorityScore và worker giữ nguyên.
- services/reviews.js: updateOwnReviewComment, PATCH /api/reviews/:id/comment, parent sở hữu + CSRF + commentVersion; không ghi lại sao. reportPublicReview, POST /api/reviews/tutor/:tutorId/comments/:publicId/report, Client đăng nhập + CSRF; giữ trạng thái công khai, hậu kiểm chống trùng. publicId là mã công khai thay cho ID review gốc trong danh sách công khai. listAdminReviews thêm hidden/reported; moderateAdminReview hỗ trợ hidden và căn cứ vô hiệu hóa.

## 30/12/2026 · Điểm, nhận xét và kháng nghị

| Định nghĩa | Caller, hợp đồng, quyền và tác động |
|---|---|
| services/teaching.js finalResponse | Phiếu cuối criteria-v2: >=3 câu có sao không cần comment; dưới ngưỡng vẫn cần phản hồi. queueFinal ingest và cập nhật Rating ngay, không chờ gia sư. |
| services/reviews.js submitPeriodicReview / updateOwnReviewComment | Tăng commentVersion khi văn bản/quyền chia sẻ đổi, giữ quyết định nếu gửi lại cùng nội dung; sự kiện sau commit làm mới đúng người. Parent + sở hữu + CSRF. |
| services/reviews.js reportPublicReview | POST /api/reviews/tutor/:tutorId/comments/:publicId/report. Thêm kind=appeal, reason 5–500, evidenceIds <=3 hoặc evidenceRef <=1000, commentVersion tùy chọn. Appeal bắt buộc tutorId chính chủ, bằng chứng thuộc người/vai trò và chưa gắn; 400/403/409 theo lỗi. Idempotent theo người/phiên bản; không tự ẩn/đổi sao. |
| services/reviews.js listMyReviews / listAdminReviews | /mine nhánh tutor thêm publicId, version, removed và kháng nghị chính chủ/kết quả đã chiếu an toàn. Admin cases thêm reports/snapshot/bằng chứng/lịch sử và ba version. hidden bao gồm rejected. API công khai thêm commentVersion nhưng không trả thông tin báo cáo/tệp. |
| services/reviews.js moderateAdminReview | POST /api/admin/reviews/:id/moderate, admin cases + CSRF, reason luôn bắt buộc. UI gửi commentVersion/reportRevision/moderationVersion, 409 khi cũ. Atomic quyết định/history/giải quyết reports/audit/notifications. removeFromScore cần enum căn cứ; restoreToScore khôi phục và xóa căn cứ hiện hành. |
| services/reviews.js reconcileUnmoderatedComments | Nội bộ khi đọc, chỉ phân loại phiếu v2 pending chưa xử lý/đánh dấu; điều kiện kiểm tra lại khi ghi. Không tự thay quyết định/Rating. |
| services/reports.js uploadReportEvidence / readReportEvidence / submitClientReport | Dùng storage/route cũ. reviewReportId ngăn tái sử dụng tệp đã gắn kháng nghị; quyền đọc uploader hoặc Admin cases giữ nguyên. |
| middleware/auth.js allowedDuringTutorLock | Thêm GET mine/evidence, POST upload và kind=appeal đúng URL. Chủ sở hữu tiếp tục kiểm tra trong service. Khóa toàn tài khoản vẫn chặn, không cấp chat/Token/moderate. |
| components/ReviewReportForm.jsx / features/TutorReviewAppeals.jsx | Modal lý do + tệp/tham chiếu, danh sách chính chủ ở TeachingPanel/SupportPage, drawer kết quả và bằng chứng riêng. TutorProfile dùng chung form theo chủ hồ sơ. |
| pages/admin/AdminReviewModerationPanel.jsx | Danh sách bốn tab, nút Ẩn/Cho phép, drawer có tệp/snapshot/lịch sử; modal quyết định bắt buộc lý do và căn cứ khi vô hiệu hóa. |
| auth/AuthContext.jsx / useResource.js / NotificationBell.jsx | edu:reviews-updated sau mutate, notification/teaching invalidation cho danh sách. reviewReported mở hàng báo cáo Admin; reviewDecided mở Hỗ trợ gia sư hoặc Lớp học phụ huynh. notificationScope lọc quyền cases khi đọc thông báo. |

[Biên bản và kiểm chứng](./sessions/2026-12-30-uc10-danh-gia-khang-nghi.md). Không xóa API/hàm cũ; không thay route hoặc luồng Token.

## 30/12/2026 · Tên thương hiệu và slogan

components/Brand.jsx: tên hiển thị Educonnect+, brand__tagline chứa đủ slogan trong header/footer. SiteHeader và SiteFooter dùng chung component. HomePage bỏ slogan lặp ở hero. styles/refinement.css bảo đảm slogan không bị ẩn ở breakpoint, header mobile 96px và menu mở bên dưới. Nhãn trang đăng nhập/đăng ký/404/Admin, title/description HTML và mẫu thư dùng Educonnect+. Không đổi tên package, route, file logo, domain, cookie hoặc dữ liệu tài khoản. [Biên bản](./sessions/2026-12-30-brand-slogan.md).

30/12/2026 · HomePage `.audience-card`: styles.css sửa màu chữ nhánh Phụ huynh và bỏ opacity mô tả, dùng primary/text trên nền sáng cho cả hai thẻ. Không đổi hàm/API/route. [Kiểm chứng tương phản](./sessions/2026-12-30-home-tuong-phan.md).

## 30/12/2026 · Chuông tin nhắn

- services/connections.js sendMessage(req,attachment): dùng chung POST messages, POST files và socket message:send. Ghi notification message:<UUID>, type messageReceived, reference connectionId, người/vai trò nhận do server xác định. Transaction chung; retry đã có receipt trả bản cũ và không tạo notification/event. Tin bị chặn không tạo thông báo. Không đổi API, Token hoặc quyền chat/tệp.
- components/NotificationBell.jsx labels/destination và utils/teachingForm.js NOTIFICATION_LABELS: nhãn Bạn có tin nhắn mới; chuông bấm tới /connections?id=<reference>, dùng POST notifications/read như cũ. Không hiển thị nội dung tin hoặc byte file.
- server/scripts/message-notifications-ui.mjs: Chrome + API/Socket.IO + DB cô lập, hai chiều, người nhận ở trang khác/đang mở chat, retry HTTP của tin socket, ngoại tuyến/đăng nhập lại mobile và Token giữ nguyên. [Kết quả](./sessions/2026-12-30-uc2-chuong-tin-nhan.md).
