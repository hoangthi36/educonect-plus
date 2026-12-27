# UC5 · Sổ giao dịch Token

**Phụ trách** — Thi. [Yêu cầu UC5](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — ledgerEntry trong demoReducer.js là hàm mô phỏng.

## Trách nhiệm và dữ liệu trao đổi

Sở hữu thay đổi số dư. UC4 cộng gói, UC2 giữ/trả/dùng, UC10 yêu cầu bồi hoàn. Trả kết quả và mã tham chiếu để đối chiếu.

## Trạng thái và tác động cần triển khai

Mua +2 khả dụng. Giữ chuyển 1 khả dụng vào đang giữ. Trả đảo thao tác giữ. Dùng giảm 1 đang giữ. Bồi hoàn cộng 1 khả dụng theo lần dùng gốc.

## Quy tắc bất biến

Số dư không âm. Một khoản giữ chỉ được trả hoặc dùng một lần. Một lần dùng chỉ được bồi hoàn một lần. Lịch sử giữ cả bút toán gốc và bút toán bù.

## Trường hợp biên và nghiệm thu

Cho hai kết nối tranh Token cuối, gửi lại yêu cầu sau timeout, gửi hai mã khiếu nại cùng lần dùng. So số dư với lịch sử sau mỗi bước.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Sau ghi mua, đảo mua hoặc bồi hoàn, đồng bộ yêu cầu tính lại trong transaction nguồn. Hoàn khoản dùng ảnh hưởng H nếu cặp mất giao dịch hợp lệ cuối. Không cộng thêm T khi trả khoản giữ hoặc bồi hoàn.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## 18/12/2026 · [Phiên UC5](../sessions/2026-12-18-uc5-so-token.md)

Số dư mặc định 0, tokenBalances, tokenHolds và tokenLedger ghi cùng transaction. ID theo loại và mã gốc, khoản giữ chỉ trả hoặc dùng một lần. Bồi hoàn giữ nguyên số đã dùng và đánh dấu tính lại điểm.

Còn mở — UC10 cần xác nhận hợp đồng moderationCases. Chưa có nguồn mua bị đảo và phân trang sổ.


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Giao dịch của tôi lấy từ sổ UC5 theo gia sư đăng nhập, phân biệt khả dụng, đang giữ, đã dùng, trả giữ và hoàn. Có mã, thời gian, biến động, tham chiếu và phân trang. Nhận token:changed sau commit rồi nạp lại số dư. Thử tải lại, đổi vai trò, hai tab và truy vấn chéo. Không dùng nút cộng thử.

## [19/12 · Nguồn dữ liệu thật](../sessions/2026-12-19-uc3-api.md)

Danh mục lọc theo cùng dòng bảng giá, kiểm tra quyền và chỉ chiếu thông tin công khai. Thêm ticket tách chủ và vai trò, phiếu cuối lớp và phân trang giao dịch. Bài đăng ở bước 5. Chưa bật hệ số điểm, GPS, kênh hỗ trợ bên ngoài hoặc đối soát.

## [19/12 · Chat Socket.IO](../sessions/2026-12-19-uc2-socket.md)

Thay hai vòng polling bằng WebSocket duy nhất, kiểm tra origin và phiên MongoDB mỗi lần thao tác và phát. Lắng nghe trước lấy mốc sequence, nạp bù REST, giữ requestId nếu mất ACK. Chưa có adapter nhiều instance, outbox, TLS production. Kiểm tra 30 giây và hai chiều ở bước 8.

## [19/12 · Quản trị theo quyền](../sessions/2026-12-19-admin-van-hanh.md)

Tách đăng nhập và layout Admin. Thêm dashboard tài chính theo tháng Việt Nam, tài khoản hai vai trò, khóa/xóa mềm/khôi phục có chặn, duyệt hồ sơ, CRUD bài, tra cứu kết nối, phiếu hỗ trợ, FAQ, kiểm tra sổ, nhật ký. Có cấu hình lý do theo phiên bản. Tiếp nhận vụ từ kết nối, chứng cứ riêng, giải trình, quyết định, đảo và bồi hoàn tách bước thực thi. Chưa có nguồn đảo tiền, email, OCR hoặc quét mã độc. Chưa hoàn thiện nhiều mục trong một vụ, ảnh hưởng K/D/C và worker điểm, vụ từ bài/hồ sơ, danh sách phức tạp và mọi thao tác trên mobile. Không kích hoạt chính sách mẫu.

## [19/12 · Kiểm thử tích hợp giao diện](../sessions/2026-12-19-ui-e2e.md)

Chrome tách phiên trên DB replica set tạm, đăng ký hai vai trò Client, duyệt bằng Admin, tạo nhu cầu, gửi hai chiều, đóng và xác nhận, kết thúc, phiếu cuối, logout và chuyển vai trò. Kết quả ví khả dụng/giữ/dùng 2/0/0 → 1/1/0 → 2/0/0 → 1/1/0 → 1/0/1. Một lớp đã nghỉ, một phiếu cuối, năm dòng sổ tính cả mua trong test. Chưa chạy Atlas, deploy, WSS production, Vite proxy thực, camera thật, mất ACK có chủ đích, đo tải, mọi biến thể Admin hay kiểm ảnh bằng mắt. Admin còn thiếu thống kê/hiệu ứng UC10 chi tiết và gộp từng phần. API hồ sơ/bài đã bổ sung sau phiên Admin.

## [20/12 · Admin · Đối chiếu tài khoản và khôi phục bài](../sessions/2026-12-20-admin-kiem-soat.md)

Thẻ tổng tài khoản mở danh sách Client duy nhất theo quyền. Hàng chờ gồm cả tài liệu phụ và cập nhật số sau thao tác. Xóa theo vai trò kiểm tra cả bồi hoàn đang xử lý. Khôi phục đúng trạng thái bài trước khi xóa mềm, giữ mốc công khai. Cần chạy lại Vite có kiểm tra trung gian. Hàng chờ chưa có nguồn đảo tiền.

## [20/12 · UC10 · Xem trước và gộp sự việc](../sessions/2026-12-20-uc10-tac-dong.md)

Admin kết luận theo mục, gộp vào vụ có cùng tài khoản và vai trò hoặc tách vụ. Giữ mốc quyết định cũ, lấy mức cao nhất còn căn cứ theo từng sự việc, xử lý đảo trong giao dịch. Preview K, D, C chỉ để đối chiếu. Chỉ vụ có chính sách hợp lệ mới vào bộ đếm khóa gia sư. Bồi hoàn kiểm tra bút toán gốc. Chưa bật hệ số điểm công khai. Chưa có worker xếp hạng, chưa xử lý hồi tố dữ liệu cũ.

## [20/12 · UC5 và UC10 · Đối chiếu bồi hoàn](../sessions/2026-12-20-uc5-boi-hoan.md)

Cả hai phía xác nhận. Admin kiểm tra chứng cứ, duyệt rồi thực thi riêng trong giao dịch. Mở lại đúng mã sổ, xác minh mã tham chiếu và không ghi hai lần. Tệp bổ sung thuộc từng vụ. Đếm sự việc theo incidentId, phân trang theo đơn. Không đối soát với ngân hàng thật. Chưa kiểm thử tải hoặc nhiều instance.

## [20/12 · UC8, UC9 và UC10 · Giải trình khi bị khóa vai trò](../sessions/2026-12-20-uc8-giai-trinh.md)

Khi đủ bốn vụ, khóa vai trò gia sư. Vẫn cho đọc thông báo, sổ riêng và vụ của mình, bổ sung chứng cứ, khiếu nại, gửi phiếu hỗ trợ và chuyển sang vai trò còn hiệu lực. Khóa toàn tài khoản vẫn chặn mọi quyền này. Không mở quyền mua, xác nhận hoàn, đăng bài, nhắn tin hoặc kết nối. Admin giới hạn mở mục đầu tiên được cấp. Phản hồi và hoàn tất phiếu ghi notification cùng transaction theo người và vai trò. Không đổi công thức hay tự cộng Token. Chưa cấu hình chat hỗ trợ, hotline, email ngoài hệ thống. Cần kiểm thử tải lớn và các thiết bị thật.

## Tích hợp ngày 20/12/2026

Hai kiểu xử lý vụ việc cùng sử dụng refundApprovedCase rồi postTokens. Cần chính hai bên xác nhận, Admin đối chiếu bằng chứng và duyệt trước khi thực thi. Bút toán có khóa theo loại và kết nối, không thể hoàn hai lần cho cùng lượt đã sử dụng. Kiểm tra trạng thái giữ và số dư trong giao dịch. Khóa vai trò gia sư vẫn cho xem lịch sử của mình.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md).

## 26/12/2026 · Nạp Token bằng VietQR sandbox

UC4 sandbox gọi đúng `postTokens({type:'purchase', reference:code})` trong transaction xác nhận đơn. Không sửa trực tiếp ví, không thêm loại bút toán hoặc thay đổi công thức. Mỗi mã mua ghi một lần; thông báo và audit lỗi khiến cả ví và đơn rollback. Sau commit, ví tự nạp lại qua `token:changed`; trang vừa thao tác cũng phát `edu:tokens-updated` để khôi phục ngay khi thiếu socket. Mua 2 Token rồi chấp nhận kết nối cho kết quả khả dụng/giữ/dùng `2/0/0 → 1/1/0`. [Biên bản](../sessions/2026-12-26-uc4-sandbox-thong-bao.md).
