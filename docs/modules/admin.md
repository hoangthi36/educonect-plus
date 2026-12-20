# Admin · Quản trị Educonect+

[Đặc tả](../spec.md) · [Kiến trúc](../architecture.md) · [Hợp đồng](../symbol-index.md)

## Phạm vi và bố cục

Admin là khu vực vận hành riêng của UC1–10. Dùng route /admin/* với AdminLayout và trang đăng nhập quản trị riêng. Kiểm tra quyền nội bộ trên từng API. Dùng lại logo EC+, màu và bộ điều khiển biểu mẫu. Tách hẳn cây điều hướng khỏi Client. Không có hero, footer tiếp thị, menu tìm gia sư, chuyển vai trò hoặc công cụ kịch bản. Truy cập trực tiếp URL và tải lại phải giữ đúng guard. Chưa đăng nhập về trang đăng nhập admin, Client sai quyền thấy 403.

- Sidebar gồm Tổng quan, Phụ huynh, Gia sư, Duyệt hồ sơ, Bài đăng, Kết nối, Thanh toán và Token, Tố cáo và khiếu nại, Bồi hoàn, Cấu hình tố cáo, Hỗ trợ, Nhật ký. Nhóm theo nghiệp vụ, hiển thị số chờ từ API. Chỉ hiện mục được cấp quyền.
- Thanh trên gồm tên trang, breadcrumb, khoảng ngày, tìm theo mã khi thích hợp và tài khoản nội bộ. Bảng có bộ lọc URL, sắp xếp, phân trang phía server. Chọn dòng mở trang chi tiết hoặc panel bên phải, quay lại giữ bộ lọc. Trên điện thoại dùng menu thu gọn và trang chi tiết toàn màn hình.
- Mỗi thao tác trả trạng thái đang xử lý, thành công, xung đột phiên bản hoặc lỗi và nút thử lại. Chặn bấm lặp ở UI và chống xử lý lặp ở server. Khi lỗi từng khối, cho tải lại riêng. Không thay lỗi bằng số 0.

## Tổng quan /admin

| Vị trí | Thành phần | Định nghĩa và thao tác |
|---|---|---|
| Hàng 1 | Phụ huynh, Gia sư, Hồ sơ chờ duyệt, Vụ việc mở | Đếm tài khoản phân biệt theo từng vai trò chưa xóa, kể cả tài khoản khóa có phân tách trạng thái. Người hai vai trò xuất hiện trong cả hai thẻ. Tổng người dùng đếm ID duy nhất, loại admin. Nhấp thẻ mở danh sách cùng bộ lọc |
| Hàng 2 | Biểu đồ cột doanh thu bán Token theo tháng, tổng VND, số đơn thành công | Mặc định 12 tháng gồm tháng hiện tại. Đổi khoảng tháng. Tooltip và bảng số liệu thay thế. Nhấn cột để xem giao dịch của tháng |
| Hàng 3 | Danh sách chờ theo thời gian | Hồ sơ mới, đơn cần đối soát, tố cáo chờ xử lý, bồi hoàn chờ thực thi, bài chờ duyệt. Mỗi hàng có mã, thời gian chờ, trạng thái, người xử lý và tác vụ tiếp theo |
| Hàng 4 | Kết nối và chất lượng | Số xác nhận trong kỳ, lớp đang dạy tại thời điểm xem, số kết thúc trong kỳ, số vụ có căn cứ và số Token bồi hoàn |

Chốt mốc thời gian theo Asia/Ho_Chi_Minh, từ đầu tháng đến trước đầu tháng kế tiếp. Thẻ trạng thái hiện tại ghi thời điểm chụp, chỉ số theo kỳ dùng bộ lọc. Doanh thu thuần vận hành = tổng VND thực thu đã đối soát trong tháng trừ tiền thực đảo trong tháng đó. Mỗi mã giao dịch thành công tính một lần. Loại đơn chờ, thất bại, học phí gia đình trả trực tiếp, giữ/dùng Token và bồi hoàn bằng Token. Bổ sung tháng trống bằng 0 khi API thành công. Chỉ mở số liệu tài chính cho người có quyền. Nếu chưa cấu hình nguồn đối soát, hiển thị tình trạng tích hợp cùng dữ liệu đã xác thực, không cho tự xác nhận bằng nút giả.

## Quản lý tài khoản

Hai danh sách /admin/parents và /admin/tutors. Tìm tên, mã, email, lọc trạng thái và ngày tạo. Hiện số kết nối, ngày tạo, trạng thái. Gia sư có thêm trạng thái duyệt, số dư theo quyền, điểm sao và quyền nhận kết nối.

- **Thêm** — nhập thông tin hợp lệ theo UC1, chọn đúng vai trò. Kiểm tra email đã tồn tại, ngăn tạo trùng. Không tự nâng quyền admin hoặc bỏ qua bộ hồ sơ gia sư. Khi dịch vụ mời qua email chưa cấu hình, nêu rõ giới hạn, không báo đã gửi.
- **Sửa** — chỉ trường trong danh sách cho phép, so phiên bản trước ghi. Đổi giấy tờ bắt buộc quay lại UC8. Không sửa trực tiếp điểm, số dư, mật khẩu hoặc lịch sử.
- **Khóa, mở, xóa, khôi phục** — modal hiển thị mã đối tượng, phạm vi, ảnh hưởng, yêu cầu lý do. Đề xuất xóa mềm theo vai trò, tách thao tác khóa toàn tài khoản. Giữ tham chiếu, sổ Token, lịch sử và bằng chứng. Trước xóa kiểm tra khoản giữ, lớp đang dạy, đơn chờ hoặc tranh chấp. Nếu vướng, báo mã cần xử lý, không tự hủy lớp hoặc mất Token. Thu hồi quyền và socket đúng phạm vi. Mở lại phải kiểm tra các lý do khóa khác.

## Duyệt hồ sơ /admin/verifications

Chia tab Chờ duyệt, Đang xử lý, Cần bổ sung, Đã duyệt, Từ chối. Hiển thị mã hồ sơ, tên, thời điểm nộp, phiên bản và số tài liệu đạt. Nhận xử lý → đối chiếu thông tin và ảnh chân dung, CCCD, CV → đánh dấu từng mục đạt/cần bổ sung/từ chối → kết luận toàn hồ sơ. Yêu cầu lý do theo từng tài liệu chưa đạt. Chỉ cho duyệt khi cả ba mục bắt buộc của phiên bản hiện hành đều đạt. Tài liệu tự chọn có hàng chờ riêng, không chặn bộ bắt buộc. Thông báo kết quả cho đúng gia sư. Hai admin duyệt đồng thời chỉ một quyết định hợp lệ.

## Bài đăng /admin/posts

Hai tab Nhu cầu phụ huynh và Quảng cáo, ưu đãi gia sư. Lọc tác giả, môn, khu vực, trạng thái, khoảng ngày. Xem trước, thêm cho đúng chủ được chọn, sửa, duyệt, ẩn, xóa mềm và khôi phục. Lưu riêng chủ bài và admin thao tác. Kiểm tra quyền tác giả, bộ lọc chữ, OCR ảnh bài công khai và điều kiện UC7 như đường Client. Ảnh chưa kiểm tra ở trạng thái chờ. Sửa bài giữ mốc công khai đầu. Ẩn/xóa làm mới bảng tin, không đóng kết nối đã tạo.

## Tố cáo, khiếu nại và bồi hoàn

- /admin/report-policies — danh mục theo hai vai trò UC10.7. Xem mã, nhóm, yêu cầu bằng chứng, mức phạt, thời hạn và ngày hiệu lực. Tạo nháp, chỉnh sửa, duyệt công bố theo quyền, ngừng áp dụng cho vụ mới. Giữ phiên bản đã dùng. Mục Khác theo UC10.8.
- /admin/cases — nhóm theo người bị phản ánh, mã hành vi, trạng thái và người phụ trách. Chi tiết từng mục đặt cạnh bằng chứng, giải trình và lịch sử. Nhận xử lý, yêu cầu bổ sung, gộp trùng, bác hoặc xác nhận có căn cứ. Khiếu nại quyết định phải liên kết vụ gốc. Xem trước ảnh hưởng điểm và quyền theo phiên bản chính sách. Đảo quyết định tạo lịch sử mới.
- /admin/refunds — hiện giao dịch gốc, hai xác nhận, bằng chứng, quyết định, mã bút toán. Admin duyệt hoặc bác kèm lý do. UC5 thực thi duy nhất một lần với giao dịch đủ điều kiện. Nếu lỗi, giữ Chờ thực thi và cho thử lại cùng khóa. Chỉ báo hoàn thành sau khi xác minh ghi sổ, cập nhật thống kê và thông báo. Tách quyết định xử phạt khỏi quyết định hoàn.
- /admin/audit — ghi actor, đối tượng, loại thao tác, thời gian, lý do, trạng thái trước/sau đã lọc, mã liên kết. Tránh ghi nội dung CCCD, CV, cookie, mật khẩu và dữ liệu riêng không cần thiết.

## Phân công và nghiệm thu

Thi phụ trách guard, tài khoản, xét giấy tờ, nguồn doanh thu và bút toán. Duy Anh phụ trách layout, biểu đồ, bài đăng, vụ việc và cấu hình. Hai người ghép luồng hoàn qua UC5. Tái sử dụng khóa quyền thực tế trong repo.

Trên DB kiểm thử riêng, tạo một tài khoản có hai vai trò, kiểm tra hai thẻ và tổng duy nhất. Khi có nguồn đối soát kiểm thử, kiểm tra hai đơn 300.000đ thành công, một callback trùng và một đơn chờ cho tổng 600.000đ. Hoàn một Token vẫn là 600.000đ. Kiểm tra giao tháng, lọc từ biểu đồ xuống đơn, xung đột phiên bản, truy cập trái quyền và khôi phục bài. Chưa có nguồn đối soát thì ghi kiểm thử tích hợp bị chặn, chỉ kiểm thử phép tổng hợp bằng dữ liệu test cô lập.

Tham khảo [TutorCruncher Dashboard](https://help.tutorcruncher.com/en/articles/14182645-managing-the-administrator-dashboard), [Analytics](https://tutorcruncher.com/features/total-business-oversight) và [quy trình đăng ký Preply](https://help.preply.com/en/articles/4175138-register-to-teach-on-preply). Các định nghĩa doanh thu và quyền trong tài liệu này theo Educonect+.

## Tiến độ · 18/12/2026 · Tác vụ 1 · Layout & đăng nhập quản trị

- **Đã triển khai:**
  - Tách `/admin/login` ([AdminLoginPage.jsx](../../client/src/pages/admin/AdminLoginPage.jsx)) và toàn bộ nhánh `/admin/*` khỏi `PublicLayout` trong [App.jsx](../../client/src/App.jsx).
  - Thêm prop `loginPath = '/login'` tại [RequireAuth.jsx](../../client/src/features/auth/RequireAuth.jsx) để chuyển người dùng chưa đăng nhập khi vào `/admin/*` về `/admin/login?next=...` (Client sai role nhận `403` `ForbiddenPage`).
  - Tạo [AdminLayout.jsx](../../client/src/layouts/AdminLayout.jsx) và [admin.css](../../client/src/styles/admin.css): sidebar 12 mục chia 4 nhóm từ [adminNav.js](../../client/src/utils/adminNav.js) lọc theo `user.permissions`, thanh trên có breadcrumb, menu drawer mobile, thông tin tài khoản nội bộ và nút đăng xuất về `/admin/login`.
  - Tạo [AdminOverviewPage.jsx](../../client/src/pages/admin/AdminOverviewPage.jsx) (nối `/api/admin/summary` qua `Result` với thử lại khi lỗi) và [AdminSectionPage.jsx](../../client/src/pages/admin/AdminSectionPage.jsx) tái sử dụng `AccountControl` (`/admin/parents`, `/admin/tutors`), `Verification admin` (`/admin/verifications`), `Ledger audit` (`/admin/tokens`), kiểm tra quyền từng mục và hiện trạng thái chưa triển khai trung thực cho các mục chờ Tác vụ 2–6.
- **Còn mở (Tác vụ 2–6):** Dashboard 4 hàng + biểu đồ cột doanh thu 12 tháng (`GET /api/admin/dashboard`), quản lý bài đăng `/admin/posts`, cấu hình tố cáo `/admin/report-policies`, xử lý vụ việc & bồi hoàn `/admin/cases` – `/admin/refunds`, nhật ký `/admin/audit`.
- **Biên bản:** [2026-12-18 · Admin Tác vụ 1 · Layout & đăng nhập quản trị](../sessions/2026-12-18-admin-layout-login.md).

## Tiến độ · 18/12/2026 · Tác vụ 2 · Dashboard & biểu đồ doanh thu

- **Đã triển khai:**
  - Service tổng hợp tại [adminDashboard.js](../../server/src/services/adminDashboard.js) và endpoint `GET /api/admin/dashboard` trong [adminRoutes.js](../../server/src/routes/adminRoutes.js) (giữ nguyên `/api/admin/summary`).
  - Hàng 1 đếm `Phụ huynh` và `Gia sư` gồm cả tài khoản hai vai trò (`otherProfile`), tách trạng thái hoạt động/khóa và đếm `uniqueClients` duy nhất (loại `admin`), kèm `pendingVerifications`, `openCases`.
  - Hàng 2 tổng hợp doanh thu bán Token 1–24 tháng (mặc định 12) theo múi giờ `Asia/Ho_Chi_Minh` (chốt giao tháng ở `00:00+07:00`), loại trùng đơn `payments`, bỏ đơn chờ/review, lấp tháng trống bằng `0`, ẩn hoàn toàn khi thiếu quyền `tokens` và thông báo rõ trạng thái chưa cấu hình cổng đối soát VietQR tự động.
  - Hàng 3 tổng hợp hàng chờ ưu tiên theo thời gian chỉ thuộc các quyền admin được cấp; Hàng 4 đếm `confirmedInPeriod`, `activeClasses`, `endedInPeriod`, `confirmedCasesInPeriod`, `refundedTokensInPeriod`.
  - Giao diện [RevenueChart.jsx](../../client/src/components/admin/RevenueChart.jsx), [AdminOverviewPage.jsx](../../client/src/pages/admin/AdminOverviewPage.jsx) và [AdminSectionPage.jsx](../../client/src/pages/admin/AdminSectionPage.jsx) hỗ trợ đổi khoảng tháng trên URL, tooltip, bấm cột mở `/admin/tokens?month=YYYY-MM` và bảng số liệu thay thế; không thay lỗi bằng số `0`.
- **Còn mở:** Lọc chi tiết theo tháng trên API `/api/tokens/audit`, nguồn đối soát đảo tiền thực tế từ cổng thanh toán, và Tác vụ 3–6 (`/admin/posts`, `/admin/report-policies`, `/admin/cases`, `/admin/refunds`, `/admin/audit`).
- **Biên bản:** [2026-12-18 · Admin Tác vụ 2 · Dashboard & biểu đồ doanh thu](../sessions/2026-12-18-admin-dashboard-bieu-do.md).

## Tiến độ · 18/12/2026 · Tác vụ 3 · Quản lý bài đăng

- **Đã triển khai:**
  - Helper ghi nhật ký tại [adminAudit.js](../../server/src/services/adminAudit.js) (`recordAdminAudit`) và service bài đăng tại [adminPosts.js](../../server/src/services/adminPosts.js) (`listAdminPosts`, `getAdminPost`, `createAdminPost`, `updateAdminPost`, `softDeleteAdminPost`, `restoreAdminPost`), gắn 6 endpoint `/api/admin/posts*` trong [adminRoutes.js](../../server/src/routes/adminRoutes.js) bảo vệ bằng `requirePermission('posts')` và CSRF `protect`.
  - Lưu riêng `authorId` (chủ bài: phụ huynh active hoặc `verifiedTutor`) và `createdByAdminId`/`updatedByAdminId`; kiểm tra `hasContact` cho toàn bộ trường văn bản; giữ nguyên `firstPublishedAt` khi sửa hoặc khôi phục; khóa phiên bản `version` (`409` khi cũ); xóa mềm/khôi phục không đóng `connections` đã tạo; ghi `adminAudit` trong cùng transaction.
  - Giao diện [AdminPostsPage.jsx](../../client/src/pages/admin/AdminPostsPage.jsx) gắn vào [AdminSectionPage.jsx](../../client/src/pages/admin/AdminSectionPage.jsx) và [admin.css](../../client/src/styles/admin.css): 2 tab (`Nhu cầu phụ huynh`, `Quảng cáo, ưu đãi gia sư`), bộ lọc đồng bộ URL, soạn thảo/xem trước, duyệt, ẩn/cần sửa/xóa mềm/khôi phục có lý do bắt buộc và chống bấm lặp.
- **Còn mở:** Tải ảnh bài đăng và OCR ảnh công khai chưa mở ở mốc hiện tại; kết nối từ `/posts` của Client (UC7); và Tác vụ 4–6 (`/admin/report-policies`, `/admin/cases`, `/admin/refunds`, `/admin/audit`).
- **Biên bản:** [2026-12-18 · Admin Tác vụ 3 · Quản lý bài đăng](../sessions/2026-12-18-admin-bai-dang.md).

## Tiến độ · 18/12/2026 · Tác vụ 4 · Cấu hình tố cáo

- **Đã xong Backend (`server/src/services/reportPolicies.js`, `server/src/routes/adminRoutes.js`):**
  - 6 endpoint `/api/admin/report-policies*` (`GET`, `GET /:id`, `POST`, `PATCH /:id`, `POST /:id/publish`, `POST /:id/retire`) bảo vệ bởi `requirePermission('policies')` và CSRF `protect` cho thao tác ghi.
  - Mẫu chuẩn UC10.7 theo vai trò bị tố cáo (`tutor`: `T01`–`T07` + `OTHER`, giữ `T02.countsTowardK = true`; `parent`: `P01`–`P06` + `OTHER`), ép mức phạt chuẩn `{5, 10, 20}` và thời hạn `1..365` ngày, riêng `OTHER` luôn `0` điểm / `0` ngày.
  - Vòng đời phiên bản: tạo nháp mới từ mẫu chuẩn hoặc nhân bản từ `sourcePolicyId`, khóa chỉnh sửa đồng thời bằng `editVersion` (`409`), khóa bất biến khi đã `published`/`retired` (`409`), công bố bản mới tự động chuyển bản `published` trước đó của cùng `subjectRole` sang `retired` trong `transaction()`, và ghi `adminAudit` (`targetType: 'report_policy'`).
- **Đã xong Frontend (`client/src/pages/admin/AdminPoliciesPage.jsx`, `AdminSectionPage.jsx`, `client/src/styles/admin.css`):**
  - 2 tab vai trò bị tố cáo (`tutor`, `parent`), lọc trạng thái và từ khóa đồng bộ URL, hiển thị phiên bản đang áp dụng, tạo nháp từ mẫu UC10.7 hoặc nhân bản từ phiên bản cũ, bảng sửa danh mục lý do ngay trên nháp, xem chi tiết bản đã khóa, và hộp xác nhận lý do bắt buộc khi công bố / ngừng áp dụng.
- **Đã kiểm thử:** `node --test server/test/adminPolicies.test.js` (1/1 đạt), `npm run test --workspace @educonect/server` (37/37 đạt), `npm run test --workspace @educonect/client` (11/11 đạt), `npm run lint`, `npm run build` (63 modules), `git diff --check`.
- **Còn mở:** Nối lựa chọn lý do từ `getActiveReportPolicy` vào luồng gửi tố cáo phía Client & xử lý vụ việc ở Tác vụ 5 (`/admin/cases`, `/admin/refunds`), và Tác vụ 6 (`/admin/audit`).
- **Biên bản:** [2026-12-18 · Admin Tác vụ 4 · Cấu hình tố cáo](../sessions/2026-12-18-admin-cau-hinh-to-cao.md).

## Tiến độ · 18/12/2026 · Tác vụ 5 · Vụ việc & bồi hoàn

- **Đã xong Backend (`server/src/services/adminCases.js`, `server/src/services/adminRefunds.js`, `server/src/routes/adminRoutes.js`):**
  - 9 endpoint `/api/admin/cases*` (quyền `cases`): danh sách/chi tiết kèm `reasonCatalog`, ghi nhận vụ mới/vụ khiếu nại liên kết `parentCaseId`, nhận xử lý (`assign`), yêu cầu bổ sung (`supplement`), xem trước ảnh hưởng điểm `D` / `K` / ngưỡng 4 vụ (`tutor`) hoặc chỉ số `C` (`parent`), gộp trùng (`merge`), kết luận từng mục (`decide`) và đảo quyết định (`reverse`). Luôn lấy mức trừ điểm/thời hạn từ cấu hình máy chủ, gọi `applyTutorIncident` (kèm `scheduleRankRefresh`) trong `transaction()`, tách ghi chú nội bộ khỏi kết luận gửi người dùng và lưu lịch sử bất biến `caseDecisions`.
  - 5 endpoint `/api/admin/refunds*` (quyền `refunds`): danh sách/chi tiết, tạo yêu cầu bồi hoàn, duyệt điều kiện 3 cờ (`parentConfirmed`, `tutorConfirmed`, `evidenceVerified`), bác yêu cầu, và thực thi hoàn 1 Token qua `refundApprovedCase` (UC5). Khi UC5 báo thiếu điều kiện hoặc lỗi sẽ rollback và giữ trạng thái `pending_execution` kèm `attempts` + `lastError` để thử lại cùng khóa; thực thi lại yêu cầu đã `completed` trả kết quả `idempotent`. Tách biệt hoàn toàn quyết định xử phạt khỏi quyết định hoàn Token.
- **Đã xong Frontend (`client/src/pages/admin/AdminCasesPage.jsx`, `client/src/pages/admin/AdminRefundsPage.jsx`, `AdminSectionPage.jsx`, `client/src/styles/admin.css`):**
  - UI `/admin/cases`: 2 tab vai trò bị phản ánh (`tutor`, `parent`), lọc URL (`status`, `primaryGroup`, `q`), form ghi nhận vụ/khiếu nại, chi tiết cáo buộc đặt cạnh bằng chứng & giải trình, phân loại lại `OTHER`, xem trước ảnh hưởng cũ/mới, khóa `version`, lịch sử `caseDecisions`.
  - UI `/admin/refunds`: lọc trạng thái/từ khóa đồng bộ URL, tạo yêu cầu bồi hoàn, duyệt 3 điều kiện UC5 kèm lý do, bác kèm lý do, nút thực thi / thử lại UC5 hiển thị mã bút toán `tokenLedger`.
- **Đã kiểm thử:** `node --test server/test/adminCasesRefunds.test.js` (1/1 đạt), `npm run test --workspace @educonect/server` (38/38 đạt), `npm run test --workspace @educonect/client` (11/11 đạt), `npm run lint`, `npm run build` (65 modules).
- **Còn mở:** Nối form gửi tố cáo UC10 từ Client (chưa nằm trong phạm vi Admin) và **Tác vụ 6** (`/admin/audit` nhật ký thao tác quản trị tổng hợp).
- **Biên bản:** [2026-12-18 · Admin Tác vụ 5 · Vụ việc & bồi hoàn](../sessions/2026-12-18-admin-vu-viec-boi-hoan.md).

## Tiến độ · 18/12/2026 · Tác vụ 6 · Nhật ký quản trị

- **Đã xong Backend (`server/src/services/adminAudit.js`, `server/src/routes/adminRoutes.js`):**
  - Mở rộng `adminAudit.js` với `AUDIT_TARGET_TYPES`, `sanitizeAuditValue` (tự động lọc bỏ `passwordHash`, `cookie`, `cccd`, `cv`, `documents`, `objectKey`, `phone`, `address`, `emailNormalized`, `internalNote`, `secret`, buffer/tệp riêng cả lúc ghi trong `recordAdminAudit` lẫn lúc đọc), và `listAdminAudit(query)`.
  - Tổng hợp lịch sử từ 3 nguồn (`adminAudit`, `accountDecisions`, `verificationHistory`), làm giàu `actorName` an toàn (chỉ lấy `name`), hỗ trợ lọc `targetType`, `actorId`, `targetId`, `action`, `referenceId`, khoảng ngày `from`/`to` theo múi giờ `Asia/Ho_Chi_Minh`, tìm văn bản không dấu `q` và phân trang cursor (`limit`, `cursor`).
  - Gắn `GET /api/admin/audit` trong `adminRoutes.js` bảo vệ bằng `requirePermission('audit')`.
- **Đã xong Frontend (`client/src/pages/admin/AdminAuditPage.jsx`, `AdminSectionPage.jsx`, `client/src/styles/admin.css`):**
  - UI `/admin/audit`: bộ lọc đồng bộ URL (`targetType`, `action`, `actorId`, `targetId`, `from`, `to`, `q`), bảng dòng thời gian thao tác, xem chi tiết `before`/`after` đã lọc dữ liệu nhạy cảm, nút `Tải thêm nhật ký` qua `nextCursor`.
- **Đã kiểm thử:** `node --test server/test/adminAudit.test.js` (1/1 đạt), `npm run test --workspace @educonect/server` (39/39 đạt), `npm run test --workspace @educonect/client` (11/11 đạt), `npm run lint`, `npm run build` (66 modules).
- **Mốc phân công Duy Anh:** Hoàn thành đủ 6/6 tác vụ phần Admin (`AdminLayout` + `/admin/login`, `dashboard` + biểu đồ doanh thu, `/admin/posts`, `/admin/report-policies`, `/admin/cases` + `/admin/refunds`, `/admin/audit`).
- **Biên bản:** [2026-12-18 · Admin Tác vụ 6 · Nhật ký quản trị](../sessions/2026-12-18-admin-nhat-ky.md).

## Cập nhật · 18/12/2026 · UC7 Tác vụ 2 · Hàng chờ duyệt ảnh & OCR trên `/admin/posts`

- Bổ sung lọc `status=pending_images`, API `POST /api/admin/posts/:id/images/:imageId/review` (`clean`/`rejected` + lý do + `adminAudit`) và `POST /api/admin/posts/:id/images/:imageId/retry-ocr`, kèm giao diện duyệt ảnh & trạng thái OCR trong [AdminPostsPage.jsx](../../client/src/pages/admin/AdminPostsPage.jsx). Xem [2026-12-18 · UC7 Tác vụ 2](../sessions/2026-12-18-uc7-anh-ocr-admin.md).
