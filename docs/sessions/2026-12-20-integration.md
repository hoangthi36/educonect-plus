# 2026-12-20 · Tích hợp UC1–UC10

- Thi và Duy Anh, hợp nhất trên integration từ b346182 và fdef7c8, gốc 7663b5e.
- 31 tệp xung đột. Giữ giao dịch, khóa chống gửi lặp, kiểm soát phiên và vai trò. Dùng chung bộ xét duyệt hồ sơ, tách danh sách theo trang và theo cursor. Chi tiết hàm và đường dẫn trong [symbol-index](../symbol-index.md).
- Đã bỏ đăng ký proxy trùng, khai báo deletedRoles trùng và các lệnh realtime.change/message từ HTTP. Phát dữ liệu phòng sau commit. Tách CSS operations-shell và admin-shell.
- Không ghi vào Atlas, không thay .env, không tự commit, push hoặc deploy. Kiểm thử bằng database cô lập.

## Bàn giao ngày 21/12/2026

Chế độ liên tục. Đã so sánh các phiên bản Git của 27 tệp cùng sửa và 4 tệp cùng thêm ¹. Cột tệp rút gọn tiền tố client/src hoặc server/src.

| Nhóm | Tệp xung đột | Quyết định |
|---|---|---|
| Phụ thuộc (2) | `package-lock.json`, `server/package.json` | Kết hợp Socket.IO, sharp, pdf-lib, VietQR và OCR trong lockfile chung. Không nâng cấp toàn bộ. |
| Khởi động và phiên (4) | `app.js`, `middleware/auth.js`, `realtime.js` ¹, `server.js` | Một máy chủ HTTP, một Socket.IO, phiên MongoDB chung, kiểm soát Origin, quyền và việc thu hồi phiên. |
| Nghiệp vụ máy chủ (7) | `routes/adminRoutes.js`, `routes/authRoutes.js`, `routes/posts.js` ¹, `routes/profileRoutes.js`, `routes/tokens.js`, `routes/verification.js`, `services/connections.js` | Dùng chung sendRequest, sổ Token, xét duyệt tài liệu và quản trị. Kiểm tra phiên bản bài nguồn và biên nhận ngay trong giao dịch. |
| Điều hướng (5) | `App.jsx`, `components/SiteHeader.jsx`, `features/auth/RequireAuth.jsx`, `features/auth/useResource.js`, `layouts/AdminLayout.jsx` ¹ | Tách điều hướng theo quyền. AdminLayout ở /admin và ConsoleLayout ở /admin/console có liên kết qua lại. |
| Màn hình (9) | `features/Verification.jsx`, `pages/AccountProfilePage.jsx`, `pages/ConnectionsPage.jsx`, `pages/PostsPage.jsx`, `pages/RealDashboardPage.jsx`, `pages/SupportPage.jsx` ¹, `pages/TutorCreditsPage.jsx`, `pages/TutorProfilePage.jsx`, `pages/TutorsPage.jsx` | Kết hợp bảng phí, tìm kiếm khoảng cách, bài nhanh và bài có ảnh, chat, lớp học, đánh giá, bằng chứng, sổ giao dịch và hai luồng hỗ trợ. |
| Tài liệu (4) | `docs/modules/admin.md`, `docs/modules/posts.md`, `docs/modules/search.md`, `docs/symbol-index.md` | Giữ lịch sử của cả hai nhánh, bổ sung API sau tích hợp, điều kiện và kiểm thử. |

## Các chỗ Git tự gộp cần sửa thêm

