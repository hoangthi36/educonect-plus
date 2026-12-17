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

## Prompt 1 · TUẦN TỰ

~~~text
Làm việc ở root Educonect+. Đọc và áp dụng docs/agent.md, docs/spec.md, docs/architecture.md rồi nạp module, symbol-index và session liên quan. Chế độ TUẦN TỰ. Nhiệm vụ của Thi là UC1, hỗ trợ một tài khoản có hồ sơ phụ huynh và gia sư với chuyển vai trò Client. Bắt đầu từ tác vụ nhỏ nhất còn thiếu về mô hình dữ liệu và đọc tương thích User cũ. Bảo vệ quyền Admin, giữ template hiện tại. Báo kế hoạch trước khi sửa, thực hiện một tác vụ, kiểm thử, đồng bộ tài liệu, ghi session và báo kết quả. Dừng chờ ACCEPT trước tác vụ kế.
~~~

## Prompt 2 · LIÊN TỤC

~~~text
Làm việc ở root Educonect+. Đọc và tuân thủ docs/agent.md, docs/spec.md và docs/architecture.md. Chế độ LIÊN TỤC. Phạm vi phiên là UC1 và phần phân quyền UC8 phục vụ chuyển vai trò Client. Đối chiếu code và session để tiếp tục từ việc chưa xong. Lần lượt làm mô hình tương thích User cũ, kiểm tra quyền ở server, API chuyển vai trò, giao diện chọn vai trò theo template hiện có, kiểm thử chuyển vai trò và ngăn tự cấp Admin. Trước từng tác vụ báo kế hoạch, sau từng tác vụ cập nhật module, symbol-index nếu có thay đổi và ghi session riêng. Báo kết quả rồi tự tiếp tục không chờ ACCEPT cho đến hết phạm vi. Ghi rõ quyết định chưa chốt, làm tiếp phần độc lập và tổng kết cuối phiên. Không tự push hoặc deploy.
~~~

Có thể thay phần nhiệm vụ trong hai prompt bằng UC và tiêu chí nghiệm thu khác. Với Duy Anh, điểm bắt đầu độc lập là UC3, kiểm tra lọc đúng môn – lớp – giá bằng dữ liệu mẫu và giữ giao diện tìm kiếm.
