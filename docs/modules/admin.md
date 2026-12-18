# Admin · Quản trị Educonect+

[Đặc tả](../spec.md) · [Kiến trúc](../architecture.md) · [Hợp đồng](../symbol-index.md)

## Phạm vi và bố cục

Admin là khu vực vận hành riêng của UC1–10. Dùng route /admin/* với AdminLayout và trang đăng nhập quản trị riêng. Kiểm tra quyền nội bộ trên từng API. Dùng lại logo EC+, màu và bộ điều khiển biểu mẫu. Tách hẳn cây điều hướng khỏi Client. Không có hero, footer tiếp thị, menu tìm gia sư, chuyển vai trò hoặc công cụ kịch bản. Truy cập trực tiếp URL và tải lại phải giữ đúng guard. Chưa đăng nhập về trang đăng nhập admin, Client sai quyền thấy 403.

- Sidebar gồm Tổng quan, Phụ huynh, Gia sư, Duyệt hồ sơ, Bài đăng, Kết nối, Thanh toán và Token, Tố cáo và khiếu nại, Bồi hoàn, Cấu hình tố cáo, Hỗ trợ, Nhật ký. Nhóm theo nghiệp vụ, hiển thị số chờ từ API. Chỉ hiện mục được cấp quyền.
- Thanh trên gồm tên trang, breadcrumb, khoảng ngày, tìm theo mã khi thích hợp và tài khoản nội bộ. Bảng có bộ lọc URL, sắp xếp, phân trang phía server. Chọn dòng mở trang chi tiết hoặc panel bên phải, quay lại giữ bộ lọc. Trên điện thoại dùng menu thu gọn và trang chi tiết toàn màn hình.
- Mỗi thao tác trả trạng thái đang xử lý, thành công, xung đột phiên bản hoặc lỗi và nút thử lại. Chặn bấm lặp ở UI và chống xử lý lặp ở server. Khi lỗi từng khối, cho tải lại riêng. Không thay lỗi bằng số 0.

## Tổng quan /admin

| Vị trí | Thành phần | Định nghĩa và thao tác |
|---|---|---|
| Hàng 1 | Phụ huynh, Gia sư, Hồ sơ chờ duyệt, Vụ việc mở | Đếm tài khoản phân biệt theo từng vai trò chưa xóa, kể cả tài khoản khóa có phân tách trạng thái. Người hai vai trò xuất hiện trong cả hai thẻ. Tổng người dùng đếm ID duy nhất, loại admin. Nhấp thẻ mở danh sách cùng bộ lọc |
| Hàng 2 | Biểu đồ cột doanh thu bán Token theo tháng, tổng VND, số đơn thành công | Mặc định 12 tháng gồm tháng hiện tại. Đổi khoảng tháng. Tooltip và bảng số liệu thay thế. Nhấn cột để xem giao dịch của tháng |
| Hàng 3 | Danh sách chờ theo thời gian | Hồ sơ mới, đơn cần đối soát, tố cáo chờ xử lý, bồi hoàn chờ thực thi, bài chờ duyệt. Mỗi hàng có mã, thời gian chờ, trạng thái, người xử lý và tác vụ tiếp theo |
| Hàng 4 | Kết nối và chất lượng | Số xác nhận trong kỳ, lớp đang dạy tại thời điểm xem, số kết thúc trong kỳ, số vụ có căn cứ và số Token bồi hoàn |

Chốt mốc thời gian theo Asia/Ho_Chi_Minh, từ đầu tháng đến trước đầu tháng kế tiếp. Thẻ trạng thái hiện tại ghi thời điểm chụp, chỉ số theo kỳ dùng bộ lọc. Doanh thu thuần vận hành = tổng VND thực thu đã đối soát trong tháng trừ tiền thực đảo trong tháng đó. Mỗi mã giao dịch thành công tính một lần. Loại đơn chờ, thất bại, học phí gia đình trả trực tiếp, giữ/dùng Token và bồi hoàn bằng Token. Bổ sung tháng trống bằng 0 khi API thành công. Chỉ mở số liệu tài chính cho người có quyền. Nếu chưa cấu hình nguồn đối soát, hiển thị tình trạng tích hợp cùng dữ liệu đã xác thực, không cho tự xác nhận bằng nút giả.

## Quản lý tài khoản

Hai danh sách /admin/parents và /admin/tutors. Tìm tên, mã, email, lọc trạng thái và ngày tạo. Hiện số kết nối, ngày tạo, trạng thái. Gia sư có thêm trạng thái duyệt, số dư theo quyền, điểm sao và quyền nhận kết nối.

- **Thêm** — nhập thông tin hợp lệ theo UC1, chọn đúng vai trò. Kiểm tra email đã tồn tại, ngăn tạo trùng. Không tự nâng quyền admin hoặc bỏ qua bộ hồ sơ gia sư. Khi dịch vụ mời qua email chưa cấu hình, nêu rõ giới hạn, không báo đã gửi.
- **Sửa** — chỉ trường trong danh sách cho phép, so phiên bản trước ghi. Đổi giấy tờ bắt buộc quay lại UC8. Không sửa trực tiếp điểm, số dư, mật khẩu hoặc lịch sử.
- **Khóa, mở, xóa, khôi phục** — modal hiển thị mã đối tượng, phạm vi, ảnh hưởng, yêu cầu lý do. Đề xuất xóa mềm theo vai trò, tách thao tác khóa toàn tài khoản. Giữ tham chiếu, sổ Token, lịch sử và bằng chứng. Trước xóa kiểm tra khoản giữ, lớp đang dạy, đơn chờ hoặc tranh chấp. Nếu vướng, báo mã cần xử lý, không tự hủy lớp hoặc mất Token. Thu hồi quyền và socket đúng phạm vi. Mở lại phải kiểm tra các lý do khóa khác.

## Duyệt hồ sơ /admin/verifications

Chia tab Chờ duyệt, Đang xử lý, Cần bổ sung, Đã duyệt, Từ chối. Hiển thị mã hồ sơ, tên, thời điểm nộp, phiên bản và số tài liệu đạt. Nhận xử lý → đối chiếu thông tin và ảnh chân dung, CCCD, CV → đánh dấu từng mục đạt/cần bổ sung/từ chối → kết luận toàn hồ sơ. Yêu cầu lý do theo từng tài liệu chưa đạt. Chỉ cho duyệt khi cả ba mục bắt buộc của phiên bản hiện hành đều đạt. Tài liệu tự chọn có hàng chờ riêng, không chặn bộ bắt buộc. Thông báo kết quả cho đúng gia sư. Hai admin duyệt đồng thời chỉ một quyết định hợp lệ.

## Bài đăng /admin/posts

Hai tab Nhu cầu phụ huynh và Quảng cáo, ưu đãi gia sư. Lọc tác giả, môn, khu vực, trạng thái, khoảng ngày. Xem trước, thêm cho đúng chủ được chọn, sửa, duyệt, ẩn, xóa mềm và khôi phục. Lưu riêng chủ bài và admin thao tác. Kiểm tra quyền tác giả, bộ lọc chữ, OCR ảnh bài công khai và điều kiện UC7 như đường Client. Ảnh chưa kiểm tra ở trạng thái chờ. Sửa bài giữ mốc công khai đầu. Ẩn/xóa làm mới bảng tin, không đóng kết nối đã tạo.

## Tố cáo, khiếu nại và bồi hoàn

- /admin/report-policies — danh mục theo hai vai trò UC10.7. Xem mã, nhóm, yêu cầu bằng chứng, mức phạt, thời hạn và ngày hiệu lực. Tạo nháp, chỉnh sửa, duyệt công bố theo quyền, ngừng áp dụng cho vụ mới. Giữ phiên bản đã dùng. Mục Khác theo UC10.8.
- /admin/cases — nhóm theo người bị phản ánh, mã hành vi, trạng thái và người phụ trách. Chi tiết từng mục đặt cạnh bằng chứng, giải trình và lịch sử. Nhận xử lý, yêu cầu bổ sung, gộp trùng, bác hoặc xác nhận có căn cứ. Khiếu nại quyết định phải liên kết vụ gốc. Xem trước ảnh hưởng điểm và quyền theo phiên bản chính sách. Đảo quyết định tạo lịch sử mới.
- /admin/refunds — hiện giao dịch gốc, hai xác nhận, bằng chứng, quyết định, mã bút toán. Admin duyệt hoặc bác kèm lý do. UC5 thực thi duy nhất một lần với giao dịch đủ điều kiện. Nếu lỗi, giữ Chờ thực thi và cho thử lại cùng khóa. Chỉ báo hoàn thành sau khi xác minh ghi sổ, cập nhật thống kê và thông báo. Tách quyết định xử phạt khỏi quyết định hoàn.
- /admin/audit — ghi actor, đối tượng, loại thao tác, thời gian, lý do, trạng thái trước/sau đã lọc, mã liên kết. Tránh ghi nội dung CCCD, CV, cookie, mật khẩu và dữ liệu riêng không cần thiết.

## Phân công và nghiệm thu

Thi phụ trách guard, tài khoản, xét giấy tờ, nguồn doanh thu và bút toán. Duy Anh phụ trách layout, biểu đồ, bài đăng, vụ việc và cấu hình. Hai người ghép luồng hoàn qua UC5. Tái sử dụng khóa quyền thực tế trong repo.

Trên DB kiểm thử riêng, tạo một tài khoản có hai vai trò, kiểm tra hai thẻ và tổng duy nhất. Khi có nguồn đối soát kiểm thử, kiểm tra hai đơn 300.000đ thành công, một callback trùng và một đơn chờ cho tổng 600.000đ. Hoàn một Token vẫn là 600.000đ. Kiểm tra giao tháng, lọc từ biểu đồ xuống đơn, xung đột phiên bản, truy cập trái quyền và khôi phục bài. Chưa có nguồn đối soát thì ghi kiểm thử tích hợp bị chặn, chỉ kiểm thử phép tổng hợp bằng dữ liệu test cô lập.

Tham khảo [TutorCruncher Dashboard](https://help.tutorcruncher.com/en/articles/14182645-managing-the-administrator-dashboard), [Analytics](https://tutorcruncher.com/features/total-business-oversight) và [quy trình đăng ký Preply](https://help.preply.com/en/articles/4175138-register-to-teach-on-preply). Các định nghĩa doanh thu và quyền trong tài liệu này theo Educonect+.
