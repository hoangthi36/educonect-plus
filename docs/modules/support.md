# UC9 · Hỗ trợ

**Phụ trách** — Duy Anh. [Yêu cầu UC9](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — /support trỏ StatusPage.

## Trách nhiệm và dữ liệu trao đổi

FAQ theo vai trò, chat, điện thoại, email và yêu cầu hỗ trợ. Chuyển trường hợp cần phân xử sang UC10.

## Trạng thái và tác động cần triển khai

Mới → tiếp nhận → chờ phản hồi hoặc đã giải quyết → hoàn thành. Lưu người xử lý và thông báo kết quả.

## Quy tắc bất biến

Người dùng chỉ xem yêu cầu của mình. Hỗ trợ không được tự quyết định hoàn Token hoặc áp dụng phạt.

## Trường hợp biên và nghiệm thu

Kiểm tra FAQ trống, gửi lặp, xem chéo tài khoản và chuyển vụ việc hai lần. Dùng cùng mã tham chiếu khi chuyển tiếp.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Biểu mẫu và xử lý phản ánh v2

Chuyển hỗ trợ sang UC10 với đúng vai trò, mã tham chiếu và quyền bằng chứng. Gợi ý Khác không tự tạo vi phạm.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

FAQ đã duyệt có thể là nội dung tĩnh. Ticket cần mã máy chủ, người gửi, trạng thái và phản hồi lấy từ API. Chưa có kênh thì nêu rõ, bỏ hotline, hội thoại và thông báo thành công giả.

## [19/12 · Nguồn dữ liệu thật](../sessions/2026-12-19-uc3-api.md)

Danh mục lọc theo cùng dòng bảng giá, kiểm tra quyền và chỉ chiếu thông tin công khai. Thêm ticket tách chủ và vai trò, phiếu cuối lớp và phân trang giao dịch. Bài đăng ở bước 5. Chưa bật hệ số điểm, GPS, kênh hỗ trợ bên ngoài hoặc đối soát.

## [19/12 · Quản trị theo quyền](../sessions/2026-12-19-admin-van-hanh.md)

Tách đăng nhập và layout Admin. Thêm dashboard tài chính theo tháng Việt Nam, tài khoản hai vai trò, khóa/xóa mềm/khôi phục có chặn, duyệt hồ sơ, CRUD bài, tra cứu kết nối, phiếu hỗ trợ, FAQ, kiểm tra sổ, nhật ký. Có cấu hình lý do theo phiên bản. Tiếp nhận vụ từ kết nối, chứng cứ riêng, giải trình, quyết định, đảo và bồi hoàn tách bước thực thi. Chưa có nguồn đảo tiền, email, OCR hoặc quét mã độc. Chưa hoàn thiện nhiều mục trong một vụ, ảnh hưởng K/D/C và worker điểm, vụ từ bài/hồ sơ, danh sách phức tạp và mọi thao tác trên mobile. Không kích hoạt chính sách mẫu.

## [19/12 · Nhiều mục và nguồn phản ánh](../sessions/2026-12-19-uc10-nguon.md)

Bổ sung phản ánh từ bài và hồ sơ ngoài kết nối. Từng mục có thời điểm, mô tả và bằng chứng riêng. Chỉ xét hoàn qua lớp. Chọn kết luận từng mục, lọc mã chính hoặc phụ và giữ một hiệu ứng theo vụ. Không chấm điểm khi không có chính sách hiệu lực. Chưa xử lý gộp từng phần nhiều đơn, phân loại lại Khác, bằng chứng chọn từ tin nhắn, tính K/D/C hoặc chuyển khiếu nại sang chính sách mới.

## [20/12 · UC10 · Chứng cứ tin nhắn và phân loại Khác](../sessions/2026-12-20-uc10-tin-nhan.md)

Tiếp tục phần đang dở ngày 19/12. Người trong cặp chọn tin văn bản làm bằng chứng riêng. Chỉ người xét đúng vụ được tải qua nhánh xét phản ánh. Quyền refunds có đường tải riêng trên đơn bồi hoàn. Khi phân loại Khác, lưu mã gốc, tra chính sách theo vai trò và ngày xảy ra. Chưa có chính sách hiệu lực thì mức 0. Chưa triển khai nhóm sự việc và xem trước tác động ở bước này.

## [20/12 · UC5 và UC10 · Đối chiếu bồi hoàn](../sessions/2026-12-20-uc5-boi-hoan.md)

Cả hai phía xác nhận. Admin kiểm tra chứng cứ, duyệt rồi thực thi riêng trong giao dịch. Mở lại đúng mã sổ, xác minh mã tham chiếu và không ghi hai lần. Tệp bổ sung thuộc từng vụ. Đếm sự việc theo incidentId, phân trang theo đơn. Không đối soát với ngân hàng thật. Chưa kiểm thử tải hoặc nhiều instance.

## [20/12 · UC8, UC9 và UC10 · Giải trình khi bị khóa vai trò](../sessions/2026-12-20-uc8-giai-trinh.md)

Khi đủ bốn vụ, khóa vai trò gia sư. Vẫn cho đọc thông báo, sổ riêng và vụ của mình, bổ sung chứng cứ, khiếu nại, gửi phiếu hỗ trợ và chuyển sang vai trò còn hiệu lực. Khóa toàn tài khoản vẫn chặn mọi quyền này. Không mở quyền mua, xác nhận hoàn, đăng bài, nhắn tin hoặc kết nối. Admin giới hạn mở mục đầu tiên được cấp. Phản hồi và hoàn tất phiếu ghi notification cùng transaction theo người và vai trò. Không đổi công thức hay tự cộng Token. Chưa cấu hình chat hỗ trợ, hotline, email ngoài hệ thống. Cần kiểm thử tải lớn và các thiết bị thật.

## [20/12 · Admin · Chống tạo trùng và bàn giao](../sessions/2026-12-20-admin-tao-moi.md)

Tách thao tác tạo bài theo chủ, FAQ và bản nháp mã phản ánh. Dùng requestId giữ suốt một lần mở form và ghi adminCreationRequests cùng bản ghi nghiệp vụ và adminAudit trong một transaction. Lưu mã tham chiếu và dấu kiểm nội dung, không sao chép biểu mẫu hoặc mật khẩu. Gửi lại cùng khóa trả đúng id đã ghi, khác nội dung báo xung đột. Không tự cấp quyền công bố hay kích hoạt chính sách. Chưa đặt hạn xóa khóa. Client tích hợp riêng phải truyền requestId khi tạo ở ba API trên. Còn các giới hạn hạ tầng và quyết định ở phần bàn giao.

## Tích hợp ngày 20/12/2026

SupportPage hiển thị hướng dẫn đã công bố cùng FAQ và lọc theo vai trò. Tách phiếu ngắn /api/support và trao đổi nhiều tin /api/me/support. Admin xem theo trang với view=operations hoặc theo cursor với view=console. Phân quyền support ở máy chủ, chỉ tác nhân có quyền trên phiếu được trả lời. SUPPORT_PHONE là tùy chọn.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md).

