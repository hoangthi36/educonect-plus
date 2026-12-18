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
| client/src/pages/RealDashboardPage.jsx | RealDashboardPage | Đọc /api/admin/summary cho admin |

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

Các route UI tại client/src/App.jsx gồm /, /tutors, /tutors/:tutorId, /posts, /login, /register, /support, /account/profile, /parent/dashboard, /tutor/dashboard, /tutor/credits và /admin. /support dùng StatusPage. /admin hiện dùng RealDashboardPage trong PublicLayout.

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

Hai bên gửi, chỉ người nhận đồng ý hoặc từ chối. Cặp có một kết nối mở. Chat lưu MongoDB, đồng bộ theo sequence 2,5 giây. Trước xác nhận chỉ text và regex, lọc cả đề xuất. Xác nhận đúng phiên bản dùng hold, tạo teachingRecords, báo UC10 trong transaction. Sau đó mở liên hệ tự nguyện, JPG, PNG, PDF riêng theo cặp. Demo chuyển sang hai chiều và bỏ báo hỏng lần hai.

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

## UC3 · search · 18/12/2026

- **Mount và router:** `server/src/app.js` gắn `tutorsRouter()` (`server/src/routes/tutors.js`) tại `/api/tutors` (`/featured` khai báo trước `/:id`). Quyền: công khai (lọc nội bộ theo UC8: `verification.status === 'verified'`, `User.accountStatus === 'active'`, `tutorIncidents.length < 4`).
- **Endpoints và hàm gọi:**
  - `GET /api/tutors/featured` → `listFeaturedTutors(query)` — đầu vào tùy chọn `subject`, `level`, `location`, `minPrice`, `maxPrice`; trả `{ items, asOf }` tối đa 10 thẻ theo công thức `9 + 1`. Caller: `client/src/pages/HomePage.jsx` qua `Resource`.
  - `GET /api/tutors` → `searchTutors(query)` — đầu vào `q`, `subject`, `level`, `location`, `minPrice`, `maxPrice`, `near`, `lat`, `lng`, `radius`, `sort` (`relevance` | `price_asc` | `price_desc` | `distance`), `limit` (1–50, mặc định 12), `cursor`; trả `{ items, total, nextCursor, asOf, sort }`. Lỗi `400 VALIDATION_ERROR` khi bộ lọc/tọa độ/cursor sai. Caller: `client/src/pages/TutorsPage.jsx` qua `Resource`.
  - `GET /api/tutors/:id` → `getPublicTutor(id)` — trả chi tiết công khai cho hồ sơ hợp lệ (gồm `education`, `occupation`, `institution`, `degree`, `major`, `introduction`, `approach`, `achievements`, `availability`, `positiveRate`, `criteriaSummary`, `offers`, `verifiedDocuments` không gồm `identity`); trả `404 DOMAIN_404` nếu ID không hợp lệ, chưa duyệt, bị vô hiệu hoặc khóa 4 vụ. Caller: `client/src/pages/TutorProfilePage.jsx` qua `Resource`.
- **Hàm thuần và ánh xạ (`server/src/services/tutors.js`):** `normalizeText`, `haversineKm`, `extractCoords`, `encodeCursor`, `decodeCursor`, `parseSearchQuery`, `matchOffers`, `computeSearchRank`, `selectFeatured`, `toPublicTutorCard`, `toPublicTutorDetail`. Đọc `verification`, `users` (`User`), `tutorStats` (nếu có); dùng `hasContact` từ `services/connections.js`.
- **Giao diện & helper Client (UC3 Tác vụ 2):**
  - `client/src/utils/tutorFormat.js`: `documentKindLabels`, `criteriaLabels`, `sortOptions`, `levelSuggestions`, `formatVnd`, `formatRating`, `formatDistance`, `buildActiveFilterChips`. Caller: `TutorCard.jsx`, `TutorsPage.jsx`, `TutorProfilePage.jsx`.
  - `client/src/components/TutorCard.jsx`: thẻ gia sư hiển thị học phí khớp (`matchedOffer`), nhãn minh chứng (không gồm `identity`), khoảng cách và `Chưa có đánh giá` khi `N = 0`.
  - `client/src/pages/TutorsPage.jsx`: gọi `GET /api/tutors` qua `apiRequest` với debounce `200ms` + `AbortController` + nối trang bằng `nextCursor`, quản lý tham số URL (`q`, `subject`, `level`, `location`, `minPrice`, `maxPrice`, `sort`, `near`, `lat`, `lng`, `radius`), `ActiveFilterChips` và `navigator.geolocation`.
  - `client/src/pages/TutorProfilePage.jsx`: gọi `GET /api/tutors/:id` qua `useResource`/`Result`, render `NotFoundPage` khi `404`, hiển thị bảng `offers`, `positiveRate`, `criteriaSummary` và gọi `POST /api/connections` qua `AuthContext.mutate` khi phụ huynh gửi yêu cầu trao đổi (điều hướng tới `/connections`).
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
  - `client/src/pages/admin/AdminOverviewPage.jsx`: gọi `GET /api/admin/summary` qua `useResource`/`Result`, liệt kê lối vào theo `user.permissions`.
  - `client/src/pages/admin/AdminSectionPage.jsx`: kiểm tra `hasAdminPermission`, tái sử dụng `AccountControl`, `Verification(admin=true)`, `Ledger(audit=true)` cho `parents`/`tutors`/`verifications`/`tokens`; hiển thị trạng thái chờ triển khai cho `posts`, `connections`, `refunds`, `cases`, `report-policies`, `support`, `audit`.

## Admin · 18/12/2026 · Tác vụ 2

- **Endpoint & Service:**
  - `GET /api/admin/dashboard` trong `server/src/routes/adminRoutes.js` (`requireAuth`, `requireRole('admin')`) → `getAdminDashboard(query, req.authUser)` tại `server/src/services/adminDashboard.js`. Đầu vào `months` (1–24, mặc định 12) hoặc `from` & `to` (`YYYY-MM`); lỗi `400 VALIDATION_ERROR` khi tham số sai; ẩn `revenue` (`restricted: true`) nếu thiếu quyền `tokens`.
  - Hàm export tại `server/src/services/adminDashboard.js`: `DASHBOARD_TIMEZONE`, `getVietnamYearMonth`, `formatYearMonth`, `shiftYearMonth`, `monthStartUtc`, `buildMonthRange`, `aggregateMonthlyRevenue`, `getAdminDashboard`. Đọc `users`, `verification`, `moderationCases`, `posts`, `payments`, `refundRequests`, `teachingRecords`, `tokenLedger`.
- **UI Dashboard:**
  - `client/src/components/admin/RevenueChart.jsx`: biểu đồ cột doanh thu theo tháng có tooltip, bấm cột chuyển `/admin/tokens?month=YYYY-MM` và bảng số liệu thay thế.
  - `client/src/pages/admin/AdminOverviewPage.jsx`: đọc `GET /api/admin/dashboard` qua `useResource`/`Result`, đồng bộ `months`/`from`/`to` trên URL, render 4 hàng theo [admin.md](modules/admin.md).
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
