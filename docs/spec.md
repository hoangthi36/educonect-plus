# Educonnect+ | Đặc tả nghiệp vụ và giao diện

**Kết nối đúng người – Trao gửi niềm tin – Đồng hành cùng tri thức**

Educonnect+ kết nối phụ huynh với gia sư dạy trực tiếp 1–1 cho học sinh lớp 1–12, người học ngoại ngữ và các chương trình chứng chỉ. Gia sư mua quyền kết nối bằng Token. Phụ huynh trả học phí trực tiếp cho gia sư theo thỏa thuận.

Bản 18/12/2026. Giữ nhận diện Educonnect+. Mọi màn hình nghiệp vụ dùng dữ liệu từ hệ thống thật theo mục 3.1. Nhật ký phiên chỉ mô tả thời điểm bàn giao.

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

Điều chỉnh hiện hành 28/12/2026 để thử deploy theo yêu cầu người dùng: tạm tắt OTP và gửi email, bỏ tích hợp Brevo HTTPS. `ENABLE_EMAIL_OTP=false` là mặc định ở cả development và production. Email vẫn phải đúng định dạng, nhưng không cần hộp thư thật; đăng ký trả tài khoản rồi chuyển về đăng nhập bằng email/mật khẩu, không tự đăng nhập. Không gán mốc xác thực email giả. Tài khoản cũ đang chờ OTP được bỏ trạng thái chờ khi đăng nhập đúng mật khẩu, không thay hồ sơ hoặc mật khẩu. Khôi phục mật khẩu qua email tạm không khả dụng khi chưa bật lại kênh gửi. Admin nội bộ và các quyền nghiệp vụ giữ nguyên.

Mã OTP Gmail SMTP được giữ lại kèm comment để bật sau bằng `ENABLE_EMAIL_OTP=true` và cấu hình Gmail. Khi bật, OTP chỉ dùng cho đăng ký Client mới: 6 số, dùng một lần, hạn 10 phút, tối đa 5 lần sai, gửi lại sau 60 giây. Login vẫn chỉ dùng mật khẩu; tài khoản đã tạo trong đợt thử không bị yêu cầu OTP hồi tố. SMTP cần môi trường hosting cho phép kết nối ra ngoài.

#### Biểu mẫu đăng ký và hồ sơ

Đăng ký hoặc thêm vai trò gia sư đều phải qua cùng quy trình. Email và mật khẩu cho phép quay lại hồ sơ đang làm. Quyền hành nghề trên nền tảng do UC8 kiểm tra riêng. Người đã được duyệt không phải tải lại hồ sơ mỗi lần đăng nhập.

| Bước | Trường dữ liệu | Yêu cầu và cách hiển thị |
|---|---|---|
| Tạo tài khoản chung | Họ và tên, email, mật khẩu 12–128 ký tự, vai trò ban đầu | Bắt buộc. Email dùng đăng nhập, mỗi email gắn với một tài khoản |
| Hồ sơ phụ huynh | Tên hiển thị, số điện thoại, tỉnh/thành, phường/xã, ảnh đại diện | Ảnh tùy chọn. Công khai tên hiển thị và khu vực tương đối |
| Nhu cầu học | Môn, lớp hoặc trình độ, mục tiêu, khu vực, lịch mong muốn, ngân sách mỗi buổi, ghi chú | Nhập khi đăng nhu cầu. Có thể đăng nhiều nhu cầu. Ghi chú tùy chọn |
| Nhận diện gia sư | Họ tên, ảnh chân dung chụp trực tiếp hoặc tải lên, CCCD, CV | Bắt buộc đủ ảnh, CCCD và CV để nộp duyệt. Cho xem trước, chụp lại, thay tệp và lưu nháp. Từ chối camera vẫn tải ảnh được |
| Hồ sơ chi tiết | Năm sinh, số điện thoại, địa chỉ, nghề, trường hoặc cơ quan, trình độ, chuyên ngành, kinh nghiệm, giới thiệu, phương pháp, thành tích | Cập nhật ở Sửa hồ sơ. Ẩn địa chỉ cụ thể và số điện thoại khỏi phần công khai |
| Khu vực và bảng giá | Khu vực nhận dạy, môn, lớp hoặc chương trình, VND/buổi, thời lượng, giờ rảnh | Nhập sau đăng ký. Đề xuất yêu cầu khu vực và ít nhất một dòng môn – trình độ – giá hợp lệ trước khi đưa vào danh sách nhận lớp. Không gán giá mặc định |
| Minh chứng bổ sung | Thẻ sinh viên, bằng cấp, chứng chỉ | Tùy chọn. Nộp riêng trong Sửa hồ sơ. Chỉ hiển thị nhãn xác minh cho từng minh chứng đã được duyệt |

Cả hai vai trò có thể nhập khu vực và cho phép dùng vị trí để lọc theo khoảng cách. Chỉ công khai khu vực tương đối. Gia sư xem trước hồ sơ của mình.

Trang chủ khách và phụ huynh dùng danh sách nổi bật và vị trí khám phá từ UC10.4. Thẻ gia sư hiển thị sao cùng số phụ huynh. Hồ sơ cá nhân có mục “Điểm ưu tiên của tôi” giải thích từng khoản cộng và trừ. Chuyển vai trò không chuyển điểm.

### UC2. Trao đổi, kết nối

1. Phụ huynh hoặc gia sư gửi yêu cầu từ hồ sơ hoặc bài đăng. Người nhận chọn **Đồng ý trao đổi** hoặc **Từ chối**. Gửi hoặc từ chối yêu cầu chưa phát sinh biến động Token.
2. Khi người nhận đồng ý, hệ thống kiểm tra quyền kết nối và số dư của gia sư, kể cả khi phụ huynh là người gửi. Nếu đủ điều kiện, hệ thống tạm giữ 1 Token và mở chat thời gian thực. Nếu thiếu điều kiện, hệ thống giải thích lý do cho gia sư và giữ chat ở trạng thái khóa.
3. Trước khi xác nhận học, hai bên chỉ gửi văn bản. Hệ thống chuẩn hóa nội dung và dùng quy tắc regex để chặn số điện thoại, email, liên kết hoặc tài khoản Facebook, Zalo. Ảnh, file và tài liệu bị khóa. Khi tin bị chặn, người gửi được yêu cầu chỉnh sửa.
4. Sau khi thống nhất nội dung, lịch và học phí, một bên gửi đề xuất học. Bên kia xem popup **Xác nhận học**. Nếu cần sửa, hai bên tiếp tục trao đổi với cùng Token đang giữ. Chỉ đề xuất mới nhất còn hiệu lực được xác nhận.
5. Nếu đóng kết nối trước xác nhận học, hệ thống trả Token đang giữ về số dư khả dụng. Đóng popup hoặc đề nghị sửa nội dung chỉ đưa người dùng về chat.
6. Khi người nhận xác nhận học, hệ thống dùng 1 Token đang giữ, ghi nhận lớp **Đang dạy** và mở quyền chia sẻ liên hệ, ảnh, file, tài liệu trong đúng cuộc chat đó. Bộ lọc liên hệ được gỡ cho cặp đã xác nhận. Mỗi lần xác nhận hợp lệ chỉ được ghi nhận một lần dù người dùng bấm lại hoặc mạng gửi lại yêu cầu.