## 27/12/2026 · Một form hỗ trợ và theo dõi UC10

SupportPage dùng một form chủ đề/tiêu đề/nội dung qua `/api/me/support`; danh sách phiếu mới và phiếu ngắn cũ `/api/support` ở bên dưới. Giữ trao đổi tiếp trên phiếu. Không chuyển/xóa phiếu cũ và không tạo hai phiếu từ cùng thao tác UI.

Trang đồng thời liệt kê phản ánh gửi đi và phản ánh về mình, mô tả cáo buộc, giải trình và chứng cứ đối chứng. `?case=<id>` mở đúng mục tương ứng từ thông báo. Dùng mã ngắn, trạng thái tiếng Việt, tải/rỗng/lỗi/thử lại; input chọn tệp có nhãn tiếng Việt. [Kiểm thử 1366/390 và giới hạn](../sessions/2026-12-27-uc10.md).

## 30/12/2026 · Trung tâm hỗ trợ theo ngữ cảnh

Một cột gồm Hướng dẫn nhanh, FAQ dạng accordion, gợi ý Dành cho bạn khi có dữ liệu thực, và nút gửi yêu cầu mở drawer. Phiếu đã gửi mở riêng, phản ánh/khiếu nại giữ trong vùng thu gọn. FAQ lọc theo vai trò đang hoạt động; mỗi hướng dẫn liên quan có liên kết route xác minh/Token/tin nhắn/lớp học. supportSuggestions không coi dữ liệu chưa tải là số dư 0 hoặc chưa xác minh; chỉ nhắc đề xuất người dùng là người nhận và kỳ đánh giá chưa gửi theo review-form. Không tạo số lượng phiếu giả. Route xác minh là /tutor/dashboard#verification.

## 30/12/2026 · Theo dõi kháng nghị tại Hỗ trợ

Gia sư có mục Đánh giá về tôi thu gọn ở Trung tâm hỗ trợ, dùng chung TutorReviewAppeals với Lớp học. Thông báo xử lý nhận xét mở /support?reviews=1 để tự mở mục này. Vẫn truy cập được khi khóa vai trò; API chỉ cấp quyền đọc đánh giá của mình, upload/đọc tệp theo quyền và kháng nghị đúng đối tượng. Các phiếu hỗ trợ, FAQ, gợi ý trạng thái và liên kết xác minh/Token/kết nối giữ nguyên. [Biên bản](../sessions/2026-12-30-uc10-danh-gia-khang-nghi.md).