- User, safeUser, adminAccounts và operations phân biệt vai trò được gán, bị xóa mềm và bị khóa. Chặn xóa khi còn nghĩa vụ. Tài khoản đủ quyền khôi phục được vai trò.
- verificationReview dùng chung cho cả hai đường xét duyệt. Kiểm tra bốn tài liệu, ảnh đã đối chiếu, quyền người xử lý và version. Tìm kiếm lấy học phí hiện hành cùng tọa độ discovery, không trả giấy tờ hay liên hệ.
- Giữ hai định dạng bài đăng, vụ việc, chính sách và phiếu hỗ trợ. /posts và /posts/feed dùng chung kiểm tra người gửi. Danh sách quản trị chọn đúng hợp đồng phân trang. Một đường nhận chứng cứ sau xác thực. Không di chuyển dữ liệu cũ.
- Bồi hoàn cần người tham gia xác nhận riêng trước khi Admin quyết định và thực thi. Sửa bài kiểm thử cũ từng truyền cờ xác nhận từ Admin. Thêm ca từ chối giả xác nhận, thiếu chứng cứ và lặp thao tác. Mỗi kết nối có tối đa một bút toán hoàn.
- Sửa lỗi gửi yêu cầu thành công nhưng HTTP trả 500 do gọi hàm realtime cũ. Chỉ phát sự kiện sau giao dịch. ChatMessages giữ UUID khi mất xác nhận, đồng bộ theo sequence và vẫn chọn được chứng cứ.
- Chrome trước đó ghi ECONNABORTED khi đăng nhập. Kiểm tra riêng bước bắt tay cho thấy socket đầu tiên bị đóng trước khi nhận xác nhận trên cả hai bản. AuthContext nay dùng cùng đối tượng BroadcastChannel để gửi và nhận, tránh tab đăng nhập tự hủy socket. Bổ sung kiểm tra một socket đã xác thực khi đăng nhập và một socket mới sau tải lại.
- Giữ dịch vụ đánh giá, kết quả đã lưu và luồng tính lại do Admin đủ quyền yêu cầu. Để ENABLE_REVIEW_WORKER=false theo mục 4 của spec cho đến khi duyệt chính sách. Tách tính điểm tự động khỏi lưu phiếu và hàng chờ.
- Sửa đường dẫn chứa dấu hai chấm trong vercelHandler, đồng bộ proxy Vite, tách tải các trang lớn. Cập nhật 11 tài liệu module và symbol-index.

## Kiểm thử

- Node 22.20.0 và npm 10.9.3. Đồng bộ lockfile bằng npm install --package-lock-only --ignore-scripts --offline --no-audit --no-fund. Cài bằng npm install --ignore-scripts --no-audit --no-fund --prefer-offline. npm ls --depth=0 chạy thành công.
- node --check trên 77 tệp JavaScript, npm run lint, npm run build và npm run test:production đạt. Smoke kiểm tra tệp tĩnh, API cùng origin, tải lại trang, đường dẫn bảo vệ và cookie Secure.
- npm test đạt 13/13 client và 63/63 server, không bỏ qua ca nào. Bổ sung kiểm thử khôi phục vai trò có khoản hoàn, bài cũ và gửi trùng, xử lý hai kiểu vi phạm, phiếu đánh giá theo kỳ và điều kiện tính lại điểm. Kiểm tra riêng Tesseract cục bộ đọc được năm trên ảnh chữ do kiểm thử tạo.
- npm run test:ui và npm run test:ui -- --vite đều đạt sau sửa lỗi đăng nhập. Chrome ở chiều rộng 390 và 1440 px với các phiên phụ huynh, gia sư và Admin trên MongoDB replica set cô lập. Kiểm tra điều hướng, sai quyền, duyệt hồ sơ, học phí, bài đăng, kết nối, chứng cứ, bồi hoàn, đánh giá cuối, khóa vai trò, hỗ trợ, FAQ và các tab khác.
- WebSocket qua Vite và bản build nhận xác nhận khi đăng nhập và sau tải lại. Cả hai thử lại sau khi chủ động ngắt trước ACK, chỉ lưu một tin và một biên nhận. Không có polling hay GET tin nhắn trong 30 giây chờ. Kiểm tra từ chối phiên thiếu, sai Origin và người ngoài cặp. Cả hai log cuối đều không còn ECONNABORTED.

## Trạng thái và giới hạn

- Đã stage theo nhóm. git ls-files -u và git diff --name-only --diff-filter=U rỗng. git diff --cached --check đạt. Giữ MERGE_HEAD để người dùng xem và quyết định commit merge.
- NOT RUN với Atlas thật, thanh toán ngân hàng, giấy tờ cá nhân, WSS công khai, nhiều tiến trình, kiểm thử tải và triển khai. Socket.IO và worker cần tiến trình Node thường trực. Bản kiểm thử Vercel chỉ bao phủ cấu hình và HTTP.
- Cần nhóm chốt chính sách xếp hạng và đối soát trước khi bật thực tế. Nếu muốn gom các định dạng cũ thành một danh sách, cần chốt ánh xạ và kế hoạch chuyển dữ liệu riêng. Không tự chạy chuyển đổi hoặc thay đổi chính sách.