**Kênh chat bắt buộc** — Socket.IO qua WebSocket cho gửi, nhận tin và đồng bộ thay đổi sau khi ghi thành công. Bỏ vòng gọi 2,5 giây và tắt fallback long-polling ở hai đầu. REST lấy lịch sử, phân trang, khôi phục phần thiếu và tải tệp theo quyền. Chuẩn hóa và lọc cả đề xuất trước xác nhận. Không OCR chat. Xem [quy tắc truyền và thử lại](modules/connections.md).

### UC3. Tìm kiếm

Tìm gia sư theo tên, khu vực, môn, lớp 1–12, ngoại ngữ, chứng chỉ, mức phí mỗi buổi và khoảng cách khi có vị trí. Bộ lọc môn, trình độ và giá phải cùng khớp một dòng học phí của gia sư. Ví dụ, gia sư dạy Toán lớp 9 giá 200.000đ và lớp 12 giá 350.000đ sẽ không xuất hiện khi lọc Toán lớp 12 dưới 250.000đ.

Mỗi thẻ hiển thị ảnh, tên, chuyên môn, khu vực tương đối, giá phù hợp, trạng thái xác minh và đánh giá nếu có. Kết quả áp dụng quyền hiển thị từ UC8 và mức ưu tiên từ UC10. Khi chưa có đánh giá, hiển thị **Chưa có đánh giá**. Khi kết quả trống, cho phép bỏ từng bộ lọc.

Dùng X theo UC10.4 trên toàn bộ ứng viên khớp. Hiển thị cách sắp xếp và tùy chọn ưu tiên gần.

### UC4. Thanh toán

Gia sư chọn gói **300.000 đồng = 2 Token**. Hệ thống tạo mã giao dịch và mã VietQR kèm số tiền, nội dung chuyển khoản và trạng thái thanh toán. Chỉ cộng 2 Token sau khi giao dịch được xác nhận thành công. Một giao dịch chỉ được cộng một lần. Nếu đang chờ đối soát, gia sư có thể tra cứu bằng mã giao dịch.

**Bổ sung kiểm thử 26/12/2026:** ngoài production, `PAYMENT_SANDBOX=true` cho phép gia sư đã xác minh tạo đơn VietQR mẫu và bấm **Đã thanh toán** để mô phỏng giao dịch thành công. Máy chủ xác nhận, cộng 2 Token qua sổ UC5, ghi audit và thông báo cho Admin có quyền Token trong cùng transaction. Đơn sandbox được đánh dấu riêng, không dùng để ghi nhận chuyển khoản ngân hàng thật. Production từ chối bật sandbox. Luồng đối soát thủ công vẫn áp dụng cho đơn thông thường; PayOS chưa thuộc phạm vi. Mua Token không thay thế bước đồng ý trao đổi và giữ 1 Token của UC2.

Thông báo trong ứng dụng được gom vào biểu tượng chuông cho từng tài khoản và vai trò, sắp xếp theo thời gian mới nhất, có số chưa đọc và đánh dấu đã đọc. Realtime phát sau commit; lịch đồng bộ trình duyệt mỗi 30 giây khi trang đang hiển thị và khi quay lại trang lấy bù sự kiện bị bỏ lỡ. Không dùng lịch này để tải tin nhắn chat.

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
- Nếu phụ huynh chủ động kết thúc, popup yêu cầu hoàn thành biểu mẫu UC10.6, gồm cả lựa chọn chưa đủ cơ sở. Nếu gia sư chủ động kết thúc, popup yêu cầu lý do và hệ thống gửi yêu cầu đánh giá cuối riêng cho phụ huynh. Phụ huynh có thể trả lời sau.
- Nếu cả hai cùng kết thúc, hệ thống chỉ ghi nhận một lần chuyển trạng thái. Yêu cầu bồi hoàn được xét riêng theo UC10.

### UC7. Quản lý bài đăng

UI 27/12: Bảng tin và Bài của tôi là hai mục điều hướng cấp cao. Soạn bài tại `/posts/new`; quản lý tại `/posts/mine`, sửa/xem qua mã bài. Form ba nhóm, nhãn theo vai trò, ảnh tùy chọn và ngân sách/học phí thỏa thuận; chủ bài có thể xóa mềm bản nháp. Bảng tin có ba tab công khai, bộ lọc thu gọn, thẻ ngang và trạng thái yêu cầu. Giữ dữ liệu lịch cũ; nếu thiếu giờ, hiển thị chưa cập nhật giờ.

Phụ huynh đăng nhu cầu tìm gia sư. Gia sư đăng bài giới thiệu hoặc ưu đãi học phí. Bài đăng gồm tiêu đề, nội dung, môn, trình độ, khu vực tương đối, khung giờ và ngân sách hoặc mức phí mỗi buổi. Chủ bài có thể xem trước, sửa và đóng bài khi đã tìm được người phù hợp.

**Thống nhất 27/12/2026:** chỉ có một Bảng tin tại `/posts`, dùng cùng biểu mẫu, nguồn dữ liệu và xử lý cho bài văn bản hoặc bài có ảnh. Ảnh là tùy chọn; hỗ trợ lưu nháp, tìm từ khóa, lọc môn, trình độ, khu vực, học phí và quản lý Bài của tôi. Bỏ màn hình và bộ xử lý bài đăng nhanh. `/posts/feed` chuyển hướng về `/posts` và giữ tham số lọc. Bài cũ giữ mã bài, nội dung, phiên bản, mốc công khai và lịch sử kết nối khi chuyển sang định dạng chung.

Bảng tin công khai chặn thông tin liên hệ trong văn bản và dùng OCR kiểm tra chữ trong ảnh bài đăng. Quy tắc này áp dụng cho bài đăng công khai. Chat trước xác nhận học chỉ nhận văn bản theo UC2. Nút **Gửi yêu cầu trao đổi** trên bài mở đúng luồng kết nối với tác giả.

Bài giới thiệu gia sư áp dụng F trong UC10.4 và hiển thị sao của tác giả. Chỉ bài thuộc chính tài khoản đủ quyền mới được đề xuất.

Bảng tin lấy bài thực từ UC7. Từ bài còn mở, người đã đủ quyền gửi yêu cầu tới đúng chủ bài qua UC2. Không bắt nhập mã phụ huynh. Nếu bài đã đóng trong lúc xem, từ chối tạo yêu cầu mới và cập nhật thẻ bài.

### UC8. Quản lý bảo mật và xác minh

- Nháp → Chờ duyệt → Đã xác minh, Cần bổ sung hoặc Từ chối. Mức 1 chỉ xác nhận đã nộp đủ bộ bắt buộc. Mức 2 cần admin duyệt từng mục và kết luận toàn bộ phiên bản hiện hành. Nộp lại tạo phiên bản mới. Chứng chỉ bổ sung chờ duyệt độc lập.
- Trước khi duyệt, gia sư chỉ xem nội dung công khai, sửa hồ sơ, xem lý do và liên hệ hỗ trợ. Không xuất hiện trong tìm kiếm, đăng quảng cáo, mua Token hoặc tạo/nhận kết nối mới. API và socket kiểm tra cùng quyền. Vai trò phụ huynh hợp lệ trên cùng tài khoản vẫn hoạt động nếu tài khoản không bị khóa. Hướng xử lý hồ sơ cũ xem [UC8](modules/security.md).


