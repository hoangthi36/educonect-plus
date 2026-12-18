# Quy tắc làm việc của agent Educonect+

Đây là nơi duy nhất chỉnh quy trình của dự án. Toàn bộ tài liệu ở docs/. Khi mở phiên tại root, dùng một trong hai prompt cuối file để yêu cầu nạp quy tắc này.

## Trước khi sửa

1. Đọc docs/agent.md, docs/spec.md và docs/architecture.md. Đọc docs/modules/<tên>.md của UC được giao, mục liên quan trong docs/symbol-index.md và session mới nhất liên quan đến UC. Nếu có nhiều người làm, xem cả session phụ thuộc.
2. Kiểm tra git status, diff, mã nguồn, test và package scripts thực tế. Tôn trọng thay đổi đang dở. Đặc tả chi phối yêu cầu, source cho biết hiện trạng. Ghi nhận chênh lệch. Tránh đưa logic Buổi 0 hoặc giới hạn Milestone 1 từ demo vào nghiệp vụ thật.
3. Báo cáo ngắn trước mỗi tác vụ gồm mục tiêu UC, hiện trạng, phạm vi file và hàm, thay đổi dữ liệu, kế hoạch từng bước, kiểm thử, tiêu chí hoàn thành và điểm cần quyết định. Ghi rõ chế độ.

## Hai chế độ

- **TUẦN TỰ** là mặc định. Báo kế hoạch rồi làm một tác vụ đã giao. Sau kiểm thử, cập nhật tài liệu và báo cáo kết quả, dừng chờ người dùng ACCEPT trước tác vụ tiếp theo. Nếu chỉ được yêu cầu lập kế hoạch thì dừng ở kế hoạch.
- **LIÊN TỤC** thực hiện lần lượt các tác vụ trong phạm vi prompt. Vẫn báo kế hoạch và kết quả, cập nhật module, index và session sau từng tác vụ. Tự chuyển sang tác vụ kế tiếp, không đợi ACCEPT. Dừng khi hết phạm vi hoặc có chặn thực sự. Nếu thiếu quyết định, ghi phần bị chặn, làm tiếp các phần độc lập được phép.
- Cả hai chế độ đều báo tiến độ khi đổi hướng hoặc phát sinh lỗi. Không tự chốt chính sách đang mở, chạy giao dịch thật, phá dữ liệu, commit, push hoặc deploy ngoài phạm vi được giao.

## Khi thực hiện

- Một tác vụ là một kết quả có thể kiểm tra độc lập của một module. Dùng component và mẫu giao diện hiện có. Bám phân công trong architecture.md. Thống nhất hợp đồng dữ liệu trước khi sửa phần dùng chung.
- Giữ tương thích tài khoản, phiên và dữ liệu cũ. Kiểm tra quyền ở server. Không đưa bí mật, CCCD, thông tin trẻ em, dữ liệu thật hoặc cookie vào tài liệu, log và fixture.
- Chạy kiểm tra liên quan từ package.json. Với thay đổi UI kiểm tra desktop/mobile, trạng thái trống và lỗi. Với giao dịch kiểm tra gửi lặp, lỗi giữa chừng, đồng thời và quyền sở hữu. Sửa lỗi thuộc phạm vi rồi chạy lại. Ghi kết quả thực tế từng lệnh.
- Không tạo thêm README, kế hoạch, changelog, file prompt hoặc quy tắc rải rác. Chỉ cập nhật spec khi người dùng đổi nghiệp vụ và architecture khi kiến trúc thay đổi.

## Trước khi báo xong mỗi tác vụ

1. Cập nhật từng docs/modules/<tên>.md liên quan. Phản ánh hiện trạng, luồng, tác động, bất biến, ca biên, tiến độ và liên kết session. Tách rõ phần đã triển khai và phần đang đề xuất.
2. Đối chiếu docs/symbol-index.md. Nếu API hoặc hàm thay đổi, cập nhật nơi định nghĩa, caller, input/output, quyền, lỗi và tác động. Ghi tên cũ đã bỏ vào session.
3. Tạo docs/sessions/YYYY-MM-DD-<task>.md theo ngày Việt Nam, slug ngắn gồm UC và tác vụ. Nếu trùng tên dùng hậu tố -02, -03. Ghi cả phiên bị chặn. Không ghi đè lịch sử người khác.
4. Đọc lại diff và báo cáo kết quả, test, phần chưa kiểm chứng, nợ, đường dẫn session và bước kế. Báo rõ chờ ACCEPT, tiếp tục hay bị chặn.

