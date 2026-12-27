# 2026-12-27 · UC7 · Thống nhất Bảng tin

- Phụ trách: Codex, chế độ TUẦN TỰ, một tác vụ theo yêu cầu người dùng: bỏ nhánh bài đăng nhanh trên UI và xử lý, giữ Bảng tin đầy đủ. Không xóa nhánh Git hoặc dữ liệu bài đăng.
- Hiện trạng: sau tích hợp 20/12 có hai màn hình, hai định dạng và hai bộ CRUD. Thay đổi này chỉ thống nhất Post; giữ các chỉnh sửa local đã có về thanh toán sandbox, thông báo và log.

## Mã nguồn và hợp đồng

- Xóa `client/src/pages/PostsPage.jsx` cùng `PostForm`/`Connect` của bài nhanh. `App.jsx` mở `PostFeedPage` ở `/posts`, `PostFeedRedirect` giữ query/hash khi chuyển từ `/posts/feed`. `ClientLayout` dùng `?tab=mine`; `PostFeedPage` vẫn đọc link `?mine=1`, xóa tham số cũ khi đổi tab/bộ lọc. Bỏ liên kết sang bài nhanh.
- `PostFeedPage` tiếp tục hỗ trợ văn bản, ảnh tùy chọn, OCR, lưu nháp, xem trước, tìm/lọc, sửa, đóng, phản ánh và kết nối. Sửa bước nhập học phí từ 1000 sang 1: với min=1, step=1000, trình duyệt coi 200000 là sai bước và chặn submit. API vẫn kiểm tra số nguyên dương.
- `RealDashboardPage` dùng `/api/posts/mine?status=published` và total, không đếm trang đầu của bài quick/open.
- `AdminLayout` dùng cùng `AdminPostsPage` như console. Bỏ form, bộ lọc và CRUD bài nhanh qua `/api/admin/posts/:id/manage`. `operations.js` bỏ xử lý bài riêng, hàng chờ/badge đọc bài pending và ảnh chờ OCR trong nguồn chung; danh sách gia sư dùng `verifiedTutor` thay helper ở router bài.
- `routes/posts.js` bỏ `fields`, `postFields`, `authorOf`, `createPost`, `listPosts`, `createTextPost`, `updateTextPost` và nhánh theo view=text/area/budget/action. Chỉ gọi các hàm `services/posts.js`; input content/location/fee, response `{post,...}`, đóng POST `/:id/close`, kết nối POST `/:id/connect`, cùng API ảnh/OCR.
- `connections.sendRequest` chỉ kiểm tra bài authorId/authorRole/published/deletedAt/version trong transaction; ghi sourcePostId. Input postId/postVersion và receipt postId cũ được đọc tương thích, không còn query schema quick/open. `connectFromPost` dùng version được gửi, hoặc bản vừa đọc nếu client cũ thiếu version. Giữ chống gửi lặp, kiểm tra tác giả và không phát sinh hold khi gửi yêu cầu.
- `adminConnections.js` chiếu mã bài nguồn từ sourcePostId hoặc postId cũ. `moderation.context` đọc schema chung và xét quyền qua `assertAuthorEligible`.

## Chuyển dữ liệu và tương thích

- Thêm `server/src/services/postMigration.js`: `migrateLegacyPosts(db)`, gọi từ `connectDatabase` sau mongoose.connect và trước khi phục vụ HTTP, áp dụng cho cả Node và Vercel thật dùng connector này.
- Chuyển tại chỗ bài chưa có authorId: owner/role → authorId/authorRole/kind; description/area/budget → content/location/fee; open → published. Bài pending/hidden/closed không tự công khai. Bài deleted có deletedAt/statusBeforeDelete giữ trạng thái trước xóa.
- Không đổi `_id`, version, createdAt, updatedAt, firstPublishedAt; giữ trường gốc và snapshot lifecycle ở legacyTextPost. Không xóa bài hoặc sửa connections, receipts, audit, sổ Token. Cập nhật từng document nguyên tử theo _id/version/authorId chưa tồn tại; chạy lại bỏ qua bài đã chuyển.
- Phiên chỉ chạy DB kiểm thử cô lập. Chưa kết nối hoặc chủ động chuyển DB thật. Khi khởi động lại backend với mã mới, các bài cũ trong DB cấu hình sẽ tự được chuyển trước khi nhận request.

## Kiểm thử

- `npm test`: đạt 13/13 client và 75/75 server; không bỏ qua test. Cập nhật các test CRUD/quyền/kết nối/admin lifecycle sang API thống nhất, giữ kiểm thử FAQ và cấu hình phản ánh.
- Thêm test tích hợp trong `server/test/workflow.test.js`: chuyển open/pending/hidden/closed/deleted, chạy lại không trùng, giữ nội dung/phiên bản/mốc đăng, lọc công khai và Bài của tôi, Admin thấy bài xóa mềm, không sửa chéo chủ, kiểm tra version, gửi cùng yêu cầu qua API cũ/mới chỉ có một kết nối, receipt cũ vẫn dùng được sau đóng bài, không phát sinh hold, không còn tạo quick post qua API cũ.
- Sau bổ sung kiểm tra Admin đọc mã bài của kết nối cũ: `node --test --test-name-pattern='migrate quick posts' server/test/workflow.test.js` đạt 1/1.
- `npm run lint`, `npm run build`, `npm run test:production`: đạt. Build được chạy lại sau sửa bước nhập học phí. `git diff --check`: đạt.
- `npm run test:ui`: đạt toàn bộ, exit 0. `server/scripts/ui.mjs` dùng Chrome headless, MongoDB replica set cô lập và API thật: trạng thái trống, lỗi mạng/thử lại tại 390/1440px; redirect URL cũ; lưu nháp có ảnh, đăng từ nháp với học phí 200000, dashboard, gửi kết nối, ảnh chưa OCR không xuất hiện công khai; Admin duyệt ảnh, ẩn/công khai và tạo bài theo chủ bằng form đầy đủ. Kiểm tra ảnh chụp ở 390px và 1440px; không tràn ngang. Các luồng chat, mất ACK/gửi lại, Token, lớp học, bồi hoàn, khóa vai trò, hỗ trợ và cấu hình nháp trong cùng kịch bản cũng đạt. Bộ đếm biên nhận operations còn hai mục FAQ/chính sách; bài Admin ghi audit theo targetType=post của bộ xử lý đầy đủ.
- Các lượt đầu phát hiện selector/form của màn quick đã bỏ, thông báo lưu khác nhau, nhãn select chứa nội dung option và lỗi step học phí; đã sửa selector theo UI mới và sửa step trong sản phẩm. Test không intercept API để báo thành công.

## Tài liệu và bàn giao

- Đồng bộ `docs/spec.md`, `docs/architecture.md`, `docs/modules/posts.md`, `docs/modules/admin.md`, `docs/modules/connections.md`, `docs/symbol-index.md`. Các phiên ngày cũ giữ lịch sử, hợp đồng hiện hành nằm ở mục 27/12.
- Không commit, push, deploy, đổi .env hoặc reset công việc local. Không thay chính sách xếp hạng, OCR hay Token. Chưa kiểm chuyển dữ liệu trên DB thật hoặc nhiều instance; các hạn chế OCR vốn có vẫn giữ nguyên.
- Hoàn tất phạm vi, lượt UI cuối đạt và đã rà diff. Không có vướng mắc còn chặn; dừng sau tác vụ được giao, không tự khởi chạy thay đổi ngoài phạm vi.