- Admin kiểm tra từng tài liệu, ghi rõ lý do khi yêu cầu bổ sung hoặc từ chối. Gia sư xem mục cần sửa, nộp lại và theo dõi kết quả. Trạng thái từng tài liệu và quyết định duyệt toàn hồ sơ được lưu riêng.
- Hệ thống kiểm tra quyền phía máy chủ với hồ sơ, tài liệu, chat, giao dịch và khiếu nại. Chỉ người tham gia được xem cuộc trò chuyện của mình. Admin xem bằng chứng theo phạm vi vụ việc và quyền được cấp.
- Thông tin liên hệ và địa chỉ chi tiết chỉ được chia sẻ trong kết nối đã xác nhận theo lựa chọn của chủ dữ liệu. Giấy tờ gốc luôn nằm trong khu vực xác minh riêng.
- Mỗi Token đang giữ chỉ thuộc một kết nối. Hai yêu cầu đồng thời cùng dùng Token cuối chỉ được mở tối đa một chat mới. Khi gia sư hết Token khả dụng, các cuộc chat đã mở vẫn sử dụng được.

### UC9. Quản lý hỗ trợ

Trung tâm hỗ trợ có mục cho phụ huynh và gia sư, tìm kiếm câu hỏi thường gặp và các kênh chat, điện thoại, email. Nội dung gồm đăng ký, xác minh, kết nối, mua Token, xử lý giao dịch, đánh giá và khiếu nại. Người dùng có thể chuyển từ hướng dẫn sang biểu mẫu hỗ trợ hoặc mở vụ việc tại UC10.

### UC10. Đánh giá, phản ánh và khiếu nại

- **Đánh giá định kỳ.** Đề xuất gửi thông báo cho phụ huynh sau mỗi 30 ngày kể từ ngày xác nhận học khi lớp còn Đang dạy. Nếu bỏ qua, tiếp tục nhắc ở kỳ sau. Chỉ đánh giá đã gửi được tính điểm.
- **Đánh giá cuối.** Ghi nhận theo UC6 và gắn với giao dịch xác nhận lớp. Hiển thị đánh giá sao và nhận xét đủ điều kiện chia sẻ theo UC10.6 trên hồ sơ gia sư. Lý do kết thúc và bằng chứng khiếu nại được lưu riêng.
- **Phản ánh theo tài khoản.** Mỗi bên có thể chọn tài khoản liên quan, kết nối, lý do, mô tả và đính kèm bằng chứng. Bên được phản ánh có quyền giải trình. Admin kiểm tra, kết luận và thông báo kết quả.
- **Bồi hoàn.** Sau xác nhận học, yêu cầu bồi hoàn cần xác nhận của cả hai bên, bằng chứng phù hợp và quyết định duyệt của admin. Hệ thống hoàn đúng 1 Token cho gia sư, tối đa một lần cho mỗi giao dịch. Việc một bên xác nhận nghỉ có hiệu lực độc lập với hồ sơ bồi hoàn.

#### UC10.1 · Điểm sao và ưu tiên hiển thị · v2 kế thừa công thức v1

Các hệ số là đề xuất để nhóm duyệt qua kiểm thử. Quy định khóa từ vụ có căn cứ thứ tư kế thừa UC10. Mỗi tài khoản có điểm riêng cho vai trò gia sư. Tài khoản phụ huynh vi phạm vẫn được xử lý theo UC8 và UC10, không lấy điểm gia sư để xếp bài tìm người dạy.

| Chỉ số | Công thức | Người xem |
|---|---|---|
| Sao phụ huynh R | Tổng sao S / số phụ huynh có phiếu hợp lệ N | Công khai R với một chữ số thập phân và N |
| Tỷ lệ đánh giá tốt | 100 × G/N, G là số phiếu từ 4,0 sao trở lên | Công khai trên trang chi tiết, kèm G/N |
| Ưu tiên P | 0–100 theo công thức dưới đây | Gia sư và admin xem thành phần, lịch sử thay đổi, ngày hết phạt. P/20 là quy đổi nội bộ thang 5 |

Chỉ phụ huynh có giao dịch xác nhận học hợp lệ mới được chấm 1–5 sao nguyên trên từng tiêu chí theo UC10.6, mỗi 30 ngày một phiếu và một phiếu cuối khi nghỉ. Mỗi cặp tài khoản đóng góp **một phiếu** cho R, G và P. Lấy phiếu có điểm hợp lệ mới nhất theo đợt học và kỳ đánh giá, phiếu cuối ưu tiên trong cùng đợt. Phiếu cũ gửi muộn không đè kỳ mới. Khi gỡ phiếu gian lận, quay về phiếu hợp lệ gần nhất. Lưu lịch sử. Bồi hoàn Token không tự xóa đánh giá có thật. Bỏ qua lời mời không phát sinh phiếu. Khi N = 0, công khai “Gia sư chưa có đánh giá”, R và tỷ lệ tốt là null.

#### UC10.2 · Công thức và mức cộng

~~~text
Q = (S + 5 × 4) / (N + 5)
B = 6 × min(H/12, 1) + 4 × min(G/10, 1)
  + 3 × min(M/12, 1) + 2 × min(T/20, 1)
P = max(0, min(100, 17 × Q + B − D))
~~~

Q là trung bình có trọng số với mốc nền 4/5 và trọng lượng tương đương 5 phiếu. Giá trị nền chỉ dùng xếp hạng, tuyệt đối không sinh đánh giá giả. Gia sư mới có điểm nền 68. Một phiếu 5 sao cho Q = 4,167. Q tiến gần R khi N lớn. Phần chất lượng tối đa 85 điểm và phần gắn bó B tối đa 15. Chỉ làm tròn khi trình bày, so ngưỡng bằng giá trị đầy đủ.

| Biến | Điều kiện | Cộng trên thang 100 |
|---|---|---:|
| H | Số tài khoản phụ huynh khác nhau từng xác nhận học. Loại giao dịch đã bồi hoàn hoặc gian lận. Cặp còn giao dịch hợp lệ tính một lần | +0,5 mỗi người, tối đa 6 |
| G | Số phụ huynh có phiếu đại diện từ 4,0 sao trở lên. Giới hạn vì sao cũng tham gia Q | +0,4 mỗi người, tối đa 4 |
| M | Số tháng lịch khác nhau theo giờ Việt Nam có xác nhận học hợp lệ mới hoặc nhận đánh giá hợp lệ. Loại tháng mất toàn bộ sự kiện hợp lệ | +0,25 mỗi tháng hoạt động, tối đa 3 |
| T | Tổng Token mua thành công đã đối soát trừ lượt mua bị đảo. Không tính giữ, dùng, tặng hoặc bồi hoàn như lượt mua mới | +0,1 mỗi Token, tối đa 2 |

Một gói 2 Token cộng 0,2 điểm. Từ 10 gói trở lên phần này vẫn tối đa 2 điểm. Phần “Cách sắp xếp” công khai việc lịch sử mua Token đóng góp tối đa 2/100. Số dư và lịch sử mua riêng tư. Một gia sư có thể mua nhiều gói mà chưa dạy phụ huynh nào.

#### UC10.3 · Mức trừ và phục hồi

Một điểm ưu tiên bằng một điểm phần trăm trên thang 100, tương đương 0,05 trên thang ưu tiên 5. Các khoản trừ cộng trực tiếp. Mức thay đổi sao công khai do mua Token hoặc kỷ luật bằng 0%. Chỉ phiếu phụ huynh quyết định R.

| Mức admin kết luận | Ví dụ có bằng chứng | Trừ điểm | Quy đổi /5 | Hiệu lực |
|---|---|---:|---:|---|
| Nhẹ | Đi muộn hoặc đổi lịch gây ảnh hưởng mà không báo theo thỏa thuận | 5 | 0,25 | 30 ngày |
| Vừa | Bỏ hẹn, dừng dạy trái thỏa thuận, cố tình lách kiểm soát liên hệ | 10 | 0,50 | 60 ngày |
| Nặng | Giả hồ sơ, thao túng đánh giá hoặc gian lận bồi hoàn | 20 | 1,00 | 90 ngày và xét hạn chế quyền UC8 |

