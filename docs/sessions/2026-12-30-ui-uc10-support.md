# 30/12/2026 · Chuẩn hóa UI, UC10 và Hỗ trợ

- Phụ trách: Codex. Triển khai liên tục trong phạm vi kế hoạch tổng đã được người dùng duyệt, gồm phần bổ sung Hỗ trợ.
- Kết quả: đã sửa source frontend/backend, chạy kiểm thử và chụp ảnh trên database cô lập. Không commit, push, deploy hoặc áp dụng chính sách vào database vận hành.
- Giữ các thay đổi local đã tồn tại trước phiên, gồm sửa tố cáo/ảnh chat, tài khoản, hồ sơ và tài liệu 28–29/12. Không khôi phục source toàn bộ từ Git.

## Giao diện và cách kiểm tra

| Phần | Thay đổi | Kiểm tra |
|---|---|---|
| Quy chuẩn | Be Vietnam Pro 400/500/600, màu navy/neutral, CSS variables, bỏ gradient và chữ in hoa trang trí, viền/focus rõ | Build, ảnh 375/768/1366/1920px |
| Header | Khoảng 64px, mục chọn gạch chân, thông báo, avatar chữ cái đầu và menu tài khoản; email/đăng xuất trong menu | Desktop/mobile; mở/đóng menu, điều hướng theo vai trò |
| ActionMenu | Một component dùng chung; actions/children, icon, disabled/loading, danger/divider; portal, một menu mở, Escape/arrow keys, focus, đóng ngoài, ngăn click lan lên dòng | Browser kiểm tra focus, một menu, bounding box và mở chi tiết không bị click dòng |
| Tìm gia sư | Lọc ngang, drawer mobile, khoảng cách/từ khóa/sắp xếp trong lọc khác; thẻ không lặp môn, trường đào tạo, giá/thời lượng, văn bản Xem thêm, fallback ảnh | Kết quả thật/trống, offline/thử lại, hồ sơ thiếu thông tin, gia sư xem hồ sơ người khác không có CTA kết nối |
| Bảng tin | Cột 640px, mô tả thu gọn, menu góc phải, giữ Gửi yêu cầu/Mở trò chuyện ngoài menu | Tạo bài qua API thật, Bài của tôi, menu và ảnh ở bốn kích thước |
| Chat/lớp | Chỉ ghim khi chờ xác nhận; sau xác nhận bỏ ghim/thẻ lặp, trạng thái gọn và liên kết đúng lớp; giữ phí, điều kiện Token và quyền tệp | API/Socket.IO thật: gửi đề xuất, xác nhận, bỏ ghim, dùng đúng 1 Token và mở lớp liên quan |
| Quản trị | Sidebar/icon, bỏ breadcrumb lặp; tài khoản dùng tab trạng thái, bộ lọc một hàng và drawer nâng cao; gộp tên/email, bỏ ID dài/cột phụ; chi tiết dùng drawer; ô ngày dd/mm/yyyy có lịch và kiểm tra ngày | Mở dòng bằng Enter, kiểm tra ngày 31/02 bị từ chối, 01/01/2020 gửi ISO; menu bài đăng mở đúng drawer |
| Hỗ trợ | Một cột, hướng dẫn nhanh theo vai trò, FAQ accordion, gợi ý từ trạng thái thật; form và phiếu đã gửi mở riêng; liên kết xác minh/Token/đề xuất/lớp | Phiếu gửi thật, link xác minh đúng route, không suy diễn số dư 0 khi dữ liệu chưa tải |

## UC10

- Chính sách nằm trong drawer của trang Tố cáo và khiếu nại; route cấu hình cũ vẫn mở được. Tab nhận xét không có nút Tạo vụ việc.
- Mặc định xem bản đang áp dụng; nếu chưa có, xem mẫu và xác nhận một lần. Không tự công bố nháp có sẵn hoặc thay dữ liệu production.
- `applyReportPolicy` tạo và công bố trong cùng transaction, khóa ghi theo vai trò, biên nhận `requestId`, kiểm tra bản nguồn và `editVersion`, lưu trước/sau/người/thời gian. Giữ nguyên quyết định cũ và quy tắc chọn chính sách theo thời điểm sự việc.
- `classifyPublicComment` dùng bộ lọc liên hệ/địa chỉ UC2: hợp lệ và đồng ý chia sẻ thì công khai; liên hệ bị chặn để sửa; dấu hiệu nhạy cảm/xúc phạm/spam chỉ chuyển hàng chờ. Không dùng sao thấp để phân loại vi phạm.
- Rating tự cập nhật với phiếu đại diện và công thức cũ; cập nhật riêng thống kê sao, không bật worker hoặc tự tính lại `priorityScore`.
- Báo cáo nhận xét tạo cờ hậu kiểm, chống trùng theo người/nhận xét và không tự ẩn. Phụ huynh sửa riêng nhận xét, không tạo lại Rating. Gửi lại nội dung không đổi giữ quyết định của người kiểm duyệt và các cờ hậu kiểm.
- Vô hiệu hóa Rating là thao tác riêng, cần lý do và căn cứ hợp lệ; ẩn/từ chối văn bản không tự loại Rating. UI mới bắt buộc chọn căn cứ. Tích hợp gọi `removeFromScore` cần cung cấp `invalidityReason` là `fraud`, `wrong_subject` hoặc `ineligible`.

