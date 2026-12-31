# 30/12/2026 · Sửa tương phản khối Phụ huynh trên trang chủ

- Phụ trách: Codex. Sửa trực tiếp lỗi hiển thị người dùng chỉ ra, giữ toàn bộ thay đổi local trước đó.
- Nguyên nhân: `.audience-card--parent` đã có nền sáng nhưng vẫn giữ chữ trắng; mô tả còn opacity 0.78 nên mờ thêm.
- Sửa duy nhất `client/src/styles.css`: khối Phụ huynh dùng `var(--text)`, tiêu đề hai thẻ dùng `var(--primary)`, mô tả dùng `var(--text)` và opacity 1. Không đổi nội dung, cỡ chữ, bố cục, nút, route, API hoặc dữ liệu.
- Build qua: `npm run build`, log `uploads/.test-tmp/home-contrast-build.log`.
- Kiểm tra Chrome thật/DB tạm cô lập ở 375/768/1366/1920px: màu tính toán của nhãn, tiêu đề, mô tả và nút cả hai thẻ đạt tương phản >=4.5:1, opacity 1; không tràn ngang hoặc pageerror. Menu mobile vẫn mở dưới slogan. Script tạm `uploads/.test-tmp/home-contrast-ui.mjs`, log `uploads/.test-tmp/home-contrast-final.log`.
- Ảnh và results.json: `uploads/.test-tmp/brand-ui-E7fH9w/`, ví dụ `guest-cards-1366.png` và `guest-cards-375.png`. Đã xem trực tiếp ảnh desktop. Trang chủ công khai dành cho khách; tài khoản đã đăng nhập được chuyển đến dashboard, vì vậy phép đo cuối kiểm tra phiên khách đúng màn trong ảnh người dùng.
- `git diff --check`: qua. Không thêm test thường trực hoặc chạy lại toàn bộ nghiệp vụ cho thay đổi CSS có thể hoàn tác này.
- Đồng bộ module search và symbol-index; không thay kiến trúc hay đặc tả nghiệp vụ.
- Hoàn thành local, không commit/push/deploy và không ghi DB vận hành.