- Mỗi sự việc có một mã gốc, nhiều phản ánh cùng vụ chỉ tính mức cao nhất. D bắt đầu bằng tổng phạt còn hiệu lực. Tính từ lúc quyết định có hiệu lực đến trước thời điểm cộng đủ số ngày. Sửa mức giữ mốc gốc. Vụ chờ xét, bị bác, lỗi regex tự động, nghỉ tự nguyện hoặc riêng việc được bồi hoàn đều trừ 0.
- Trong 90 ngày gần nhất, đếm K vụ dừng dạy trái thỏa thuận do lỗi gia sư được xác nhận. Vụ đầu chịu mức cơ bản. Vụ thứ hai cộng thêm 5 điểm phạt, từ vụ thứ ba cộng thêm 10 điểm phạt tổng cộng. Công thức phụ trội D là 0 nếu K < 2, 5 nếu K = 2, 10 nếu K ≥ 3. Hết 90 ngày từng vụ ra khỏi K. Hai vụ vừa trong 60 ngày trừ 25 điểm. Mỗi vụ chỉ tính một lần trong K.
- Gia sư có **4 vụ riêng biệt được xác nhận** trong lịch sử bị khóa theo UC8. Hết hạn phạt điểm không xóa số vụ. Khi admin đảo quyết định, loại vụ khỏi D, K và bộ đếm khóa. Gỡ riêng lý do khóa này khi dưới ngưỡng, giữ các lý do độc lập. Khóa luôn ưu tiên hơn điểm.
- Admin theo dõi tỷ lệ cặp bị phản ánh có căn cứ trong 90 ngày trên tổng số cặp có lớp hoạt động hoặc có kết luận trong kỳ. Mẫu số 0 hiển thị chưa có dữ liệu. V1 dùng mức độ và số vụ trong D để tránh trừ lặp tỷ lệ này.

#### UC10.4 · Mức ưu tiên từng kênh

Lọc quyền UC8 trước. Gia sư phải được xác minh, tài khoản hoạt động và được phép hiển thị tại kênh đó. Bài phải công khai và qua kiểm duyệt. Hết Token khả dụng vẫn có thể xem hồ sơ, kiểm tra khả năng mở chat tại UC2.

| P | Ưu tiên quy đổi /5 | Trang chủ | Phần điểm trong bài gia sư | Phần điểm trong tìm kiếm |
|---|---|---|---|---|
| 90–100 | 4,50–5 | Nổi bật A | 54–60 | 27–30 |
| 80 đến dưới 90 | 4,00 đến dưới 4,50 | Nổi bật B | 48 đến dưới 54 | 24 đến dưới 27 |
| 70 đến dưới 80 | 3,50 đến dưới 4,00 | Đề xuất C | 42 đến dưới 48 | 21 đến dưới 24 |
| 60 đến dưới 70 | 3,00 đến dưới 3,50 | Khám phá D nếu đủ điều kiện mới | 36 đến dưới 42 | 18 đến dưới 21 |
| Dưới 60 | Dưới 3,00 | Ngoài khu nổi bật | Dưới 36 | Dưới 18 |

Mức này mô tả trọng số xếp thứ tự. Không cộng thưởng nhóm lần thứ hai và không cam kết tỷ lệ lượt xem.

- **Trang chủ UC1** — lọc nhu cầu đã chọn nếu có. Tối đa 10 hồ sơ riêng biệt. Chọn 9 hồ sơ P ≥ 70 theo P giảm dần. Dành 1 vị trí cho người có N < 3, P ≥ 60, D = 0 chưa được chọn. Luân phiên theo ngày Việt Nam bằng cách xếp ID tăng và dịch điểm bắt đầu theo số ngày từ 01/01/2026 modulo số ứng viên mới. Nếu thiếu ứng viên mới, lấy tiếp nhóm chính. Nếu thiếu nhóm chính, rút gọn. Khi bằng P ưu tiên N cao hơn rồi ID tăng.
- **Bảng tin UC7** — điểm bài gia sư F = 0,60 × P + 0,40 × L. L = 100 × max(0, 1 − tuổi bài theo giờ / 168). Tuổi tính từ lần công khai đầu, sửa bài không làm mới tuổi. Tối đa một bài mỗi gia sư trong 10 bài đầu của nhóm, chọn bài có điểm cao nhất. Hòa điểm ưu tiên bài mới hơn rồi ID tăng. Bài tìm gia sư của phụ huynh qua kiểm duyệt theo UC10.7 rồi xếp riêng theo thời gian giảm dần. Tab tổng hợp luân phiên một bài nhu cầu và một bài gia sư, bù từ nhóm còn bài.
- **Tìm kiếm UC3** — lọc cứng tên, môn, lớp, giá, khu vực hoặc bán kính theo yêu cầu. X = 0,70 × A + 0,30 × P. Khi bật ưu tiên gần và có tọa độ hai phía, A = 100 × max(0, 1 − khoảng cách km / bán kính tham chiếu), mặc định 10 km hoặc bán kính dương đã chọn. Nếu thiếu vị trí người tìm hoặc tắt ưu tiên gần, A = 100 cho mọi kết quả phù hợp. Nếu chỉ gia sư thiếu tọa độ khi ưu tiên gần, đưa xuống nhóm chưa rõ khoảng cách và xếp theo P, loại khỏi lọc bán kính bắt buộc. Hòa X ưu tiên P cao hơn rồi ID tăng. Khi chọn giá hoặc gần nhất, dùng tiêu chí đó trước, P phân xử hòa.
- **Ảnh hưởng tối đa của Token** — 2 điểm trang chủ, 1,2 điểm bài đăng, 0,6 điểm tìm kiếm. Ngưỡng nhóm có thể thay đổi khi qua ranh giới.

#### UC10.5 · Ví dụ nghiệm thu

Gia sư có 8 phiếu 5 sao, 2 phiếu 4 sao, H = 12, G = 10, M = 8, T = 20. R = 4,8/5, tỷ lệ tốt 100%, Q = 68/15. P = 91,07 khi chưa có phạt. Bài đăng 42 giờ có L = 75 nên F = 84,64. Khi A = 80 thì X = 83,32. Một vụ mức vừa làm P xuống 81,07, F xuống 78,64 và X xuống 80,32 nếu giữ nguyên yếu tố khác. Hồ sơ chuyển A → B, phụ huynh vẫn thấy 4,8/5. Hết 60 ngày khôi phục 10 điểm nếu dữ liệu khác giữ nguyên.

#### UC10.6 · Phiếu đánh giá có cấu trúc (đề xuất v2)

Áp dụng cho popup định kỳ và khi kết thúc tại UC6. Đầu phiếu ghi tên gia sư, môn, kỳ và loại đánh giá. Mỗi hàng có tiêu đề, câu hỏi, 5 nút sao, điểm x/5 và “Chưa đủ cơ sở đánh giá”. Khởi tạo trống. Mỗi tiêu chí có trọng số 20% khi chấm đủ.

