# 30/12/2026 · Khôi phục slogan và sửa tên thương hiệu

- Phụ trách: Codex. Thực hiện trực tiếp phần chỉnh giao diện được yêu cầu, giữ tất cả thay đổi local từ phiên trước.
- Yêu cầu mới thay quy tắc chỉ giữ khẩu hiệu ở trang chủ: hiển thị lại đủ “Kết nối đúng người – Trao gửi niềm tin – Đồng hành cùng tri thức” dưới tên trong cụm logo; đổi cách viết hiển thị thành Educonnect+.

## Thay đổi

- `client/src/components/Brand.jsx`: thêm brand__tagline, cập nhật tên và aria-label. Header/footer cùng dùng component; không ẩn slogan trên mobile.
- `client/src/styles/refinement.css`: font slogan 13px/400, màu phụ, xuống dòng; desktop khoảng 64px, mobile 96px để đọc đủ câu. Menu mobile mở bên dưới header. Footer giới hạn chiều rộng slogan, tránh tràn màn hình.
- `client/src/pages/HomePage.jsx`: bỏ slogan trùng trong hero, cập nhật tên ở nội dung.
- `client/index.html`, `components/SiteFooter.jsx`, `layouts/ConsoleLayout.jsx`, các trang `LoginPage`, `RegisterPage`, `NotFoundPage`, `admin/AdminLoginPage`: tên Educonnect+ ở title/description, footer, sidebar và nhãn trang. Sidebar giữ dòng Quản trị nội bộ.
- `server/src/services/gmail.js`: đổi tên người gửi/tiêu đề/nội dung mẫu thư, không đổi SMTP hoặc cách gửi. `server/test/gmail.test.js` đổi nhãn kỳ vọng tương ứng.
- `server/src/scripts/seedAdmin.js`, `server/src/server.js`: đổi tên Admin mặc định cho lần tạo mới và nhãn log. Không sửa tên tài khoản hiện có trong DB.
- Đồng bộ `docs/spec.md`, `docs/symbol-index.md`, `docs/modules/accounts.md`, `docs/modules/admin.md`. Không đổi API, route, package, file logo, domain, cookie, Token hoặc dữ liệu sản phẩm.

## Kiểm chứng

- `npm run build`: qua (`uploads/.test-tmp/brand-build.log`).
- `npm run lint`: qua (`uploads/.test-tmp/brand-lint.log`).
- `node --test server/test/gmail.test.js`: 2/2, dùng transport giả lập sẵn có, không gửi thư thật (`uploads/.test-tmp/brand-mail-tests.log`).
- Script kiểm tra tạm `uploads/.test-tmp/brand-ui.mjs`: 12 kiểm tra Chrome, API thật/DB MongoMemoryReplSet riêng, phiên khách/phụ huynh ở 375/768/1024/1366/1920px. Tên/title và đủ slogan đúng; slogan nằm trong header, trang không tràn ngang; menu mobile không che slogan; không có pageerror.
- Ảnh và results.json tại `uploads/.test-tmp/brand-ui-8eeVOt/`. Đã xem trực tiếp ảnh parent-1024.png và parent-375.png để đối chiếu bố cục.
- `git diff --check`: qua. Không chạy lại toàn bộ nghiệp vụ vì thay đổi chỉ có nhãn và bố cục thương hiệu; không ghi DB vận hành hoặc gửi thư thật.

Trạng thái: hoàn thành local. Không commit/push/deploy; không cần hỏi duyệt lại sửa đổi người dùng đã yêu cầu.
