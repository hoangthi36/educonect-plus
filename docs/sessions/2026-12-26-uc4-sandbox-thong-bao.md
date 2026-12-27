# 2026-12-26 · UC4 + UC5 + UC2 · VietQR sandbox và chuông thông báo

- Codex · LIÊN TỤC theo phạm vi người dùng giao. Đọc agent/spec/architecture, các module và session UC4/5/2 + tích hợp; chỉ kiểm tra mã thanh toán, Token, kết nối, notification, header và fixture liên quan. Giữ các thay đổi staged/local của phiên hợp nhất, không commit/push/deploy.
- Kết quả: gia sư hợp lệ tạo VietQR mẫu, bấm **Đã thanh toán**, đơn chuyển paid và cộng 2 Token qua postTokens. Thông báo tới gia sư và Admin active có quyền tokens; ghi audit người thao tác thật, phát realtime sau commit. Khi người nhận đồng ý trao đổi, UC2 giữ 1 Token rồi mở chat theo logic cũ.

## File và hàm

- `server/src/config/env.js`, `.env.example`, `app.js`: readConfig thêm cờ PAYMENT_SANDBOX, production từ chối bật. createApp kiểm tra lần nữa, chọn người nhận mẫu và gắn notificationsRouter. Bật riêng PAYMENT_SANDBOX=true trong `.env` local, không xuất hoặc đổi các cấu hình bí mật khác.
- `services/payments.js`, `routes/tokens.js`: thêm sandboxReceiver, confirmSandboxPayment, lõi reconcileInSession; mở rộng createOrder/tutorOrder/tokenRouter. POST `/api/tokens/orders/:code/sandbox-confirm` chỉ có trong sandbox. Giữ reportTransfer, confirmManualPayment, reconcileTransfer cho đơn thật. Không thay postTokens hoặc transition UC2. Không xóa hàm hay endpoint.
- `services/notifications.js`, `routes/notifications.js` mới: notificationScope, listNotifications, markNotificationsRead; GET `/api/notifications`, POST `/api/notifications/read`. Chỉ đúng chủ + vai trò, giới hạn và cursor, unreadCount, readAt và invalidation sau commit. middleware/auth cho gia sư khóa vai trò đọc/đánh dấu lịch sử riêng; tài khoản disabled tiếp tục bị chặn.
- `realtime.js`, `features/auth/AuthContext.jsx`, `useResource.js`: phiên Admin nhận sự kiện ở phòng riêng, vẫn bị chặn join chat. Thêm index notification, listeners và sự kiện nội bộ làm mới ví khi thiếu socket.
- `components/NotificationBell.jsx`, `styles/notifications.css` mới; SiteHeader/AdminLayout/ConsoleLayout gắn chuông. Tách state theo tài khoản/vai trò, danh sách mới nhất trước, phân trang, badge chưa đọc, đánh dấu, mở màn hình liên quan, Escape/click ngoài, trạng thái trống/lỗi/thử lại, mobile và desktop.
- `TutorCreditsPage.jsx`: hiện chế độ sandbox, QR và nút **Đã thanh toán**, trạng thái kết quả và hướng dẫn quay lại UC2. `services/adminTokens.js` + `pages/admin/AdminTokensPage.jsx` + AdminLayout đánh dấu rõ đơn thử; đơn thử không có nút đối soát ngân hàng.
- `server/test/paymentSandbox.test.js` mới: cấu hình, QR payload, không cộng khi tạo QR, bấm lặp/đồng thời, rollback, quyền sở hữu/CSRF/giá server/khóa vai trò/thu hồi quyền Admin, nhánh thủ công, chat sau mua và cursor/readAt. `server/scripts/ui.mjs` thay fixture nạp trực tiếp bằng UI sandbox, thêm chuông hai Admin header, đọc bền qua reload, lấy bù định kỳ không có push, lỗi mạng, từ chối Admin join chat và ảnh chụp trong thư mục tạm.

## Dữ liệu và bất biến