| Mã cố định | Tiêu chí | Câu hỏi dành cho phụ huynh |
|---|---|---|
| clarity | Khả năng truyền đạt | Khi học sinh chưa hiểu, gia sư có giải thích lại theo cách dễ hiểu hơn không? |
| preparation | Chuẩn bị và tổ chức | Buổi học có mục tiêu, nội dung và tài liệu phù hợp không? |
| commitment | Trách nhiệm và giao tiếp | Gia sư có giữ đúng cam kết và chủ động báo khi có thay đổi không? |
| support | Hỗ trợ học sinh | Gia sư có kiên nhẫn, tôn trọng và khuyến khích học sinh đặt câu hỏi không? |
| progress | Tiến độ học tập | So với mục tiêu ban đầu, học sinh đã tiến bộ đến mức nào? |

**Thang đo** — 1 rất chưa đạt, 2 cần cải thiện nhiều, 3 đạt yêu cầu, 4 tốt, 5 rất tốt. Hướng dẫn người chấm dựa trên điều đã quan sát, nhất là khi mới bắt đầu học. Các lựa chọn hỗ trợ bàn phím và có nhãn đọc màn hình.

1. Yêu cầu phản hồi cả 5 dòng bằng sao hoặc lựa chọn chưa đủ cơ sở. Thiếu câu trả lời khác với chủ động chọn chưa đủ cơ sở. Từ 3 dòng có sao trở lên, điểm phiếu r = tổng sao / số dòng có sao. Khi có 3 hoặc 4 dòng, các dòng đã chấm chia đều 100%. Không suy sao từ nhận xét, lựa chọn Khác, thái độ phản hồi hay số chữ.
2. Với dưới 3 dòng có sao, cho phép gửi phản hồi định tính và hoàn thành popup nghỉ. Ghi trạng thái FEEDBACK_ONLY, không tính vào S, N, G, M và không thay phiếu đại diện cũ. Giao dịch kết nối vẫn có thể đóng góp M theo UC10.2. Hủy trước buổi đầu có lựa chọn “Chưa diễn ra buổi học” để đánh dấu cả 5 dòng chưa quan sát.
3. Nhận xét theo gợi ý “Điều gia sư làm tốt”, “Điều cần cải thiện” và “Khác”. Định kỳ có thể bỏ qua nhận xét. Khi phụ huynh kết thúc, yêu cầu phản hồi bằng một nhận xét hoặc lý do chưa thể đánh giá. Lý do nghỉ riêng tư. Nhận xét công khai cần được người viết chọn chia sẻ và qua kiểm duyệt. Góp ý Khác về tiêu chí chuyển admin xem xét khi sửa biểu mẫu phiên bản sau.
4. Lấy một phiếu có điểm đại diện mỗi cặp theo UC10.1. S = tổng r của N cặp. G đếm r ≥ 4 bằng giá trị gốc. Với năm trọng số bằng nhau, có thể lưu số nguyên u = 60 × r, tính G bằng u ≥ 240 và S = tổng u / 60. Chỉ làm tròn khi xuất giao diện. Mỗi cặp có trọng số ngang nhau dù chấm 3 hay 5 dòng.
5. Hồ sơ công khai chỉ hiện R trên thang 5 sao với một chữ số thập phân và N lượt đánh giá hợp lệ theo UC10.1. Khi N = 0 chỉ hiện “Gia sư chưa có đánh giá”. API công khai loại điểm thành phần, trọng số, tỷ lệ tốt và Ranking. Giữ dữ liệu chi tiết cho xử lý nội bộ, thống kê và quản trị. Chỉ hiện nhận xét có điểm hợp lệ, được chọn chia sẻ, đã duyệt, chưa gỡ và không chứa thông tin liên hệ. Che tên phụ huynh (Nguyễn T***), hiện sao của phiếu, nội dung và thời gian, mới nhất trước. Hiện tối đa ba nhận xét mỗi lần, có nút “Xem thêm” khi còn dữ liệu. Không có nhận xét thì chỉ hiện R và N nếu N > 0.
6. Ví dụ A chấm 5, 4, 5, 4, 3 nên r = 4,2. B chấm 4, 4, 3, chưa rõ, chưa rõ nên r = 11/3. R = 3,9333… hiển thị 3,9/5, N = 2, G = 1, tỷ lệ tốt 50%, Q = 3,9810. Nếu cả năm mục trong ảnh đều 4, phiếu được 4,0/5.

#### UC10.7 · Danh mục tố cáo và bằng chứng

Mở từ kết nối, lớp, bài đăng hoặc hồ sơ có liên quan. Máy chủ xác định vai trò người gửi và người bị phản ánh theo ngữ cảnh gốc. Trên form chọn một lý do chính, có thể thêm lý do phụ. Mỗi mục cần thời điểm, mô tả và ít nhất một bằng chứng phù hợp trong dòng tương ứng. Cho chọn tin nhắn của chính cuộc trao đổi hoặc tệp riêng đã che dữ liệu thừa. Một bằng chứng được tham chiếu ở nhiều mục khi liên quan. Admin kiểm tra tính phù hợp, có thể yêu cầu bổ sung. Chứng cứ tố cáo đi qua kênh riêng kể cả khi chat đang khóa file.

**Phụ huynh phản ánh gia sư** — trừ vào P theo UC10.3 sau kết luận.

| Mã | Nhóm và hành vi | Bằng chứng phù hợp | Trừ cơ bản / thời hạn |
|---|---|---|---|
| T01 | Lịch hẹn · đến muộn, thay đổi không báo | Thỏa thuận giờ và tin nhắn hoặc dấu thời gian thực tế | 5 / 30 ngày |
| T02 | Cam kết · bỏ hẹn, tự ý nghỉ trái thỏa thuận | Lịch đã chốt và trao đổi xác nhận bỏ hẹn hoặc dừng | 10 / 60 ngày |
| T03 | Nội dung · dạy sai phạm vi đã thống nhất | Đề xuất đã xác nhận và tài liệu hoặc trao đổi thể hiện sai lệch | 10 / 60 ngày |
| T04 | Liên hệ · cố tình lách kiểm soát trước xác nhận | Mã tin nhắn, bài đăng hoặc nhật ký có ngữ cảnh | 10 / 60 ngày |
| T05 | Hồ sơ · giả mạo trình độ, danh tính | Hồ sơ đã công bố và căn cứ để admin đối chiếu tài liệu gốc | 20 / 90 ngày |
| T06 | Ứng xử · quấy rối, đe dọa, tiết lộ dữ liệu | Đoạn trao đổi hoặc nội dung bị phát tán đã che thông tin trẻ em | 20 / 90 ngày |
| T07 | Gian lận · thao túng đánh giá, Token hoặc bồi hoàn | Mã giao dịch và trao đổi hoặc lịch sử đối soát liên quan | 20 / 90 ngày |

**Gia sư phản ánh phụ huynh** — đề xuất dùng chỉ số tuân thủ riêng C = max(0, 100 − tổng điểm phạt phụ huynh còn hiệu lực). Chỉ chủ tài khoản và admin xem C. Khi C < 80, bài nhu cầu mới cần admin duyệt trước khi xuất hiện. Từ 80 trở lên quay lại quy trình thông thường. Bài đang chờ vẫn được xét. Chỉ số này độc lập với P khi cùng tài khoản có hai vai trò. V1 chỉ quy định ngưỡng khóa bốn vụ cho gia sư.

