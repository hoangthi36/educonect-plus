# 30/12/2026 · UC10 · Điểm tự ghi nhận, kháng nghị và UI tổng hợp

- Phụ trách: Codex. Chế độ liên tục theo yêu cầu “gom hết các ý kiến”, “dựng kế hoạch và triển khai”. Không chờ duyệt lại kế hoạch đã được người dùng cho triển khai.
- Giữ toàn bộ thay đổi local đã có, gồm bản dựng UI/UC10/Hỗ trợ và các chỉnh sửa tố cáo, ảnh chat, hồ sơ từ phiên trước. Không commit, push, deploy, sửa .env hoặc ghi DB vận hành.
- Kế hoạch duy nhất: mục **Kế hoạch UI/UX tổng hợp · 30/12/2026** trong [spec](../spec.md), gồm quy chuẩn, giảm chữ, header, menu, tìm gia sư, quyền xem công khai, bảng tin, chat/lớp, quản trị, hỗ trợ, chính sách và đánh giá/kháng nghị.

## Hiện trạng và kết quả

Source không có quyền để gia sư duyệt Rating của phụ huynh. Form có câu “qua kiểm duyệt” gây hiểu nhầm; backend phiếu cuối vẫn bắt nhập nhận xét dù đủ sao. Đã bỏ câu này và sửa cả frontend/backend để chấm ít nhất ba tiêu chí có sao được ghi nhận ngay, nhận xét tùy chọn. Dưới ngưỡng, phiếu cuối vẫn cần phản hồi/lý do. Giữ nguyên công thức, phiếu đại diện, ngưỡng và cờ Ranking worker.

Nhận xét hợp lệ tự công khai khi phụ huynh đồng ý, kể cả điểm thấp và lời chê. Liên hệ cần sửa; nhạy cảm, xúc phạm, spam và cáo buộc nghiêm trọng chờ Admin. Nhãn Cáo buộc cần xác minh không khẳng định đúng/sai. Các phiếu v2 pending chưa có dấu vết xử lý/báo cáo được phân loại khi đọc; không đụng quyết định thủ công hoặc hàng đã có cờ.

Gia sư có Đánh giá về tôi tại Lớp học và Hỗ trợ, xem nhận xét đã chia sẻ, gửi kháng nghị đúng đối tượng kèm lý do/tệp hoặc tham chiếu. Dùng lại upload và EvidenceViewer UC10; kiểm tra chủ/vai trò/tệp chưa gắn, không trả bằng chứng qua API công khai. Gia sư không có nút/API duyệt, sửa hay xóa đánh giá của phụ huynh.

Admin có danh sách gọn với bốn tab, nút Ẩn/Cho phép/Giữ nhận xét, menu thao tác ít dùng, drawer xem bằng chứng/snapshot/lịch sử. Không có Tạo vụ việc ở tab nhận xét. Quyết định cần lý do, kiểm tra phiên bản và lưu kết quả/audit/thông báo nguyên tử. Chỉ ẩn văn bản không thay điểm; vô hiệu hóa vẫn yêu cầu căn cứ fraud/wrong_subject/ineligible, khôi phục được ghi lịch sử.

Thông báo kết quả mở đúng lịch sử trong Hỗ trợ cho gia sư, Lớp học cho phụ huynh. Gia sư bị khóa vai trò vẫn có quyền kháng nghị chính chủ, không được mở chat/kết nối/Token/duyệt. Khóa toàn tài khoản vẫn chặn. Đã sửa cập nhật danh sách ngay sau gửi/sửa phiếu và selector CSS mặc định gây viền thừa ở các nút đã có kiểu; header Admin mobile một hàng 64px.

## File, hàm và hợp đồng thay đổi

- `server/src/services/teaching.js`: `finalResponse` cho phép phiếu đủ điểm không có nhận xét; ingestion và thống kê sao vẫn trong giao dịch hiện có.
- `server/src/services/commentModeration.js`: thêm dấu hiệu cáo buộc cần xác minh, không phân loại dựa trên số sao.
- `server/src/services/reviews.js`: phiên bản văn bản khi gửi định kỳ; `reconcileUnmoderatedComments`; mở rộng `reportPublicReview`, `listMyReviews`, `listAdminReviews`, `moderateAdminReview`; event sau commit trong gửi/sửa phiếu.
- `server/src/services/reports.js`: chặn dùng lại reportEvidence đã gắn reviewReportId trong vụ khác.
- `server/src/middleware/auth.js`: whitelist hẹp các thao tác kháng nghị/bằng chứng chính chủ khi khóa vai trò.
- `server/src/services/notifications.js`: lọc reviewReported theo quyền cases hiện tại.
- `client/src/components/CriteriaReviewForm.jsx`, `utils/teachingForm.js`: phiếu sao/nhận xét độc lập, nhãn rõ, không bắt nhận xét khi đủ điểm.
- Thêm `client/src/components/ReviewReportForm.jsx`, `features/TutorReviewAppeals.jsx`; sửa `MyReviewComments.jsx`, `TeachingPanel.jsx`, `TutorProfilePage.jsx`, `SupportPage.jsx` để dùng chung form/theo dõi.
- `client/src/pages/admin/AdminReviewModerationPanel.jsx`: danh sách/card, tab, tệp, snapshot, lịch sử, quyết định có lý do/version/căn cứ; không chỉnh sao thay phụ huynh.
- `client/src/features/auth/AuthContext.jsx`, `useResource.js`, `components/NotificationBell.jsx`: invalidation và điều hướng kết quả.
- `client/src/styles/workspace.css`, `styles/refinement.css`: giảm specificity nút mặc định, danh sách nhận xét, focus, mobile/header 64px, bỏ tệp trùng tên trong form.
- Test: `server/test/commentModeration.test.js`, `uiRefinement.test.js`, `tutors.test.js`, `workflow.test.js`, `client/src/utils/uc10.test.js`; mở rộng `server/scripts/refinement-ui.mjs`.