## File và API

- Component thêm: `ActionMenu`, `AccountMenu`, `Drawer`, `ExpandableText`, `AdminDateInput`, `Icon`, `MyReviewComments`.
- CSS: variables trong `client/src/styles.css`, quy chuẩn `client/src/styles/refinement.css`, chuẩn hóa CSS các module đang sử dụng; không thêm dependency runtime.
- Frontend: header/layout, TutorCard, tìm/hồ sơ gia sư, bảng tin, kết nối/lớp học, Hỗ trợ và các bảng/trang Admin liên quan.
- Backend: `services/reportPolicies.js`, `reviews.js`, `ranking.js`, `teaching.js`, `tutors.js`; thêm `services/commentModeration.js`, nối middleware tại các route liên quan.
- API bổ sung: POST `/api/admin/report-policies/apply`; PATCH `/api/reviews/:id/comment`; POST `/api/reviews/tutor/:tutorId/comments/:publicId/report`. Endpoint cũ không bị xóa. Giữ phiên, CSRF, phân quyền, route và sổ Token.
- Thêm `reportPolicyHeads` và `reviewReports`; trường mới có mặc định cho bản ghi cũ, không migration phá dữ liệu. `publicId` cho phép báo cáo nhận xét mà không công khai ID review gốc.
- Đã đồng bộ spec, architecture, symbol-index và module search/posts/connections/admin/support/reviews bằng mục có ngày, giữ lịch sử cũ.

## Kiểm chứng

- `npm run lint`: qua.
- `npm run build`: qua.
- `npm test`: frontend 19/19, backend 135/135. Log: `uploads/.test-tmp/ui-refinement-final-tests.log`.
- `node --test --test-concurrency=1 server/test/uiRefinement.test.js server/test/commentModeration.test.js`: 8/8 sau hardening giữ quyết định khi gửi lại nhận xét không đổi. Log: `uploads/.test-tmp/refinement-specific-tests.log`.
- `node server/scripts/refinement-ui.mjs`: 47 kiểm tra, không có pageerror; Chrome thật, API và Socket.IO thật, MongoDB tạm. Bao gồm 40 lượt chụp ảnh của 10 màn tại 375/768/1366/1920px cùng kiểm tra empty/offline/retry, focus/menu, ngày, quyền xem công khai, hồ sơ thiếu trường và Admin chỉ có quyền chính sách vẫn truy cập được.
- Ảnh và `results.json`: `uploads/.test-tmp/refinement-ui-3PzLEM/`. Toàn bộ tên, bài và số liệu trong ảnh là fixture của database kiểm thử đã tách khỏi database vận hành.
- `git diff --check`: qua sau dọn whitespace.
- Có lỗi mã hóa pipeline PowerShell ở các đoạn mới trong lúc thực hiện, đã sửa bằng bản vá theo AST; lint/build/browser xác nhận sau sửa. Các script sửa nguồn tạm đã xóa, chỉ giữ script kiểm thử để chạy lại.

## Giới hạn và bàn giao

- Chưa triển khai lên hosting. Không thay `.env` hoặc chính sách/dữ liệu thật.
- Font tải từ Google Fonts; máy không truy cập được dịch vụ sẽ dùng font hệ thống dự phòng.
- Kiểm tra UI dùng Chrome; chưa xác minh trực tiếp Safari/iOS hoặc thiết bị vật lý.
- Menu chỉ chứa thao tác backend hiện có; không tự thêm mở lại/xóa ở trạng thái chưa hỗ trợ. Chính sách cũ thiếu tên người sửa hiển thị vai trò Quản trị viên, không tạo tên giả.
- Trạng thái: hoàn thành phạm vi triển khai local; người dùng review source và ảnh trước khi quyết định commit/deploy riêng.