| Mã | Nhóm và hành vi | Bằng chứng phù hợp | Trừ C / thời hạn |
|---|---|---|---|
| P01 | Lịch hẹn · đổi sát giờ trái cam kết | Lịch và thời điểm báo đổi | 5 / 30 ngày |
| P02 | Cam kết · bỏ hẹn hoặc cung cấp nhu cầu sai có chủ ý | Bài đăng hoặc đề xuất và trao đổi liên quan | 10 / 60 ngày |
| P03 | Học phí · vi phạm thỏa thuận thanh toán trực tiếp | Thỏa thuận, căn cứ đã dạy và trao đổi đối soát đã che dữ liệu ngân hàng | 10 / 60 ngày |
| P04 | Liên hệ · cố tình lách kiểm soát | Tin nhắn hoặc nhật ký có ngữ cảnh | 10 / 60 ngày |
| P05 | Ứng xử · quấy rối, đe dọa hoặc tiết lộ dữ liệu | Tin nhắn, hình ảnh liên quan đã che thông tin riêng | 20 / 90 ngày |
| P06 | Gian lận · ép đánh giá, giả bằng chứng, thông đồng hoàn Token | Lịch sử trao đổi và mã vụ việc hoặc giao dịch | 20 / 90 ngày |

P03 chỉ xét hành vi trên nền tảng. Việc đối soát và thanh toán học phí do hai bên thực hiện. Điểm thấp, tiến bộ chậm hoặc khác biệt phương pháp tự thân chỉ là phản hồi. Chỉ quyết định có bằng chứng về hành vi vi phạm mới sinh phạt. Nếu gia sư chưa từng dạy, vẫn cho phép tố cáo hành vi ở hồ sơ hoặc chat mà không cần tạo phiếu sao.

#### UC10.8 · Màn hình admin và quyết định

- Hai tab theo đối tượng bị phản ánh, mỗi tab có cụm lịch hẹn, cam kết, ứng xử, gian lận và các nhóm tương ứng trong bảng. Lọc theo mã lý do, trạng thái, thời gian, người phụ trách, tài khoản, mã kết nối. Hiện số vụ riêng biệt, vụ chờ bổ sung và số đã xác nhận. Thống kê theo lý do chính để tổng không bị trùng. Có bộ lọc riêng tìm cả lý do phụ.
- Trang chi tiết đặt từng cáo buộc cạnh bằng chứng, giải trình và lựa chọn kết luận. Tách ghi chú nội bộ khỏi kết luận gửi người dùng. Hiện trước đối tượng chịu phạt, mức cũ/mới, ngày hết hạn, K, D hoặc C, điều kiện khóa và bồi hoàn. Ghi người quyết định, thời gian và phiên bản.
- Tiếp nhận → đang xét → chờ bổ sung nếu cần → kết luận từng mục → thực thi → hoàn thành. Kết luận gồm có căn cứ, bị bác, thiếu căn cứ hoặc trùng vụ. Chỉ mục có căn cứ sau quyết định chính thức mới có hiệu lực. Hoàn thành đơn bị bác trừ 0. Bồi hoàn vẫn cần đủ điều kiện UC10. Kết luận và thực thi có khóa chống lặp. Gửi lại, mở lại để xem hoặc retry không tạo thêm phạt.
- Gộp cùng sự việc, cùng người chịu trách nhiệm và cùng vai trò vào một incidentId. Lưu tất cả lý do, áp mức cơ bản cao nhất được xác nhận cho vụ đó. Hai hành vi độc lập có hai incidentId. Chỉ T02 có hành vi dừng dạy trái thỏa thuận được đánh dấu tính K. Ví dụ cùng vụ T01 và T02 được xác nhận lần đầu trừ 10, K = 1 nếu dừng dạy trái thỏa thuận. Quy đổi 10/100 thành 0,5/5 nội bộ, R giữ nguyên. Khi lật một mục, tính lại từ các mục còn hiệu lực theo mốc quyết định gốc.
- **Khác** có ở cả hai vai trò. Yêu cầu mô tả và chứng cứ. Mặc định chưa có mức phạt. Admin có thể gán về mã hiện hữu, bác, yêu cầu bổ sung hoặc tạo đề xuất mã mới. Mã mới cần vai trò, nhóm, mô tả hành vi, bằng chứng tối thiểu, mức chuẩn 5/10/20 và ngày hiệu lực. Khi cần tỷ lệ mới, người có quyền quản lý chính sách duyệt phiên bản riêng trước khi dùng. Không nhập tùy ý phần trăm vào vụ việc. Chính sách mới áp dụng cho sự việc từ ngày hiệu lực. Nếu vụ cũ không có điều khoản phù hợp tại thời điểm xảy ra, lưu phản hồi với mức 0, không tính vào ngưỡng khóa.
- Nếu quyết định sai, ghi phiên bản đảo, tính lại quyền và điểm từ nguồn, đóng đúng lý do hạn chế và thông báo kết quả. Tránh đưa bằng chứng vào đánh giá công


## 3. Đặc tả giao diện

### 3.1. Nhận diện và bố cục