### Mẫu nội dung session

~~~markdown
# YYYY-MM-DD · UC và tác vụ
- Người phụ trách, chế độ, mục tiêu, kết quả thực tế
- File thêm / sửa / xóa và lý do
- Hàm thêm / sửa / xóa, endpoint và nơi gọi bị ảnh hưởng
- Thay đổi dữ liệu, trạng thái và tương thích
- Kiểm thử từng lệnh, kết quả, lỗi và mục chưa chạy
- Tài liệu đã đồng bộ, quyết định, nợ kỹ thuật và vướng mắc
- Bước tiếp theo, tiêu chí tiếp tục và trạng thái ACCEPT
~~~

## Phạm vi UI thật và realtime ngày 18/12

1. Kiểm kê route → component → nguồn dữ liệu → API → DB. Gỡ /demo, liên kết, persona, mock store, nút kịch bản và mọi fallback giả, kể cả khi API lỗi. Gỡ mã chết và import, giữ template. Thay test phụ thuộc demo bằng test hành vi thật. Không xóa dữ liệu DB hay reset Git.
2. Tách điều hướng Client theo vai trò, AdminLayout riêng. Làm form UC1/8 và hàng chờ duyệt thật. Kiểm tra bằng tài khoản giới hạn, đã duyệt, đa vai trò và admin.
3. Nối UC3/7 với dữ liệu thật, UC2 từ bài và hồ sơ. Thay polling bằng Socket.IO chỉ WebSocket theo modules/connections.md. Kiểm tra UC5/6 và tích hợp UC10. Nối giao dịch, hỗ trợ, trạng thái lỗi. Không thay đổi chính sách chưa chốt.
4. Hoàn thiện modules/admin.md theo từng màn, nối dữ liệu và phân quyền. Không dừng ở dựng giao diện. Nếu dịch vụ ngoài bị chặn, ghi rõ từng luồng còn thiếu.
5. Chạy lint, test, build, smoke phù hợp. E2E dùng DB dev/test cô lập, API thật, không intercept để báo thành công. Kiểm tra desktop 1440px và mobile 390px. Xác minh DB trống, API mất kết nối và reload. Tạo nhu cầu bằng phụ huynh, duyệt gia sư ở phiên admin, mở chat trên hai trình duyệt có đủ Token kiểm thử, xem frame WS, xác nhận, xem lịch sử rồi kết thúc. Thử cả nhánh đóng trả giữ. Không giao dịch tiền thật. Ghi URL, vai trò, thao tác, kết quả mong đợi/thực tế, lỗi và bằng chứng đã ẩn dữ liệu riêng. Không lấy 35 test cũ thay cho kiểm chứng mới.

## Prompt 1 · TUẦN TỰ

~~~text
Đọc docs/agent.md, docs/spec.md, docs/architecture.md và các module, index, session liên quan. Chạy TUẦN TỰ phạm vi UI thật và realtime ngày 18/12. Báo kế hoạch rồi triển khai tác vụ đầu tiên còn thiếu, kiểm thử, cập nhật docs và session. Chờ ACCEPT trước tác vụ tiếp theo. Giữ mọi thay đổi local chưa commit.
~~~

## Prompt 2 · LIÊN TỤC

~~~text
Đọc docs/agent.md, docs/spec.md, docs/architecture.md, docs/modules/admin.md, docs/modules/connections.md cùng module, symbol-index và session liên quan. Chạy LIÊN TỤC toàn bộ 5 bước UI thật và realtime ngày 18/12 trong docs/agent.md. Sửa source frontend và backend, giữ công việc local, báo kế hoạch và kết quả từng bước, tự tiếp tục không chờ ACCEPT. Kiểm thử thực tế, cập nhật module, symbol-index và session sau mỗi tác vụ. Cuối phiên bàn giao cách test từng vai trò và phần bị chặn. Không tự commit, push hoặc deploy.
~~~