API giữ route hiện có. POST `/api/reviews/tutor/:tutorId/comments/:publicId/report` thêm kind=appeal, evidenceIds/evidenceRef, commentVersion. Kháng nghị cần gia sư chủ hồ sơ và bằng chứng; report thông thường vẫn tương thích. Mã publicId không lộ ID review gốc. GET mine/Admin bổ sung dữ liệu được phân quyền; GET công khai thêm commentVersion, không trả báo cáo/tệp. POST moderate luôn cần reason, nhận ba version từ UI; client cũ chưa gửi version vẫn tương thích. Vô hiệu hóa không được bỏ căn cứ bắt buộc.

reviewReports thêm kind/status/snapshot/commentVersion/evidenceIds/evidenceRef/resolution; biên nhận cố định theo người/nhận xét/phiên bản. reportEvidence thêm reviewReportId để ngăn gắn trùng. reviews thêm reportRevision/moderationVersion/moderationHistory và commentVersion (mặc định 0/[] cho bản ghi cũ). Không tạo moderationCases hoặc phạt tài khoản từ một lần báo cáo nhận xét. Không thêm thư viện runtime.

## Kiểm chứng thực tế

- `npm run lint`: qua. Log `uploads/.test-tmp/reviews-lint.log`.
- `node --test server/test/commentModeration.test.js`: **3/3**; đối chiếu cả ví dụ cáo buộc lừa đảo/xúc phạm học sinh trong ảnh, giữ lời chê thông thường ở approved. Log `uploads/.test-tmp/reviews-classifier.log`.
- `npm run build`: qua, frontend 144 modules. Log `uploads/.test-tmp/reviews-build.log`.
- `npm test`: frontend **20/20**, backend **141/141**, không skip/fail. Log `uploads/.test-tmp/reviews-full-tests.log`.
- `node --test --test-concurrency=1 server/test/uiRefinement.test.js`: **11/11** sau bổ sung; bao gồm chống gửi trùng đồng thời, quyền tệp, hậu kiểm không đổi điểm, snapshot/audit và chặn quyết định cũ. Log `uploads/.test-tmp/reviews-new-tests.log`.
- `node --test --test-name-pattern 'UC8/10: tutor role lock' server/test/workflow.test.js`: **1/1**, xác nhận phạm vi kháng nghị khi khóa, cấm tệp người khác/generic report/duyệt và giữ cấm chat/Token. Log `uploads/.test-tmp/reviews-lock-test.log`.
- `node server/scripts/refinement-ui.mjs`: **75 kiểm tra**, không pageerror; Chrome headless, API/Socket.IO thật, MongoMemoryReplSet riêng. 375/768/1366/1920px, không tràn ngang trang. Kịch bản UI phụ huynh chỉ chấm 1 sao → thêm nhận xét tiêu cực tự công khai → gia sư gửi ảnh/tham chiếu kháng nghị → Admin xem ảnh và giữ nhận xét → điểm vẫn 1 → thông báo mở lịch sử trong Hỗ trợ → phiếu cuối chỉ chấm sao cập nhật phiếu đại diện; Token dùng vẫn đúng 1. Giữ các kiểm chứng tìm gia sư, bảng tin, chat, chính sách và quyền từ bản dựng trước.
- Kết quả/ảnh bản cuối: `uploads/.test-tmp/refinement-ui-O2XjaL/results.json`; các ảnh `admin-reported-comments-375.png`, `admin-review-evidence-1366.png`, `tutor-review-appeal-375.png`, `tutor-support-reviews-375.png`, `parent-rating-without-comment-1366.png`. Tên, số liệu và nội dung trong ảnh chỉ là fixture DB test, không dữ liệu/đánh giá sản phẩm giả.
- `git diff --check`: qua; cảnh báo chuẩn hóa LF/CRLF của Git được ghi riêng, không có lỗi whitespace.

E2E ban đầu phát hiện danh sách nhận xét chưa được làm mới sau gửi phiếu và form mới hiểu nhầm upload trả object thay vì ID; đã sửa và chạy lại luồng thật. Một assertion test kiểm chuỗi lỗi quá cụ thể được đổi sang kiểm lỗi trường reason. Kiểm tra điều hướng thông báo được thêm waitForURL để đợi phản hồi đánh dấu đã đọc trước khi đối chiếu URL.

## Tài liệu, giới hạn và bàn giao

Đã đồng bộ spec, architecture, symbol-index, modules reviews/admin/support. Kế hoạch ban đầu được giữ một bản tổng hợp trong spec; biên bản [UI/UC10/Hỗ trợ trước đó](2026-12-30-ui-uc10-support.md) lưu phần quy chuẩn, header, tìm gia sư, bảng tin, chat và quản trị đã triển khai.

Chưa triển khai hosting hoặc áp dụng dữ liệu/chính sách trên production. Chưa kiểm tra Safari/iOS/thiết bị vật lý hoặc đo tải lớn. Phân loại từ khóa là sàng lọc; việc xác minh cáo buộc vẫn do người xử lý. Danh sách chính chủ tối đa 50, Admin và phân loại hàng cũ cần đo tải nếu dữ liệu tăng nhiều. Client tích hợp cũ nên gửi ba version khi quyết định như UI hiện hành để nhận bảo vệ chống ghi đè đầy đủ.

Trạng thái: hoàn thành bản dựng local và kiểm chứng trong phạm vi được yêu cầu; bàn giao source, kế hoạch và ảnh. Không cần chờ ACCEPT để hoàn tất phần đã được cho triển khai; commit/deploy là việc riêng chưa được yêu cầu.
