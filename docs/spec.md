# Educonect+ | Đặc tả nghiệp vụ và giao diện

**Kết nối đúng người – Trao gửi niềm tin – Đồng hành cùng tri thức**

Educonect+ kết nối phụ huynh với gia sư dạy trực tiếp 1–1 cho học sinh lớp 1–12, người học ngoại ngữ và các chương trình chứng chỉ. Gia sư mua quyền kết nối bằng Token. Phụ huynh trả học phí trực tiếp cho gia sư theo thỏa thuận.

Tài liệu mô tả sản phẩm mục tiêu để nhóm phát triển và nghiệm thu. [Bản Vercel P2b](https://educonect-plus.vercel.app/) là mẫu bố cục và nhận diện. [Playground](https://educonect-plus.vercel.app/demo) dùng dữ liệu mô phỏng. Khi nội dung demo còn nhắc đến Buổi 0, nhóm áp dụng luồng **Xác nhận học** tại UC2.

[Kiến trúc](architecture.md) · [Chi tiết module](modules/) · [Quy tắc agent](agent.md)

## 1. Phạm vi và vai trò

| Người sử dụng | Quyền chính | Cách truy cập |
|---|---|---|
| Khách | Xem bảng tin, tìm kiếm, xem hồ sơ công khai và hướng dẫn | Chưa đăng nhập |
| Phụ huynh | Đăng nhu cầu, tìm gia sư, kết nối, xác nhận học, đánh giá, khiếu nại | Đăng ký công khai |
| Gia sư | Tạo hồ sơ, gửi xác minh, đăng bài, mua Token, kết nối, xác nhận học, phản ánh và giải trình | Đăng ký công khai |
| Quản trị viên (Admin) | Duyệt hồ sơ, giải quyết vụ việc, quản lý tài khoản và đối soát Token theo quyền | Tài khoản cấp nội bộ, giao diện riêng |

Client có ba góc nhìn gồm khách, phụ huynh và gia sư. Chỉ phụ huynh và gia sư được đăng ký công khai. Một người có thể dùng cả hai vai trò Client khi đã có hồ sơ tương ứng. Chuyển vai trò đổi menu, dữ liệu và thao tác được phép. Admin nằm ngoài bộ chuyển vai trò.

## 2. Đặc tả 10 use case

### UC1. Quản lý tài khoản

Người dùng đăng ký, đăng nhập, đăng xuất, khôi phục mật khẩu và cập nhật hồ sơ. Nếu muốn thêm vai trò Client, người dùng hoàn thiện hồ sơ tương ứng trên tài khoản hiện có. Khi chuyển vai trò, hệ thống giữ đúng chủ sở hữu của bài đăng, yêu cầu, lịch sử và số dư Token. Một tài khoản không thể tự kết nối với chính mình.

#### Biểu mẫu đăng ký và hồ sơ

Bốn trường tạo tài khoản kế thừa [form đăng ký P2b](https://educonect-plus.vercel.app/register). Các mức bắt buộc ở bước hoàn thiện hồ sơ dưới đây là đề xuất triển khai, trừ yêu cầu CCCD của gia sư đã có trong UC8.

| Bước | Trường dữ liệu | Yêu cầu và cách hiển thị |
|---|---|---|
| Tạo tài khoản chung | Họ và tên, email, mật khẩu 12–128 ký tự, vai trò ban đầu | Bắt buộc. Email dùng đăng nhập, mỗi email gắn với một tài khoản |
| Hồ sơ phụ huynh | Tên hiển thị, số điện thoại, tỉnh/thành, phường/xã, ảnh đại diện | Ảnh tùy chọn. Công khai tên hiển thị và khu vực tương đối |
| Nhu cầu học | Môn, lớp hoặc trình độ, mục tiêu, khu vực, lịch mong muốn, ngân sách mỗi buổi, ghi chú | Nhập khi đăng nhu cầu. Có thể đăng nhiều nhu cầu. Ghi chú tùy chọn |
| Cá nhân gia sư | Họ tên, ảnh chân dung, năm sinh, số điện thoại, địa chỉ, khu vực nhận dạy | Phục vụ nhận diện và tìm kiếm. Ẩn địa chỉ chi tiết và số điện thoại trên hồ sơ công khai |
| Chuyên môn gia sư | Nghề nghiệp, trường hoặc cơ quan công tác, trình độ, chuyên ngành, kinh nghiệm, giới thiệu, phương pháp dạy, thành tích | Nhập theo tình trạng học tập hoặc công việc. Thành tích tùy chọn |
| Môn và giá | Môn, lớp hoặc chương trình, học phí VND/buổi, thời lượng, khung giờ rảnh | Ít nhất một dòng môn – trình độ – giá. Khung giờ chỉ để tham khảo |
| Giấy tờ gia sư | CCCD, thẻ sinh viên, bằng cấp, chứng chỉ | CCCD bắt buộc khi nộp duyệt. Giấy tờ còn lại theo hồ sơ. Chỉ chủ hồ sơ và admin có quyền được xem bản gốc |

Người dùng có thể lưu nháp hồ sơ gia sư và xem trước phần công khai. Cả hai vai trò nhập khu vực để tìm kiếm. Khi cho phép dùng vị trí thiết bị, người dùng có thể tìm theo khoảng cách.

### UC2. Trao đổi, kết nối

1. Phụ huynh hoặc gia sư gửi yêu cầu từ hồ sơ hoặc bài đăng. Người nhận chọn **Đồng ý trao đổi** hoặc **Từ chối**. Gửi hoặc từ chối yêu cầu chưa phát sinh biến động Token.
2. Khi người nhận đồng ý, hệ thống kiểm tra quyền kết nối và số dư của gia sư, kể cả khi phụ huynh là người gửi. Nếu đủ điều kiện, hệ thống tạm giữ 1 Token và mở chat thời gian thực. Nếu thiếu điều kiện, hệ thống giải thích lý do cho gia sư và giữ chat ở trạng thái khóa.
3. Trước khi xác nhận học, hai bên chỉ gửi văn bản. Hệ thống chuẩn hóa nội dung và dùng quy tắc regex để chặn số điện thoại, email, liên kết hoặc tài khoản Facebook, Zalo. Ảnh, file và tài liệu bị khóa. Khi tin bị chặn, người gửi được yêu cầu chỉnh sửa.
4. Sau khi thống nhất nội dung, lịch và học phí, một bên gửi đề xuất học. Bên kia xem popup **Xác nhận học**. Nếu cần sửa, hai bên tiếp tục trao đổi với cùng Token đang giữ. Chỉ đề xuất mới nhất còn hiệu lực được xác nhận.
5. Nếu đóng kết nối trước xác nhận học, hệ thống trả Token đang giữ về số dư khả dụng. Đóng popup hoặc đề nghị sửa nội dung chỉ đưa người dùng về chat.
6. Khi người nhận xác nhận học, hệ thống dùng 1 Token đang giữ, ghi nhận lớp **Đang dạy** và mở quyền chia sẻ liên hệ, ảnh, file, tài liệu trong đúng cuộc chat đó. Bộ lọc liên hệ được gỡ cho cặp đã xác nhận. Mỗi lần xác nhận hợp lệ chỉ được ghi nhận một lần dù người dùng bấm lại hoặc mạng gửi lại yêu cầu.

### UC3. Tìm kiếm

Tìm gia sư theo tên, khu vực, môn, lớp 1–12, ngoại ngữ, chứng chỉ, mức phí mỗi buổi và khoảng cách khi có vị trí. Bộ lọc môn, trình độ và giá phải cùng khớp một dòng học phí của gia sư. Ví dụ, gia sư dạy Toán lớp 9 giá 200.000đ và lớp 12 giá 350.000đ sẽ không xuất hiện khi lọc Toán lớp 12 dưới 250.000đ.

Mỗi thẻ hiển thị ảnh, tên, chuyên môn, khu vực tương đối, giá phù hợp, trạng thái xác minh và đánh giá nếu có. Kết quả áp dụng quyền hiển thị từ UC8 và mức ưu tiên từ UC10. Khi chưa có đánh giá, hiển thị **Chưa có đánh giá**. Khi kết quả trống, cho phép bỏ từng bộ lọc.

### UC4. Thanh toán

Gia sư chọn gói **300.000 đồng = 2 Token**. Hệ thống tạo mã giao dịch và mã VietQR kèm số tiền, nội dung chuyển khoản và trạng thái thanh toán. Chỉ cộng 2 Token sau khi giao dịch được xác nhận thành công. Một giao dịch chỉ được cộng một lần. Nếu đang chờ đối soát, gia sư có thể tra cứu bằng mã giao dịch.

Phụ huynh và gia sư trực tiếp thỏa thuận học phí, thời điểm thanh toán và xử lý tiền khi dừng dạy. Doanh thu nền tảng được tính từ giao dịch mua Token thành công.

### UC5. Quản lý lịch sử giao dịch

Gia sư xem số Token khả dụng, đang giữ, đã sử dụng và lịch sử bồi hoàn. Mỗi dòng lịch sử có thời gian, loại biến động, số lượng, mã tham chiếu và trạng thái. Với giao dịch kết nối, gia sư có thể mở bản ghi theo cặp phụ huynh – gia sư. Admin có quyền đối soát theo mã mua gói, mã kết nối hoặc mã khiếu nại.

| Sự kiện | Khả dụng | Đang giữ | Ghi nhận |
|---|---:|---:|---|
| Mua gói thành công | +2 | 0 | Mã thanh toán |
| Đồng ý trao đổi đủ điều kiện | −1 | +1 | Giữ cho kết nối |
| Đóng trước xác nhận học | +1 | −1 | Trả khoản giữ |
| Xác nhận học | 0 | −1 | Đã sử dụng 1 Token |
| Kết thúc dạy | 0 | 0 | Cập nhật trạng thái lớp |
| Admin duyệt bồi hoàn | +1 | 0 | Bồi hoàn 1 Token theo vụ việc |

Ví dụ, từ 2 Token khả dụng, sau khi mở một chat, gia sư còn 1 khả dụng và 1 đang giữ. Xác nhận học xong, gia sư còn 1 khả dụng và 0 đang giữ. Lịch sử ghi nhận đã dùng 1 Token. Bản ghi sử dụng ban đầu vẫn có thể đối chiếu sau bồi hoàn.

### UC6. Ghi nhận trạng thái dạy

Khi UC2 thành công, hệ thống lưu một giao dịch xác nhận lớp gồm mã kết nối, tài khoản phụ huynh, tài khoản gia sư, thời điểm xác nhận và trạng thái **Đang dạy**. Hai bên tự quản lý lịch, số buổi, việc học tiếp và học phí.

- Một trong hai bên có thể chọn **Kết thúc dạy**. Khi người thao tác hoàn tất popup, hệ thống chuyển lớp sang **Đã nghỉ** ngay, lưu người xác nhận và thời điểm, thông báo cho bên còn lại và dừng nhắc đánh giá định kỳ.
- Nếu phụ huynh chủ động kết thúc, popup yêu cầu chấm sao và nhận xét về gia sư. Nếu gia sư chủ động kết thúc, popup yêu cầu lý do và hệ thống gửi yêu cầu đánh giá cuối riêng cho phụ huynh. Phụ huynh có thể trả lời sau.
- Nếu cả hai cùng kết thúc, hệ thống chỉ ghi nhận một lần chuyển trạng thái. Yêu cầu bồi hoàn được xét riêng theo UC10.

### UC7. Quản lý bài đăng

Phụ huynh đăng nhu cầu tìm gia sư. Gia sư đăng bài giới thiệu hoặc ưu đãi học phí. Bài đăng gồm tiêu đề, nội dung, môn, trình độ, khu vực tương đối, khung giờ và ngân sách hoặc mức phí mỗi buổi. Chủ bài có thể xem trước, sửa và đóng bài khi đã tìm được người phù hợp.

Bảng tin công khai chặn thông tin liên hệ trong văn bản và dùng OCR kiểm tra chữ trong ảnh bài đăng. Quy tắc này áp dụng cho bài đăng công khai. Chat trước xác nhận học chỉ nhận văn bản theo UC2. Nút **Gửi yêu cầu trao đổi** trên bài mở đúng luồng kết nối với tác giả.

### UC8. Quản lý bảo mật và xác minh

- Gia sư gửi hồ sơ cùng CCCD và giấy tờ bổ sung. Mức 1 ghi nhận đã nộp, hiển thị **Chờ duyệt**. Mức 2 chỉ được cấp sau khi admin duyệt, hiển thị **Đã xác minh**.
- Admin kiểm tra từng tài liệu, ghi rõ lý do khi yêu cầu bổ sung hoặc từ chối. Gia sư xem mục cần sửa, nộp lại và theo dõi kết quả. Trạng thái từng tài liệu và quyết định duyệt toàn hồ sơ được lưu riêng.
- Hệ thống kiểm tra quyền phía máy chủ với hồ sơ, tài liệu, chat, giao dịch và khiếu nại. Chỉ người tham gia được xem cuộc trò chuyện của mình. Admin xem bằng chứng theo phạm vi vụ việc và quyền được cấp.
- Thông tin liên hệ và địa chỉ chi tiết chỉ được chia sẻ trong kết nối đã xác nhận theo lựa chọn của chủ dữ liệu. Giấy tờ gốc luôn nằm trong khu vực xác minh riêng.
- Mỗi Token đang giữ chỉ thuộc một kết nối. Hai yêu cầu đồng thời cùng dùng Token cuối chỉ được mở tối đa một chat mới. Khi gia sư hết Token khả dụng, các cuộc chat đã mở vẫn sử dụng được.

### UC9. Quản lý hỗ trợ

Trung tâm hỗ trợ có mục cho phụ huynh và gia sư, tìm kiếm câu hỏi thường gặp và các kênh chat, điện thoại, email. Nội dung gồm đăng ký, xác minh, kết nối, mua Token, xử lý giao dịch, đánh giá và khiếu nại. Người dùng có thể chuyển từ hướng dẫn sang biểu mẫu hỗ trợ hoặc mở vụ việc tại UC10.

### UC10. Đánh giá, phản ánh và khiếu nại

- **Đánh giá định kỳ.** Đề xuất gửi thông báo cho phụ huynh sau mỗi 30 ngày kể từ ngày xác nhận học khi lớp còn Đang dạy. Nếu bỏ qua, tiếp tục nhắc ở kỳ sau. Chỉ đánh giá đã gửi được tính điểm.
- **Đánh giá cuối.** Ghi nhận theo UC6 và gắn với giao dịch xác nhận lớp. Hiển thị đánh giá sao và nhận xét trên hồ sơ gia sư. Lý do kết thúc và bằng chứng khiếu nại được lưu riêng.
- **Phản ánh theo tài khoản.** Mỗi bên có thể chọn tài khoản liên quan, kết nối, lý do, mô tả và đính kèm bằng chứng. Bên được phản ánh có quyền giải trình. Admin kiểm tra, kết luận và thông báo kết quả.
- **Bồi hoàn.** Sau xác nhận học, yêu cầu bồi hoàn cần xác nhận của cả hai bên, bằng chứng phù hợp và quyết định duyệt của admin. Hệ thống hoàn đúng 1 Token cho gia sư, tối đa một lần cho mỗi giao dịch. Việc một bên xác nhận nghỉ có hiệu lực độc lập với hồ sơ bồi hoàn.
- **Uy tín.** Tỷ lệ phản ánh có căn cứ ảnh hưởng đến thứ tự đề xuất. Vi phạm đã xác nhận có thể ảnh hưởng quyền đăng bài, hiển thị và ưu tiên theo vị trí. Theo quy tắc hiện tại, gia sư bị khóa tài khoản từ phản ánh có căn cứ thứ tư. Phản ánh đang xét hoặc bị bác không tính vào ngưỡng này.
- **Kết thúc dạy nhiều lần.** Ghi nhận theo tài khoản chịu trách nhiệm. Những lần thuộc diện tính phạt ảnh hưởng trọng số đề xuất khi vượt ngưỡng. Ngưỡng và tiêu chí cần chốt trước khi áp dụng tự động.

## 3. Đặc tả giao diện

### 3.1. Nhận diện và bố cục

Kế thừa logo EC+, tên Educonect+, slogan và bố cục của [trang chủ](https://educonect-plus.vercel.app/). Theo mẫu thiết kế gốc, dùng navy `#132B58` cho tiêu đề, teal `#008C95` để nhấn, vàng `#FFD34D` cho hành động chính, nền `#F4F7FC`, viền `#DDE6F4` và đỏ `#B42318` cho cảnh báo. Thẻ nền trắng bo góc. Mỗi trạng thái có nhãn chữ.

Trang công khai có header, khối giới thiệu hai cột, ô tìm môn và khu vực, danh mục môn, hồ sơ nổi bật, quy trình ba bước và hai lối đăng ký. Nội dung ba bước là **Tìm người phù hợp → Đồng ý trao đổi → Xác nhận học**. Hai nút đăng ký chọn sẵn vai trò tương ứng.

### 3.2. Client

| Màn hình | Phụ huynh | Gia sư |
|---|---|---|
| Header và tài khoản | Tìm gia sư, bảng tin, tin nhắn, thông báo, avatar | Bảng tin nhu cầu, tin nhắn, thông báo, Token, avatar |
| Tổng quan | Nhu cầu đang mở, yêu cầu cần trả lời, lớp đang học, đánh giá đến hạn | Trạng thái duyệt, Token khả dụng và đang giữ, yêu cầu mới, lớp đang dạy, đánh giá |
| Hồ sơ | Sửa thông tin, khu vực, quyền chia sẻ | Hồ sơ công khai, bảng giá từng môn, xem trước, giấy tờ và kết quả duyệt |
| Bài đăng | Đăng nhu cầu, sửa, đóng, xem người quan tâm | Giới thiệu, đăng ưu đãi, tìm nhu cầu phù hợp |
| Kết nối của tôi | Đã gửi, đã nhận, đang trao đổi, đang học, đã nghỉ | Đã gửi, đã nhận, đang trao đổi, đang dạy, đã nghỉ |
| Tin nhắn | Chat và đề xuất học, xác nhận, chia sẻ sau xác nhận | Cùng thao tác, thêm trạng thái Token của mình |
| Token và giao dịch | Không hiển thị số dư gia sư | Mua gói, VietQR, trạng thái chuyển khoản, lịch sử theo cặp |
| Đánh giá | Đến hạn, đã gửi, đánh giá cuối | Điểm sao, nhận xét, kết quả xử lý liên quan |
| Hỗ trợ và khiếu nại | Gửi yêu cầu, bổ sung bằng chứng, xem kết quả | Thêm giải trình và theo dõi yêu cầu bồi hoàn |

Desktop dùng sidebar cho không gian cá nhân. Chat chia hai cột danh sách và hội thoại. Trên điện thoại, mở từng hội thoại và có nút quay lại. Hiển thị lý do khi khóa hành động. Các biểu mẫu có lỗi cạnh trường nhập, trạng thái đang gửi, thành công và thử lại. Danh sách phân biệt đang tải, trống và lỗi.

### 3.3. Admin

Admin dùng điều hướng riêng, sidebar cố định trên desktop, thanh tìm kiếm theo mã và bộ lọc thời gian. Các chỉ số trên dashboard mở danh sách đã lọc tương ứng. Menu chỉ hiển thị chức năng được cấp quyền.

| Màn hình | Dữ liệu và thao tác chính |
|---|---|
| Dashboard | Tài khoản mới theo vai trò, hồ sơ chờ duyệt, khiếu nại đang mở, giao dịch chờ đối soát, kết nối thành công, lớp đang dạy và đã nghỉ, doanh thu bán Token, Token đã bồi hoàn |
| Tài khoản | Tìm theo mã, tên, email, vai trò, trạng thái. Xem lịch sử vi phạm, hạn chế quyền, khóa hoặc mở theo quyền và ghi lý do |
| Duyệt hồ sơ gia sư | Hàng chờ theo thời điểm nộp. Mở thông tin khai báo bên cạnh giấy tờ. Đánh dấu từng tài liệu đạt, cần bổ sung hoặc từ chối. Ghi kết luận toàn hồ sơ |
| Kết nối | Tra theo cặp, bài đăng, thời điểm, trạng thái chat, giao dịch lớp và lịch sử Token liên quan |
| Bài đăng | Lọc bài bị báo cáo hoặc nghi có liên hệ, xem nội dung, ẩn hoặc khôi phục kèm lý do |
| Thanh toán và Token | Đối soát mã thanh toán, số tiền, trạng thái và lịch sử cộng, giữ, trả, dùng, bồi hoàn. Mở vụ việc gốc khi có điều chỉnh |
| Khiếu nại | Mã vụ việc, người gửi, tài khoản bị phản ánh, bằng chứng, giải trình, xác nhận hai phía, người phụ trách, quyết định và trạng thái thực thi |
| Đánh giá và uy tín | Xem điểm, số lượt, lý do giảm đề xuất, số vi phạm đã xác nhận và tài khoản bị ảnh hưởng |
| Hỗ trợ | Quản lý FAQ, phân công yêu cầu, trả lời và đánh dấu hoàn thành |
| Nhật ký và cấu hình | Lưu người thao tác, thời điểm, lý do và thay đổi. Quản lý chính sách đã được nhóm phê duyệt |

**Quy trình hoàn thành hồ sơ.** Admin nhận xử lý, kiểm tra từng giấy tờ, ghi kết luận và gửi kết quả. Hồ sơ thiếu giấy tờ chuyển sang **Cần bổ sung**. Chỉ hiển thị **Đã xác minh** sau quyết định duyệt cuối.

**Quy trình hoàn thành khiếu nại.** Tiếp nhận → Đang xử lý → Chờ bổ sung nếu cần → Có kết luận → Hoàn thành. Nếu duyệt bồi hoàn, chỉ đánh dấu hoàn thành khi lịch sử Token ghi nhận thành công. Nếu cập nhật thất bại, hiển thị **Chờ thực thi** và cho phép thử lại an toàn. Người dùng xem được kết luận và lý do liên quan đến mình.

## 4. Các điểm cần chốt trước khi triển khai chính sách

| Vấn đề | Phương án để nhóm duyệt |
|---|---|
| Một cặp đã nghỉ muốn học lại | Đề xuất dùng lại quyền liên hệ đã mua theo cặp. Cần chốt riêng trường hợp từng được hoàn Token |
| Quyền khi chờ xác minh | Đề xuất cho sửa hồ sơ và xem bảng tin, chỉ công khai hồ sơ và mở kết nối mới khi admin duyệt |
| Token bị giữ khi chat bỏ dở | Hiện trả khi đóng kết nối. Chưa quy định tự đóng theo thời gian |
| Đánh giá | Đề xuất chu kỳ 30 ngày, thang 1–5 sao. Cần chốt cách tổng hợp nhiều đánh giá từ cùng một phụ huynh |
| Phạt do nghỉ nhiều lần | Cần chốt số lần, cửa sổ thời gian, trách nhiệm từng bên và mức giảm đề xuất |
| Xác nhận chuyển khoản | Cần chốt nguồn đối soát tự động hoặc quy trình admin kiểm tra giao dịch |

## 5. Tham chiếu

- [Giao diện Educonect+](https://educonect-plus.vercel.app/) · [Bảng tin](https://educonect-plus.vercel.app/posts) · [Hồ sơ minh họa](https://educonect-plus.vercel.app/tutors/nguyen-thu-ha)
- [Preply – các bước tạo và xét duyệt hồ sơ gia sư](https://help.preply.com/en/articles/4175138-register-to-teach-on-preply)
- [TeacherOn – kết nối và sử dụng credit](https://www.teacheron.com/guide/how-it-works-teachers)
- [Gia Sư Việt – biểu mẫu nhu cầu phụ huynh](https://giasuviet.net.vn/dang-ky-tim-gia-su/)
- [Trung tâm Gia sư HCM – biểu mẫu gia sư](https://www.trungtamgiasuhcm.vn/m/dang-ky-lam-gia-su.html)

Các nền tảng tham khảo cung cấp ví dụ thiết kế biểu mẫu và luồng kết nối. Mức phí, quyền và các mốc xử lý của Educonect+ được quy định tại các UC phía trên.
