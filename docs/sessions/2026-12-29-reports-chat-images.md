# 29/12/2026 · Tố cáo và ảnh tin nhắn

- Yêu cầu: kiểm tra lỗi không gửi được tố cáo ở các vị trí và ảnh chat chỉ hiện nút tải.
- Ảnh chat: `ChatMessages.jsx` tải ảnh có xác thực vai trò, hiển thị JPG/PNG trong hội thoại, mở ảnh lớn và giữ nút tải. Hủy fetch và thu hồi blob URL khi đổi hội thoại/unmount; có thông báo lỗi và thử lại. API trả ảnh `inline`, PDF `attachment`; giữ điều kiện truy cập kết nối đã xác nhận và kiểm tra người tham gia.
- Tố cáo: tái hiện lỗi danh mục lý do lấy chính sách hiện tại nhưng submit dùng chính sách tại ngày sự việc. `GET /api/reports/policy` nhận `occurredAt` và dùng cùng cách chọn chính sách với submit. Form tải lại danh mục theo ngày nhập, giữ nội dung, bỏ mã lý do không còn hợp lệ và chặn chuyển bước khi đang tải.
- Chưa tái hiện tình trạng mọi tố cáo đều thất bại. Trong database cấu hình local, kiểm tra chỉ đọc cho thấy hai chính sách nháp, chưa có collection vụ việc; vì vậy chưa xác nhận lỗi lệch phiên bản là nguyên nhân lỗi thực tế trên hosting. Đã hỏi người dùng bước bị chặn và nguyên văn lỗi để chẩn đoán tiếp. Không ghi thông tin cá nhân hoặc bí mật vào log/tài liệu.

## Kiểm chứng

- `server/test/reportsAndChat.test.js`: gửi được tố cáo với chứng cứ từ hồ sơ gia sư, bài đăng, kết nối và lớp học cho hai vai trò; chưa có chính sách công bố vẫn nhận đơn; replay không tạo trùng; gắn đúng chứng cứ và thông báo. Kiểm ảnh inline/PDF download, byte ảnh, hai người tham gia và từ chối người ngoài. Ca chính sách lịch sử thất bại trước sửa và qua sau sửa.
- `node --test --test-concurrency=1 server/test/reportsAndChat.test.js server/test/uc10.test.js`: 10/10.
- `node --test client/src/utils/uc10.test.js client/src/features/auth/api.test.js`: 4/4.
- `npm run build`, ESLint các file thay đổi, `git diff --check`: qua.
- `node server/scripts/uc10-ui.mjs`: Chrome thật + API thật + MongoDB cô lập; 42 lượt viewport qua, không có pageerror. Xác nhận ảnh chat có naturalWidth đúng ở cả phía gửi/nhận tại 1366px và 390px. Từ hồ sơ gia sư, đổi ngày làm danh mục chuyển về chính sách lịch sử, giữ mô tả và gửi thành công HTTP 201 với policyId đúng.
- Ảnh kiểm thử và results.json: `uploads/.test-tmp/uc10-ui-iodj2W/` (Git bỏ qua). Chỉ dùng fixture.
- Ban đầu MongoDB test không khởi động do ổ C gần đầy; đã chuyển TEMP/TMP của lệnh kiểm thử sang `uploads/.test-tmp` trên ổ D, không đổi biến môi trường toàn máy.

Chưa commit/push/deploy. Không thay đổi dữ liệu database thật hoặc chính sách đang công bố. Giữ nguyên tài liệu phiên 28/12 có sẵn của người dùng.

## Tiếp theo sau khi người dùng xác nhận kẹt ở nút Tiếp tục

- Tái hiện trên Chrome mobile 390×844: cuộn xuống cuối form nhiều lý do rồi bấm Tiếp tục khi ngày giờ trống. Lỗi có được tạo ở đầu form nhưng vẫn giữ vị trí cuối và focus ở nút, không có thông báo cạnh nút. Ảnh trước sửa: `uploads/.test-tmp/report-continue-ui-2SjSHm/failure.png`.
- `ReportModal.jsx` hiện lỗi tại footer luôn nhìn thấy; focus và cuộn tới ô lỗi đầu tiên; đưa về bước Lý do khi dữ liệu lỗi thuộc bước trước; cuộn lên đầu khi chuyển bước; xóa lỗi cũ khi Quay lại. Form dùng ID riêng từng instance.
- `parseVnDate` nhận cả ngày/giờ một chữ số, ví dụ `1/1/2025 9:05`, chuẩn hóa theo múi giờ Việt Nam; vẫn từ chối ngày không tồn tại hoặc giờ/phút vượt phạm vi. Không bỏ các kiểm tra bắt buộc hoặc cho qua khi thiếu chứng cứ.
- `server/scripts/report-continue-ui.mjs` thất bại trước sửa ở kiểm tra focus ngày lỗi và qua sau sửa cho cả phụ huynh/gia sư. Kiểm tra hai lần Tiếp tục, lỗi ngày/bằng chứng khi đang ở cuối form, nhập ngày ngắn, Quay lại, giữ dữ liệu, gửi thật HTTP 201, đúng 4 mục và ISO ngày giờ trong MongoDB cô lập. Xác nhận hai lần Tiếp tục không gửi POST tạo đơn. Browser dùng timezone America/Los_Angeles để kiểm tra chuyển đổi ngày giờ Việt Nam.
- Kiểm chứng sau sửa: script UI mới qua hai vai trò; unit UC10 3/3, build, ESLint các file thay đổi và diff whitespace qua. Artifact sau sửa: `uploads/.test-tmp/report-continue-ui-cx50LJ/`. Chưa push/deploy.