Kế thừa logo EC+, tên Educonnect+, slogan và bố cục của [trang chủ](https://educonect-plus.vercel.app/). Theo mẫu thiết kế gốc, dùng navy `#132B58` cho tiêu đề, teal `#008C95` để nhấn, vàng `#FFD34D` cho hành động chính, nền `#F4F7FC`, viền `#DDE6F4` và đỏ `#B42318` cho cảnh báo. Thẻ nền trắng bo góc. Mỗi trạng thái có nhãn chữ.

Trang công khai có header, khối giới thiệu hai cột, ô tìm môn và khu vực, danh mục môn, hồ sơ nổi bật, quy trình ba bước và hai lối đăng ký. Nội dung ba bước là **Tìm người phù hợp → Đồng ý trao đổi → Xác nhận học**. Hai nút đăng ký chọn sẵn vai trò tương ứng.

**Loại bỏ demo trên mọi đường chạy của người dùng.** Bỏ /demo, Playground, lối tắt đăng nhập, đổi nhân vật giả, nút dựng tình huống, cộng Token hoặc giả lập duyệt, dữ liệu mẫu ở hero, thẻ người dùng, tin nhắn, đánh giá, danh sách, biểu đồ và số đếm. Bỏ import, store, reducer và nguồn dự phòng giả khỏi ứng dụng. URL cũ trả trang không tìm thấy. Giữ nội dung hướng dẫn, logo và danh mục cấu hình hợp lệ. Không tự xóa bản ghi MongoDB. Tách fixture vào kiểm thử cô lập.

Mỗi khối có trạng thái tải, thành công, trống có hướng dẫn, mất quyền và lỗi có thử lại. Không có API thì thông báo chưa khả dụng. Chỉ báo lưu thành công sau phản hồi máy chủ. Tải lại và mở từ thiết bị khác phải thấy cùng dữ liệu theo quyền.

### 3.2. Client

Sau đăng nhập, trang chủ theo vai trò hiện hành. Phụ huynh vào Tìm gia sư. Gia sư vào Nhu cầu học, lọc theo môn, lớp, khu vực và ngân sách, có lối vào Giao dịch của tôi. Gia sư chưa duyệt thấy tiến độ hồ sơ và nút hoàn thiện. Loại bỏ ô tìm gia sư, carousel gia sư, CTA thuê gia sư và đăng nhu cầu khỏi mọi menu gia sư, kể cả mobile. Truy cập thẳng trang tìm gia sư ở vai trò này đưa về Nhu cầu học. Vẫn xem được hồ sơ của chính mình. Khi đổi vai trò, xóa trạng thái riêng, rời phòng cũ, tải lại menu, dữ liệu và quyền.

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

Xem [đặc tả Admin](modules/admin.md) cho CRUD hai nhóm người dùng, hai loại bài, biểu đồ tháng, cấu hình tố cáo và bồi hoàn. Tách /admin/* khỏi toàn bộ layout Client. Admin dùng điều hướng riêng, sidebar cố định trên desktop, thanh tìm kiếm theo mã và bộ lọc thời gian. Các chỉ số trên dashboard mở danh sách đã lọc tương ứng. Menu chỉ hiển thị chức năng được cấp quyền.

| Màn hình | Dữ liệu và thao tác chính |
|---|---|
| Dashboard | Tài khoản mới theo vai trò, hồ sơ chờ duyệt, khiếu nại đang mở, giao dịch chờ đối soát, kết nối thành công, lớp đang dạy và đã nghỉ, doanh thu bán Token, Token đã bồi hoàn |
| Tài khoản | Thêm, sửa, xóa theo vai trò, khôi phục. Tìm theo mã, tên, email, vai trò, trạng thái. Xem lịch sử vi phạm, hạn chế quyền, khóa hoặc mở theo quyền và ghi lý do |
| Duyệt hồ sơ gia sư | Hàng chờ theo thời điểm nộp. Mở thông tin khai báo bên cạnh giấy tờ. Đánh dấu từng tài liệu đạt, cần bổ sung hoặc từ chối. Ghi kết luận toàn hồ sơ |
| Kết nối | Tra theo cặp, bài đăng, thời điểm, trạng thái chat, giao dịch lớp và lịch sử Token liên quan |
| Bài đăng | Thêm, sửa, xóa và duyệt cả hai loại bài. Lọc bài bị báo cáo hoặc nghi có liên hệ, xem nội dung, ẩn hoặc khôi phục kèm lý do |
| Thanh toán và Token | Đối soát mã thanh toán, số tiền, trạng thái và lịch sử cộng, giữ, trả, dùng, bồi hoàn. Mở vụ việc gốc khi có điều chỉnh |
| Khiếu nại | Mã vụ việc, người gửi, tài khoản bị phản ánh, bằng chứng, giải trình, xác nhận hai phía, người phụ trách, quyết định và trạng thái thực thi |
| Đánh giá và uy tín | Xem R, G/N, P, thành phần, phiên bản công thức, lịch sử và lý do giảm đề xuất, số vi phạm đã xác nhận và tài khoản bị ảnh hưởng |
| Hỗ trợ | Quản lý FAQ, phân công yêu cầu, trả lời và đánh dấu hoàn thành |
| Nhật ký và cấu hình | Lưu người thao tác, thời điểm, lý do và thay đổi. Quản lý chính sách đã được nhóm phê duyệt |

**Quy trình hoàn thành hồ sơ.** Admin nhận xử lý, kiểm tra từng giấy tờ, ghi kết luận và gửi kết quả. Hồ sơ thiếu giấy tờ chuyển sang **Cần bổ sung**. Chỉ hiển thị **Đã xác minh** sau quyết định duyệt cuối.

**Quy trình hoàn thành khiếu nại.** Tiếp nhận → Đang xử lý → Chờ bổ sung nếu cần → Có kết luận → Hoàn thành. Nếu duyệt bồi hoàn, chỉ đánh dấu hoàn thành khi lịch sử Token ghi nhận thành công. Nếu cập nhật thất bại, hiển thị **Chờ thực thi** và cho phép thử lại an toàn. Người dùng xem được kết luận và lý do liên quan đến mình.

## 4. Các điểm cần chốt trước khi triển khai chính sách

| Vấn đề | Phương án để nhóm duyệt |
|---|---|
| Một cặp đã nghỉ muốn học lại | Đề xuất dùng lại quyền liên hệ đã mua theo cặp. Cần chốt riêng trường hợp từng được hoàn Token |
| Token bị giữ khi chat bỏ dở | Hiện trả khi đóng kết nối. Chưa quy định tự đóng theo thời gian |
| Xếp hạng v2 | Duyệt 5 trọng số, ngưỡng tối thiểu 3 mục, bảng phạt, C < 80 cho phụ huynh và hệ số, thời hạn phạt, trọng số Token, ngưỡng và chu kỳ nêu tại UC10 trước khi bật trên dữ liệu thật |
| Xác nhận chuyển khoản | Cần chốt nguồn đối soát tự động hoặc quy trình admin kiểm tra giao dịch |

## 5. Tham chiếu

- [Giao diện Educonnect+](https://educonect-plus.vercel.app/) · [Bảng tin](https://educonect-plus.vercel.app/posts)
- [Preply – các bước tạo và xét duyệt hồ sơ gia sư](https://help.preply.com/en/articles/4175138-register-to-teach-on-preply)
- [TeacherOn – kết nối và sử dụng credit](https://www.teacheron.com/guide/how-it-works-teachers)
- [Gia Sư Việt – biểu mẫu nhu cầu phụ huynh](https://giasuviet.net.vn/dang-ky-tim-gia-su/)
- [Trung tâm Gia sư HCM – biểu mẫu gia sư](https://www.trungtamgiasuhcm.vn/m/dang-ky-lam-gia-su.html)

Các nền tảng tham khảo cung cấp ví dụ thiết kế biểu mẫu và luồng kết nối. Mức phí, quyền và các mốc xử lý của Educonnect+ được quy định tại các UC phía trên.

## Kế hoạch UI/UX tổng hợp · 30/12/2026

Đây là bản tổng hợp các yêu cầu đã được người dùng duyệt, bổ sung quy trình đánh giá và kháng nghị. Các điều chỉnh trong mục này thay thế mô tả giao diện/quy trình cũ nếu có khác biệt; giữ lịch sử triển khai trong các biên bản phiên.

| Phần | Kết quả cần đạt | Kiểm chứng |
|---|---|---|
| Quy chuẩn | Be Vietnam Pro; chữ 13/14/16/20/24px, độ đậm 400/500/600. Primary #14284B, chữ #1F2937, phụ #6B7280, viền #E5E7EB, nền #F7F8FA, khối trắng, lỗi #B42318. Vàng chỉ cho sao/cảnh báo. Khoảng cách 4/8/12/16/24/32px, bo góc 8px, ít bóng, không gradient/in hoa trang trí | CSS variables, desktop/mobile, tương phản/focus |
| Giảm chữ | Một tiêu đề rõ ràng, bỏ mô tả hiển nhiên/lặp; mô tả dài 2–3 dòng có Xem thêm; trợ giúp bấm được. Giữ học phí, điều kiện giữ/trừ/hoàn Token và cảnh báo quan trọng | Kiểm tra từng vùng và trạng thái |
| Header | Educonnect+ (hai chữ n). Logo kèm slogan bên dưới tên: Kết nối đúng người – Trao gửi niềm tin – Đồng hành cùng tri thức, hiển thị trên các trang Client và footer; không lặp trong hero. Desktop khoảng 64px, mobile 96px để đọc đủ slogan; menu/thông báo/avatar/tên, email và đăng xuất trong menu, mục chọn gạch chân. Sidebar Admin giữ nhãn Quản trị nội bộ | Khách/phụ huynh/gia sư/admin, bàn phím/mobile; slogan không bị ẩn ở breakpoint |
| ActionMenu | Một component React dùng chung, dấu ••• ngang. Icon/label, quyền/trạng thái do caller, disabled/loading, nhóm/divider, danger cuối menu, xác nhận thao tác ảnh hưởng lớn. Một menu mở, đóng ngoài/Escape/chọn action, trả focus, không kích hoạt card/dòng, portal chống cắt và tự đổi hướng | Menu đầu/cuối bảng, cuộn, Tab/arrow/Escape; không thêm nghiệp vụ qua menu |
| Tìm gia sư | Lọc ngang Môn/Lớp/Khu vực/Học phí/Bộ lọc khác có khoảng cách; drawer trên điện thoại; bỏ hộp Cách sắp xếp. Thẻ có ảnh hoặc chữ cái, tên/xác minh/giới thiệu/kinh nghiệm/trường/môn-lớp/khu vực/giá-thời lượng/Xem hồ sơ; không lặp môn; chưa có sao là Gia sư mới | Lọc cùng offer, cursor, thiếu ảnh, trống/lỗi/thử lại/xóa lọc |
| Hồ sơ công khai | Gia sư xem gia sư khác ở chế độ công khai, không có CTA kết nối. API không trả điện thoại/email/địa chỉ cụ thể/tệp riêng/số kết nối/giao dịch | Kiểm tra response và truy cập theo vai trò |
| Bảng tin/Bài của tôi | Cột 600–680px; người đăng/thời gian/tiêu đề/môn-lớp-khu vực-giá/mô tả ngắn. Gửi yêu cầu hoặc Mở trò chuyện là hành động chính; quản lý/báo cáo trong menu; tiêu đề mở chi tiết; giữ nút tạo bài và trạng thái | Tạo/sửa/đóng/báo cáo theo quyền cũ, không thêm mở lại/xóa chưa hỗ trợ |
| Chat/Lớp | Đang trao đổi có Đề xuất học; chỉ ghim đề xuất chờ xác nhận, giữ phí/lịch và Xác nhận/Cần sửa trực tiếp. Xác nhận xong bỏ ghim/thẻ lặp, có mốc trạng thái và Xem lớp học đúng kết nối. Kết thúc có lịch sử, giữ hội thoại. Báo cáo/đóng trong menu; quyền liên hệ/tệp và Token giữ nguyên | API/Socket.IO thật, version/proposalId, gửi lặp, giữ/dùng/trả đúng Token, mobile |
| Chuông tin nhắn | Mỗi tin văn bản/tệp hợp lệ mới tạo một thông báo Bạn có tin nhắn mới cho phía nhận đúng vai trò, kể cả đang ở trang khác hoặc ngoại tuyến. Chuông cập nhật realtime khi online, bấm mở đúng hội thoại và đánh dấu thông báo đã đọc. Retry cùng tin không tạo thêm thông báo; không đưa nội dung tin/tệp riêng vào chuông, không coi ACK là đã đọc hội thoại | Hai chiều, ngoại tuyến/đăng nhập lại, quyền, rollback, gửi lặp và Token không đổi |
| Quản trị | Sidebar gọn, nội dung rộng sau sidebar, một tiêu đề, tìm kiếm ngắn, tab/lọc một hàng và drawer nâng cao. Không ID dài ở danh sách; Đang sử dụng thay Chưa xóa mềm; trống là —; ngày dd/mm/yyyy cả ô chọn. Click dòng/Enter/Space mở chi tiết; thao tác phụ trong menu | 375/768/1366/1920px, dòng và menu không kích hoạt lẫn nhau |
| Hỗ trợ | Một cột: gợi ý thực theo vai trò/trạng thái, hướng dẫn nhanh, FAQ accordion, nút mở form yêu cầu và danh sách phiếu. Link thẳng đến xác minh, Token, đề xuất cần xác nhận, lớp cần đánh giá. Không suy diễn dữ liệu chưa tải | Chưa xác minh, hết Token, chờ đề xuất, đủ điều kiện đánh giá, deep link |
| UC10/Chính sách | Một trang Tố cáo và khiếu nại với ba tab phản ánh gia sư/phụ huynh/nhận xét công khai. Chính sách trong drawer, bản đang áp dụng hiển thị trước; lưu/xác nhận, backend tạo phiên bản và audit nguyên tử, có lịch sử, tương thích route cũ. Mẫu cần xem trước/xác nhận; không tự công bố nháp, sửa mức phạt hoặc hồi tố | Khởi tạo lặp/đồng thời, lỗi công bố, stale version, quyết định cũ |
| Đánh giá/nhận xét/kháng nghị | Điểm do phụ huynh đủ điều kiện gửi và tự tổng hợp; gia sư không duyệt. Comment xử lý theo ma trận bên dưới. Gia sư kháng nghị nhận xét của mình bằng lý do/bằng chứng; Admin xử lý, lưu lịch sử | Phân quyền API, chống trùng, điểm không đổi vì chỉ ẩn/báo cáo văn bản |

### Ma trận xử lý đánh giá

| Dữ liệu | Xử lý |
|---|---|
| Điểm 5 tiêu chí và sao tổng hợp | Tự ghi nhận/tính theo công thức và phiếu đại diện hiện hành, không chờ gia sư hoặc Admin duyệt; không bắt buộc viết nhận xét |
| Nhận xét tích cực hoặc tiêu cực hợp lệ | Tự công khai khi phụ huynh đồng ý chia sẻ, không dùng số sao thấp làm lý do kiểm duyệt |
| Nhận xét chứa liên hệ/địa chỉ cụ thể | Không công khai; nêu lý do và cho sửa lại, giữ nguyên Rating |
| Dấu hiệu xúc phạm/spam/thông tin nhạy cảm | Chuyển hàng chờ Admin; regex không kết luận vi phạm hoặc áp phạt |
| Cáo buộc nghiêm trọng hoặc dấu hiệu vu khống | Admin xác minh; nhãn trung tính Cáo buộc cần xác minh, không tự khẳng định đúng/sai |
| Nhận xét bị báo cáo/kháng nghị | Admin hậu kiểm; không tự ẩn/xóa hoặc giảm điểm chỉ vì có báo cáo |
| Đánh giá nghi gian lận/sai đối tượng/không đủ điều kiện | Admin xác minh; chỉ vô hiệu hóa khi có căn cứ, lý do, audit và tính lại điểm, chống tác động lặp |

### Quyền kháng nghị và vận hành nhận xét

- Gia sư chỉ kháng nghị nhận xét về chính mình, cung cấp lý do và bằng chứng/tham chiếu; không sửa/xóa/duyệt Rating hay Comment của phụ huynh.
- Dùng cơ chế upload/đọc bằng chứng UC10 hiện có; kiểm tra chủ sở hữu, vai trò, loại/kích thước và tệp chưa gắn vụ khác. Bằng chứng không xuất hiện trong API hồ sơ công khai.
- Admin có thể giữ nhận xét, ẩn/khôi phục văn bản hoặc vô hiệu/khôi phục Rating nếu đã xác minh. Mọi quyết định có lý do, người xử lý, thời gian, snapshot và nhật ký. Đổi văn bản khi Admin đang xem phải tải lại trước quyết định để tránh xử lý nhầm phiên bản.
- Màn Nhận xét công khai trình bày danh sách gọn: gia sư, phụ huynh, thời gian, sao, nội dung, lý do đánh dấu; các tab Chờ duyệt/Bị báo cáo/Đã công khai/Đã ẩn. Giữ Ẩn/Cho phép trực tiếp khi cần xử lý thường xuyên, thao tác phụ trong ActionMenu. Không có Tạo vụ việc ở tab này.
- Giữ các phiên/CSRF/route hiện có, nghiệp vụ Token/thanh toán/kết nối/lớp, công thức Rating/Ranking, ngưỡng và xử phạt. Không tạo số liệu/đánh giá giả; test dùng DB cô lập; không tự commit/push/deploy hoặc áp dụng chính sách production.