- `payments.sandbox`: boolean thêm, bản ghi cũ không có được coi là đơn thường. QR sandbox dùng tài khoản mẫu. Không gọi PayOS hoặc ngân hàng.
- `paymentTransfers._id = SANDBOX/<code>`; `tokenLedger._id = purchase:<code>`, cùng transaction với ví, đơn, notification và audit. Gửi lại không ghi thêm; lỗi rollback không phát sự kiện.
- `notifications.readAt`: thêm khi người dùng đọc; thiếu/null là chưa đọc. ID thông báo mua theo đơn + người nhận, type paymentPaid/sandboxPaymentPaid. Admin mất quyền tokens bị lọc cả bản ghi cũ.
- Danh sách chuông sort `(createdAt DESC,_id DESC)`, cursor giữ thứ tự khi trùng thời gian; không gửi toàn bộ danh sách. Chỉ mục theo recipientId/recipientRole/createdAt/_id tạo khi attachRealtime trên Node.
- Không cài cron hệ điều hành: nhu cầu gom thông báo được đáp ứng bằng truy vấn DB phân trang, realtime và lịch đồng bộ **trình duyệt mỗi 30 giây khi trang đang hiển thị**, cộng lấy bù khi quay lại trang/reconnect. Đóng trang dừng timer, thông báo vẫn bền trong DB. Không polling chat, không thêm collection digest hoặc worker mới.
- Sandbox dùng cùng sổ và thống kê của môi trường phát triển để kiểm thử hành vi thông thường; môi trường này có thể có doanh thu mô phỏng. Không tự chuyển trạng thái kết nối đang chờ khi nạp Token, không bỏ điều kiện xác minh hoặc người nhận đồng ý.

## Kiểm thử

- `node --test --test-concurrency=1 server/test/paymentSandbox.test.js server/test/env.test.js`: 8/8 đạt ở lượt đầu.
- `npm test`: 13/13 Client + 68/68 Server đạt, không bỏ qua ca. DB MongoMemoryReplSet tạm, không dùng MongoDB local/Atlas đang cấu hình.
- `npm run lint`, `npm run build`: đạt, 125 modules ở build mới nhất.
- `npm run test:ui -- --vite`: đạt Chrome 390/1440, Vite proxy và API thật trên replica set cô lập. QR tạo chưa cộng Token; bấm thanh toán nhận 2 Token, Admin nhận ngay, trạng thái đọc qua reload và console; tiếp tục chat hai chiều/mất ACK/giữ-dùng-trả/bồi hoàn. Không GET tin chat khi rảnh 30 giây, không transport polling.
- `npm run test:production`: đạt same-origin static/API, deep links, bảo vệ đường dẫn và Secure cookie trên môi trường tạm.
- `node --test --test-concurrency=1 server/test/paymentSandbox.test.js server/test/adminDashboard.test.js`: 9/9 đạt sau bổ sung kiểm tra cờ sandbox ở danh sách Admin, khóa vai trò và thu hồi quyền tokens.
- `npm run test:ui`: lượt cuối đạt trên bản build với Chrome 390/1440, gồm đồng bộ định kỳ lấy bản ghi không có push, mới nhất nằm đầu, Admin có socket nhưng bị từ chối join chat, lỗi mạng chuông → Thử lại → danh sách khôi phục, các ca UC2/5 và phân quyền còn lại. Lượt trước timeout do selector getByText exact trên dòng lỗi chứa cả nút Thử lại; sửa test dùng role alert, không bỏ ca hoặc đổi thông báo sản phẩm.
- Đã xem ảnh `vietqr-390.png`, `vietqr-1440.png`, `admin-bell-390.png` của lượt kiểm thử trong thư mục tạm; QR/nút/chuông đọc được, không tràn ngang. Lượt cuối lưu ảnh tại `C:/Users/admin/AppData/Local/Temp/educonect-sandbox-ui-c6jZUI/`.
- `git diff --check`, `git ls-files -u` và node --check các file mới/script: đạt; không có xung đột chưa giải quyết. Giữ Git index và thay đổi staged ban đầu.

## Cách kiểm thử bằng tài khoản dự án

1. Khởi động lại API bằng `npm run dev` để nạp `PAYMENT_SANDBOX=true` đã đặt trong `.env` local.
2. Gia sư được Admin duyệt, có khu vực/bảng phí → **Token của tôi** → **Tạo đơn mua Token**. QR và mã hiện ra, số dư chưa đổi. Không chuyển tiền thật.
3. Bấm **Đã thanh toán** → **Đã ghi có**, ví cộng 2 Token; tải lại/tra mã vẫn paid. Admin có quyền tokens mở chuông thấy **Thanh toán sandbox thành công**, đánh dấu đã đọc và kiểm tra nhật ký/đơn.
4. Quay lại **Tin nhắn**; người nhận yêu cầu bấm **Đồng ý trao đổi**. Ví giữ 1 Token, chat mở. Xác nhận học dùng khoản giữ theo UC2; đóng trước xác nhận trả khoản giữ.
5. Chuông nhận mới qua realtime, bản ghi mới nhất nằm đầu. Khi mất push, lịch 30 giây lúc trang hiển thị hoặc quay lại trang lấy bù. Mỗi vai trò có danh sách và trạng thái đọc riêng.

Đã đồng bộ spec, architecture, modules/payments/tokens/connections/admin và symbol-index. Hoàn tất phạm vi được giao; bàn giao để người dùng khởi động lại API và test bằng tài khoản dự án. Không thử tiền thật, PayOS, production công khai hoặc nhiều instance. Không commit/push/deploy, không có bước triển khai bị chặn.