## Danh sách file trong phạm vi phiên

Danh sách dưới đây loại các file chỉ có thay đổi tồn tại từ trước và không được sửa trong phiên này. File đã có thay đổi local trước đó được tiếp tục chỉnh bằng các bản vá có phạm vi.

- `client/index.html`
- `client/src/App.jsx`
- `client/src/components/AccountMenu.jsx`
- `client/src/components/ActionMenu.jsx`
- `client/src/components/AdminDateInput.jsx`
- `client/src/components/Brand.jsx`
- `client/src/components/Drawer.jsx`
- `client/src/components/ExpandableText.jsx`
- `client/src/components/Icon.jsx`
- `client/src/components/SiteHeader.jsx`
- `client/src/components/TutorCard.jsx`
- `client/src/components/Uc10Modal.jsx`
- `client/src/features/MyReviewComments.jsx`
- `client/src/features/TeachingPanel.jsx`
- `client/src/layouts/ConsoleLayout.jsx`
- `client/src/main.jsx`
- `client/src/pages/ConnectionsPage.jsx`
- `client/src/pages/HomePage.jsx`
- `client/src/pages/PostFeedPage.jsx`
- `client/src/pages/RealDashboardPage.jsx`
- `client/src/pages/SupportPage.jsx`
- `client/src/pages/TutorProfilePage.jsx`
- `client/src/pages/TutorsPage.jsx`
- `client/src/pages/admin/AdminAccountsPage.jsx`
- `client/src/pages/admin/AdminAuditPage.jsx`
- `client/src/pages/admin/AdminCasesPage.jsx`
- `client/src/pages/admin/AdminConnectionsPage.jsx`
- `client/src/pages/admin/AdminOverviewPage.jsx`
- `client/src/pages/admin/AdminPoliciesPage.jsx`
- `client/src/pages/admin/AdminPostsPage.jsx`
- `client/src/pages/admin/AdminRefundsPage.jsx`
- `client/src/pages/admin/AdminReviewModerationPanel.jsx`
- `client/src/pages/admin/AdminSupportPage.jsx`
- `client/src/pages/admin/AdminTokensPage.jsx`
- `client/src/pages/admin/AdminVerificationsPage.jsx`
- `client/src/pages/postWorkspace.css`
- `client/src/styles.css`
- `client/src/styles/admin.css`
- `client/src/styles/connections.css`
- `client/src/styles/credits.css`
- `client/src/styles/notifications.css`
- `client/src/styles/pages.css`
- `client/src/styles/refinement.css`
- `client/src/styles/support.css`
- `client/src/styles/uc10.css`
- `client/src/styles/verification.css`
- `client/src/styles/workspace.css`
- `client/src/utils/adminFormat.js`
- `client/src/utils/navigation.js`
- `client/src/utils/navigation.test.js`
- `client/src/utils/supportSuggestions.js`
- `client/src/utils/supportSuggestions.test.js`
- `client/src/utils/teachingForm.js`
- `client/src/utils/tutorFormat.js`
- `client/src/utils/tutorFormat.test.js`
- `docs/architecture.md`
- `docs/modules/admin.md`
- `docs/modules/connections.md`
- `docs/modules/posts.md`
- `docs/modules/reviews.md`
- `docs/modules/search.md`
- `docs/modules/support.md`
- `docs/sessions/2026-12-30-ui-uc10-support.md`
- `docs/spec.md`
- `docs/symbol-index.md`
- `server/scripts/refinement-ui.mjs`
- `server/src/app.js`
- `server/src/routes/adminRoutes.js`
- `server/src/routes/reviews.js`
- `server/src/services/commentModeration.js`
- `server/src/services/ranking.js`
- `server/src/services/reportPolicies.js`
- `server/src/services/reviews.js`
- `server/src/services/teaching.js`
- `server/src/services/tutors.js`
- `server/test/adminPolicies.test.js`
- `server/test/commentModeration.test.js`
- `server/test/tutors.test.js`
- `server/test/uiRefinement.test.js`
- `server/test/workflow.test.js`

Bổ sung cuối: bảng quản trị rút gọn ID kỹ thuật bằng formatAdminReference, giữ mã giao dịch ngân hàng nguyên vẹn; cột thao tác tài khoản ghim bên phải khi cần cuộn ngang. Các bảng hỗ trợ/nhật ký/tổng quan cũng mở chi tiết bằng click dòng và Enter/Space.
