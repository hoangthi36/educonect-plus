# Admin · Quản trị Educonect+

[Đặc tả](../spec.md) · [Kiến trúc](../architecture.md) · [Hợp đồng](../symbol-index.md)

## Phạm vi và bố cục

**Cập nhật 27/12/2026 · Bài đăng:** `/admin/posts` và `/admin/console/posts` cùng dùng `AdminPostsPage`, API `/api/admin/posts*`, nguồn bài authorId/kind/fee và kiểm tra OCR. Bỏ form/CRUD bài nhanh trong `AdminLayout` và operations; endpoint cũ `/:id/manage` không còn tạo hoặc sửa bài. Bộ đếm/hàng chờ ở khung quản trị chính đọc bài pending và ảnh pending_ocr/flagged/failed trong cùng nguồn, loại bài xóa mềm. Bài văn bản cũ được chuyển tại chỗ khi kết nối DB, giữ trạng thái ẩn/chờ duyệt/xóa mềm và mốc công khai. Xem [phiên thống nhất UC7](../sessions/2026-12-27-uc7-thong-nhat.md).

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

## [19/12 · Hồ sơ gia sư](../sessions/2026-12-19-uc8-tai-lieu.md)

Đăng ký rồi xác thực phiên để lưu nháp chân dung, hai mặt CCCD, CV. Bắt buộc đủ bộ mới gửi, tách chứng chỉ. Nhận xử lý độc quyền trước khi đọc bản gốc. Chỉ công khai bản thu nhỏ sau kiểm tra thủ công. Giữ quyết định cũ, yêu cầu bảng giá và khu vực khi nhận kết nối mới. Chưa quét malware, chưa kiểm camera thiết bị thật, hồ sơ cũ chưa hồi tố.

## [19/12 · Quản trị theo quyền](../sessions/2026-12-19-admin-van-hanh.md)

Tách đăng nhập và layout Admin. Thêm dashboard tài chính theo tháng Việt Nam, tài khoản hai vai trò, khóa/xóa mềm/khôi phục có chặn, duyệt hồ sơ, CRUD bài, tra cứu kết nối, phiếu hỗ trợ, FAQ, kiểm tra sổ, nhật ký. Có cấu hình lý do theo phiên bản. Tiếp nhận vụ từ kết nối, chứng cứ riêng, giải trình, quyết định, đảo và bồi hoàn tách bước thực thi. Chưa có nguồn đảo tiền, email, OCR hoặc quét mã độc. Chưa hoàn thiện nhiều mục trong một vụ, ảnh hưởng K/D/C và worker điểm, vụ từ bài/hồ sơ, danh sách phức tạp và mọi thao tác trên mobile. Không kích hoạt chính sách mẫu.

## [19/12 · Nhiều mục và nguồn phản ánh](../sessions/2026-12-19-uc10-nguon.md)

Bổ sung phản ánh từ bài và hồ sơ ngoài kết nối. Từng mục có thời điểm, mô tả và bằng chứng riêng. Chỉ xét hoàn qua lớp. Chọn kết luận từng mục, lọc mã chính hoặc phụ và giữ một hiệu ứng theo vụ. Không chấm điểm khi không có chính sách hiệu lực. Chưa xử lý gộp từng phần nhiều đơn, phân loại lại Khác, bằng chứng chọn từ tin nhắn, tính K/D/C hoặc chuyển khiếu nại sang chính sách mới.

## [19/12 · Kiểm thử tích hợp giao diện](../sessions/2026-12-19-ui-e2e.md)

Chrome tách phiên trên DB replica set tạm, đăng ký hai vai trò Client, duyệt bằng Admin, tạo nhu cầu, gửi hai chiều, đóng và xác nhận, kết thúc, phiếu cuối, logout và chuyển vai trò. Kết quả ví khả dụng/giữ/dùng 2/0/0 → 1/1/0 → 2/0/0 → 1/1/0 → 1/0/1. Một lớp đã nghỉ, một phiếu cuối, năm dòng sổ tính cả mua trong test. Chưa chạy Atlas, deploy, WSS production, Vite proxy thực, camera thật, mất ACK có chủ đích, đo tải, mọi biến thể Admin hay kiểm ảnh bằng mắt. Admin còn thiếu thống kê/hiệu ứng UC10 chi tiết và gộp từng phần. API hồ sơ/bài đã bổ sung sau phiên Admin.

## [20/12 · UC10 · Chứng cứ tin nhắn và phân loại Khác](../sessions/2026-12-20-uc10-tin-nhan.md)

Tiếp tục phần đang dở ngày 19/12. Người trong cặp chọn tin văn bản làm bằng chứng riêng. Chỉ người xét đúng vụ được tải qua nhánh xét phản ánh. Quyền refunds có đường tải riêng trên đơn bồi hoàn. Khi phân loại Khác, lưu mã gốc, tra chính sách theo vai trò và ngày xảy ra. Chưa có chính sách hiệu lực thì mức 0. Chưa triển khai nhóm sự việc và xem trước tác động ở bước này.

## [20/12 · Admin · Đối chiếu tài khoản và khôi phục bài](../sessions/2026-12-20-admin-kiem-soat.md)

Thẻ tổng tài khoản mở danh sách Client duy nhất theo quyền. Hàng chờ gồm cả tài liệu phụ và cập nhật số sau thao tác. Xóa theo vai trò kiểm tra cả bồi hoàn đang xử lý. Khôi phục đúng trạng thái bài trước khi xóa mềm, giữ mốc công khai. Cần chạy lại Vite có kiểm tra trung gian. Hàng chờ chưa có nguồn đảo tiền.

## [20/12 · UC10 · Xem trước và gộp sự việc](../sessions/2026-12-20-uc10-tac-dong.md)

Admin kết luận theo mục, gộp vào vụ có cùng tài khoản và vai trò hoặc tách vụ. Giữ mốc quyết định cũ, lấy mức cao nhất còn căn cứ theo từng sự việc, xử lý đảo trong giao dịch. Preview K, D, C chỉ để đối chiếu. Chỉ vụ có chính sách hợp lệ mới vào bộ đếm khóa gia sư. Bồi hoàn kiểm tra bút toán gốc. Chưa bật hệ số điểm công khai. Chưa có worker xếp hạng, chưa xử lý hồi tố dữ liệu cũ.

## [20/12 · UC5 và UC10 · Đối chiếu bồi hoàn](../sessions/2026-12-20-uc5-boi-hoan.md)

Cả hai phía xác nhận. Admin kiểm tra chứng cứ, duyệt rồi thực thi riêng trong giao dịch. Mở lại đúng mã sổ, xác minh mã tham chiếu và không ghi hai lần. Tệp bổ sung thuộc từng vụ. Đếm sự việc theo incidentId, phân trang theo đơn. Không đối soát với ngân hàng thật. Chưa kiểm thử tải hoặc nhiều instance.

## [20/12 · UC2 · Mất ACK, xét duyệt và phiên nhiều tab](../sessions/2026-12-20-uc2-ack.md)

Ngắt đường truyền sau khi MongoDB commit, trước ACK, gửi lại cùng requestId và kiểm tra cả hai cửa sổ. Chặn vào phòng và phát tin cho phiên sai quyền. Giữ kết quả mới nhất khi đổi phòng, đăng xuất hoặc đổi vai trò. Phân biệt nhận xử lý với ghi quyết định, xác nhận HTTP và trạng thái verified trước khi thử kết nối. Giữ nguyên điều kiện cấp quyền và CSRF, không đổi schema. Chưa kiểm nhiều instance, WSS production, tải cao, quét malware hay outbox khi tiến trình dừng đột ngột.

## [20/12 · UC8, UC9 và UC10 · Giải trình khi bị khóa vai trò](../sessions/2026-12-20-uc8-giai-trinh.md)

Khi đủ bốn vụ, khóa vai trò gia sư. Vẫn cho đọc thông báo, sổ riêng và vụ của mình, bổ sung chứng cứ, khiếu nại, gửi phiếu hỗ trợ và chuyển sang vai trò còn hiệu lực. Khóa toàn tài khoản vẫn chặn mọi quyền này. Không mở quyền mua, xác nhận hoàn, đăng bài, nhắn tin hoặc kết nối. Admin giới hạn mở mục đầu tiên được cấp. Phản hồi và hoàn tất phiếu ghi notification cùng transaction theo người và vai trò. Không đổi công thức hay tự cộng Token. Chưa cấu hình chat hỗ trợ, hotline, email ngoài hệ thống. Cần kiểm thử tải lớn và các thiết bị thật.

## [20/12 · Admin · Theo dõi uy tín và trạng thái khóa](../sessions/2026-12-20-admin-uy-tin.md)

Hiện tài khoản gia sư kể cả khi chưa có kết quả, trạng thái chờ tính, số vụ và khóa hiện tại độc lập với điểm đã tính. Đọc tối đa 30 thay đổi gần nhất, phân trang 20 gia sư theo ngày tạo, lọc mã và trạng thái qua URL. Định dạng ngày giờ Việt Nam, bút toán và thành phần thay vì xuất JSON thô. Không ghi điểm hoặc khởi chạy worker. Không bật công thức UC10 v2, chưa có worker tổng hợp và backfill. Chưa đo chi phí truy vấn trên dữ liệu lớn.

## [20/12 · Admin · Chống tạo trùng và bàn giao](../sessions/2026-12-20-admin-tao-moi.md)

Tách thao tác tạo bài theo chủ, FAQ và bản nháp mã phản ánh. Dùng requestId giữ suốt một lần mở form và ghi adminCreationRequests cùng bản ghi nghiệp vụ và adminAudit trong một transaction. Lưu mã tham chiếu và dấu kiểm nội dung, không sao chép biểu mẫu hoặc mật khẩu. Gửi lại cùng khóa trả đúng id đã ghi, khác nội dung báo xung đột. Không tự cấp quyền công bố hay kích hoạt chính sách. Chưa đặt hạn xóa khóa. Client tích hợp riêng phải truyền requestId khi tạo ở ba API trên. Còn các giới hạn hạ tầng và quyết định ở phần bàn giao.

## Tiến độ · 18/12/2026 · Tác vụ 1 · Layout & đăng nhập quản trị

- **Đã triển khai:**
  - Tách `/admin/login` ([AdminLoginPage.jsx](../../client/src/pages/admin/AdminLoginPage.jsx)) và toàn bộ nhánh `/admin/*` khỏi `PublicLayout` trong [App.jsx](../../client/src/App.jsx).
  - Thêm prop `loginPath = '/login'` tại [RequireAuth.jsx](../../client/src/features/auth/RequireAuth.jsx) để chuyển người dùng chưa đăng nhập khi vào `/admin/*` về `/admin/login?next=...` (Client sai role nhận `403` `ForbiddenPage`).
  - Tạo [AdminLayout.jsx](../../client/src/layouts/AdminLayout.jsx) và [admin.css](../../client/src/styles/admin.css): sidebar 12 mục chia 4 nhóm từ [adminNav.js](../../client/src/utils/adminNav.js) lọc theo `user.permissions`, thanh trên có breadcrumb, menu drawer mobile, thông tin tài khoản nội bộ và nút đăng xuất về `/admin/login`.
  - Tạo [AdminOverviewPage.jsx](../../client/src/pages/admin/AdminOverviewPage.jsx) (nối `/api/admin/summary` qua `Result` với thử lại khi lỗi) và [AdminSectionPage.jsx](../../client/src/pages/admin/AdminSectionPage.jsx) tái sử dụng `AccountControl` (`/admin/parents`, `/admin/tutors`), `Verification admin` (`/admin/verifications`), `Ledger audit` (`/admin/tokens`), kiểm tra quyền từng mục và hiện trạng thái chưa triển khai trung thực cho các mục chờ Tác vụ 2–6.
- **Còn mở (Tác vụ 2–6):** Dashboard 4 hàng + biểu đồ cột doanh thu 12 tháng (`GET /api/admin/dashboard`), quản lý bài đăng `/admin/posts`, cấu hình tố cáo `/admin/report-policies`, xử lý vụ việc & bồi hoàn `/admin/cases` – `/admin/refunds`, nhật ký `/admin/audit`.
- **Biên bản:** [2026-12-18 · Admin Tác vụ 1 · Layout & đăng nhập quản trị](../sessions/2026-12-18-admin-layout-login.md).

## Tiến độ · 18/12/2026 · Tác vụ 2 · Dashboard & biểu đồ doanh thu

- **Đã triển khai:**
  - Service tổng hợp tại [adminDashboard.js](../../server/src/services/adminDashboard.js) và endpoint `GET /api/admin/dashboard` trong [adminRoutes.js](../../server/src/routes/adminRoutes.js) (giữ nguyên `/api/admin/summary`).
  - Hàng 1 đếm `Phụ huynh` và `Gia sư` gồm cả tài khoản hai vai trò (`otherProfile`), tách trạng thái hoạt động/khóa và đếm `uniqueClients` duy nhất (loại `admin`), kèm `pendingVerifications`, `openCases`.
  - Hàng 2 tổng hợp doanh thu bán Token 1–24 tháng (mặc định 12) theo múi giờ `Asia/Ho_Chi_Minh` (chốt giao tháng ở `00:00+07:00`), loại trùng đơn `payments`, bỏ đơn chờ/review, lấp tháng trống bằng `0`, ẩn hoàn toàn khi thiếu quyền `tokens` và thông báo rõ trạng thái chưa cấu hình cổng đối soát VietQR tự động.
  - Hàng 3 tổng hợp hàng chờ ưu tiên theo thời gian chỉ thuộc các quyền admin được cấp; Hàng 4 đếm `confirmedInPeriod`, `activeClasses`, `endedInPeriod`, `confirmedCasesInPeriod`, `refundedTokensInPeriod`.
  - Giao diện [RevenueChart.jsx](../../client/src/components/admin/RevenueChart.jsx), [AdminOverviewPage.jsx](../../client/src/pages/admin/AdminOverviewPage.jsx) và [AdminSectionPage.jsx](../../client/src/pages/admin/AdminSectionPage.jsx) hỗ trợ đổi khoảng tháng trên URL, tooltip, bấm cột mở `/admin/tokens?month=YYYY-MM` và bảng số liệu thay thế; không thay lỗi bằng số `0`.
- **Còn mở:** Lọc chi tiết theo tháng trên API `/api/tokens/audit`, nguồn đối soát đảo tiền thực tế từ cổng thanh toán, và Tác vụ 3–6 (`/admin/posts`, `/admin/report-policies`, `/admin/cases`, `/admin/refunds`, `/admin/audit`).
- **Biên bản:** [2026-12-18 · Admin Tác vụ 2 · Dashboard & biểu đồ doanh thu](../sessions/2026-12-18-admin-dashboard-bieu-do.md).

## Tiến độ · 18/12/2026 · Tác vụ 3 · Quản lý bài đăng

- **Đã triển khai:**
  - Helper ghi nhật ký tại [adminAudit.js](../../server/src/services/adminAudit.js) (`recordAdminAudit`) và service bài đăng tại [adminPosts.js](../../server/src/services/adminPosts.js) (`listAdminPosts`, `getAdminPost`, `createAdminPost`, `updateAdminPost`, `softDeleteAdminPost`, `restoreAdminPost`), gắn 6 endpoint `/api/admin/posts*` trong [adminRoutes.js](../../server/src/routes/adminRoutes.js) bảo vệ bằng `requirePermission('posts')` và CSRF `protect`.
  - Lưu riêng `authorId` (chủ bài: phụ huynh active hoặc `verifiedTutor`) và `createdByAdminId`/`updatedByAdminId`; kiểm tra `hasContact` cho toàn bộ trường văn bản; giữ nguyên `firstPublishedAt` khi sửa hoặc khôi phục; khóa phiên bản `version` (`409` khi cũ); xóa mềm/khôi phục không đóng `connections` đã tạo; ghi `adminAudit` trong cùng transaction.
  - Giao diện [AdminPostsPage.jsx](../../client/src/pages/admin/AdminPostsPage.jsx) gắn vào [AdminSectionPage.jsx](../../client/src/pages/admin/AdminSectionPage.jsx) và [admin.css](../../client/src/styles/admin.css): 2 tab (`Nhu cầu phụ huynh`, `Quảng cáo, ưu đãi gia sư`), bộ lọc đồng bộ URL, soạn thảo/xem trước, duyệt, ẩn/cần sửa/xóa mềm/khôi phục có lý do bắt buộc và chống bấm lặp.
- **Còn mở:** Tải ảnh bài đăng và OCR ảnh công khai chưa mở ở mốc hiện tại; kết nối từ `/posts` của Client (UC7); và Tác vụ 4–6 (`/admin/report-policies`, `/admin/cases`, `/admin/refunds`, `/admin/audit`).
- **Biên bản:** [2026-12-18 · Admin Tác vụ 3 · Quản lý bài đăng](../sessions/2026-12-18-admin-bai-dang.md).

## Tiến độ · 18/12/2026 · Tác vụ 4 · Cấu hình tố cáo

- **Đã xong Backend (`server/src/services/reportPolicies.js`, `server/src/routes/adminRoutes.js`):**
  - 6 endpoint `/api/admin/report-policies*` (`GET`, `GET /:id`, `POST`, `PATCH /:id`, `POST /:id/publish`, `POST /:id/retire`) bảo vệ bởi `requirePermission('policies')` và CSRF `protect` cho thao tác ghi.
  - Mẫu chuẩn UC10.7 theo vai trò bị tố cáo (`tutor`: `T01`–`T07` + `OTHER`, giữ `T02.countsTowardK = true`; `parent`: `P01`–`P06` + `OTHER`), ép mức phạt chuẩn `{5, 10, 20}` và thời hạn `1..365` ngày, riêng `OTHER` luôn `0` điểm / `0` ngày.
  - Vòng đời phiên bản: tạo nháp mới từ mẫu chuẩn hoặc nhân bản từ `sourcePolicyId`, khóa chỉnh sửa đồng thời bằng `editVersion` (`409`), khóa bất biến khi đã `published`/`retired` (`409`), công bố bản mới tự động chuyển bản `published` trước đó của cùng `subjectRole` sang `retired` trong `transaction()`, và ghi `adminAudit` (`targetType: 'report_policy'`).
- **Đã xong Frontend (`client/src/pages/admin/AdminPoliciesPage.jsx`, `AdminSectionPage.jsx`, `client/src/styles/admin.css`):**
  - 2 tab vai trò bị tố cáo (`tutor`, `parent`), lọc trạng thái và từ khóa đồng bộ URL, hiển thị phiên bản đang áp dụng, tạo nháp từ mẫu UC10.7 hoặc nhân bản từ phiên bản cũ, bảng sửa danh mục lý do ngay trên nháp, xem chi tiết bản đã khóa, và hộp xác nhận lý do bắt buộc khi công bố / ngừng áp dụng.
- **Đã kiểm thử:** `node --test server/test/adminPolicies.test.js` (1/1 đạt), `npm run test --workspace @educonect/server` (37/37 đạt), `npm run test --workspace @educonect/client` (11/11 đạt), `npm run lint`, `npm run build` (63 modules), `git diff --check`.
- **Còn mở:** Nối lựa chọn lý do từ `getActiveReportPolicy` vào luồng gửi tố cáo phía Client & xử lý vụ việc ở Tác vụ 5 (`/admin/cases`, `/admin/refunds`), và Tác vụ 6 (`/admin/audit`).
- **Biên bản:** [2026-12-18 · Admin Tác vụ 4 · Cấu hình tố cáo](../sessions/2026-12-18-admin-cau-hinh-to-cao.md).

## Tiến độ · 18/12/2026 · Tác vụ 5 · Vụ việc & bồi hoàn

- **Đã xong Backend (`server/src/services/adminCases.js`, `server/src/services/adminRefunds.js`, `server/src/routes/adminRoutes.js`):**
  - 9 endpoint `/api/admin/cases*` (quyền `cases`): danh sách/chi tiết kèm `reasonCatalog`, ghi nhận vụ mới/vụ khiếu nại liên kết `parentCaseId`, nhận xử lý (`assign`), yêu cầu bổ sung (`supplement`), xem trước ảnh hưởng điểm `D` / `K` / ngưỡng 4 vụ (`tutor`) hoặc chỉ số `C` (`parent`), gộp trùng (`merge`), kết luận từng mục (`decide`) và đảo quyết định (`reverse`). Luôn lấy mức trừ điểm/thời hạn từ cấu hình máy chủ, gọi `applyTutorIncident` (kèm `scheduleRankRefresh`) trong `transaction()`, tách ghi chú nội bộ khỏi kết luận gửi người dùng và lưu lịch sử bất biến `caseDecisions`.
  - 5 endpoint `/api/admin/refunds*` (quyền `refunds`): danh sách/chi tiết, tạo yêu cầu bồi hoàn, duyệt điều kiện 3 cờ (`parentConfirmed`, `tutorConfirmed`, `evidenceVerified`), bác yêu cầu, và thực thi hoàn 1 Token qua `refundApprovedCase` (UC5). Khi UC5 báo thiếu điều kiện hoặc lỗi sẽ rollback và giữ trạng thái `pending_execution` kèm `attempts` + `lastError` để thử lại cùng khóa; thực thi lại yêu cầu đã `completed` trả kết quả `idempotent`. Tách biệt hoàn toàn quyết định xử phạt khỏi quyết định hoàn Token.
- **Đã xong Frontend (`client/src/pages/admin/AdminCasesPage.jsx`, `client/src/pages/admin/AdminRefundsPage.jsx`, `AdminSectionPage.jsx`, `client/src/styles/admin.css`):**
  - UI `/admin/cases`: 2 tab vai trò bị phản ánh (`tutor`, `parent`), lọc URL (`status`, `primaryGroup`, `q`), form ghi nhận vụ/khiếu nại, chi tiết cáo buộc đặt cạnh bằng chứng & giải trình, phân loại lại `OTHER`, xem trước ảnh hưởng cũ/mới, khóa `version`, lịch sử `caseDecisions`.
  - UI `/admin/refunds`: lọc trạng thái/từ khóa đồng bộ URL, tạo yêu cầu bồi hoàn, duyệt 3 điều kiện UC5 kèm lý do, bác kèm lý do, nút thực thi / thử lại UC5 hiển thị mã bút toán `tokenLedger`.
- **Đã kiểm thử:** `node --test server/test/adminCasesRefunds.test.js` (1/1 đạt), `npm run test --workspace @educonect/server` (38/38 đạt), `npm run test --workspace @educonect/client` (11/11 đạt), `npm run lint`, `npm run build` (65 modules).
- **Còn mở:** Nối form gửi tố cáo UC10 từ Client (chưa nằm trong phạm vi Admin) và **Tác vụ 6** (`/admin/audit` nhật ký thao tác quản trị tổng hợp).
- **Biên bản:** [2026-12-18 · Admin Tác vụ 5 · Vụ việc & bồi hoàn](../sessions/2026-12-18-admin-vu-viec-boi-hoan.md).

## Tiến độ · 18/12/2026 · Tác vụ 6 · Nhật ký quản trị

- **Đã xong Backend (`server/src/services/adminAudit.js`, `server/src/routes/adminRoutes.js`):**
  - Mở rộng `adminAudit.js` với `AUDIT_TARGET_TYPES`, `sanitizeAuditValue` (tự động lọc bỏ `passwordHash`, `cookie`, `cccd`, `cv`, `documents`, `objectKey`, `phone`, `address`, `emailNormalized`, `internalNote`, `secret`, buffer/tệp riêng cả lúc ghi trong `recordAdminAudit` lẫn lúc đọc), và `listAdminAudit(query)`.
  - Tổng hợp lịch sử từ 3 nguồn (`adminAudit`, `accountDecisions`, `verificationHistory`), làm giàu `actorName` an toàn (chỉ lấy `name`), hỗ trợ lọc `targetType`, `actorId`, `targetId`, `action`, `referenceId`, khoảng ngày `from`/`to` theo múi giờ `Asia/Ho_Chi_Minh`, tìm văn bản không dấu `q` và phân trang cursor (`limit`, `cursor`).
  - Gắn `GET /api/admin/audit` trong `adminRoutes.js` bảo vệ bằng `requirePermission('audit')`.
- **Đã xong Frontend (`client/src/pages/admin/AdminAuditPage.jsx`, `AdminSectionPage.jsx`, `client/src/styles/admin.css`):**
  - UI `/admin/audit`: bộ lọc đồng bộ URL (`targetType`, `action`, `actorId`, `targetId`, `from`, `to`, `q`), bảng dòng thời gian thao tác, xem chi tiết `before`/`after` đã lọc dữ liệu nhạy cảm, nút `Tải thêm nhật ký` qua `nextCursor`.
- **Đã kiểm thử:** `node --test server/test/adminAudit.test.js` (1/1 đạt), `npm run test --workspace @educonect/server` (39/39 đạt), `npm run test --workspace @educonect/client` (11/11 đạt), `npm run lint`, `npm run build` (66 modules).
- **Mốc phân công Duy Anh:** Hoàn thành đủ 6/6 tác vụ phần Admin (`AdminLayout` + `/admin/login`, `dashboard` + biểu đồ doanh thu, `/admin/posts`, `/admin/report-policies`, `/admin/cases` + `/admin/refunds`, `/admin/audit`).
- **Biên bản:** [2026-12-18 · Admin Tác vụ 6 · Nhật ký quản trị](../sessions/2026-12-18-admin-nhat-ky.md).

## Cập nhật · 18/12/2026 · UC7 Tác vụ 2 · Hàng chờ duyệt ảnh & OCR trên `/admin/posts`

- Bổ sung lọc `status=pending_images`, API `POST /api/admin/posts/:id/images/:imageId/review` (`clean`/`rejected` + lý do + `adminAudit`) và `POST /api/admin/posts/:id/images/:imageId/retry-ocr`, kèm giao diện duyệt ảnh & trạng thái OCR trong [AdminPostsPage.jsx](../../client/src/pages/admin/AdminPostsPage.jsx). Xem [2026-12-18 · UC7 Tác vụ 2](../sessions/2026-12-18-uc7-anh-ocr-admin.md).

## Tích hợp ngày 20/12/2026

Hai giao diện Admin dùng cùng phiên và quyền trên máy chủ. /admin hiển thị vận hành, /admin/console mở các màn hình chi tiết. Danh sách theo trang dùng view=operations, danh sách nâng cao dùng cursor. /api/admin/overview trả biểu đồ, /api/admin/dashboard giữ dữ liệu vận hành cho quyền dashboard. Doanh thu chỉ trả khi có tokens. Console xét hồ sơ chính qua cùng cơ chế nhận việc và kiểm tra bốn tệp của UC8. Hồ sơ bổ sung ở /admin/verifications.

Chính sách theo mã riêng và chính sách có mảng reasons không được duyệt chéo. Vụ việc có primaryGroup đi qua console và refundRequests, vụ việc có bằng chứng riêng đi qua /admin/cases và /admin/refunds. UC5 yêu cầu hai bên xác nhận và Admin kiểm chứng. Mỗi kết nối có duy nhất một bút toán hoàn. Không di chuyển dữ liệu cũ trong merge.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md). Các ghi chú trước đó mô tả từng nhánh trước khi hợp nhất.

## 26/12/2026 · Thông báo thanh toán và chuông dùng chung

- Khi ghi có mua Token thành công, Admin đang active có quyền `tokens` nhận một notification theo mã đơn. Sandbox dùng type `sandboxPaymentPaid`; đơn thường dùng `paymentPaid`. Notification, đơn, sổ và audit cùng transaction. Audit sandbox ghi đúng người thao tác là gia sư, không giả danh Admin.
- `GET /api/notifications?limit=20&cursor=...` dùng phiên hiện tại, lọc `recipientId` + `recipientRole`, chiếu type/reference/createdAt/readAt, trả `unreadCount`, `nextCursor`; tối đa 50 dòng. Sort `(createdAt DESC, _id DESC)` giữ thứ tự khi trùng thời gian. Admin mất quyền `tokens` không đọc được thông báo thanh toán cũ.
- `POST /api/notifications/read` nhận `{ids}` tối đa 50 ID, cần CSRF, chỉ cập nhật bản ghi đúng chủ/vai trò. Gửi lặp an toàn. Không đánh dấu thông báo mới chưa được tải. Gia sư khóa vai trò vẫn đọc và đánh dấu thông báo của mình; tài khoản bị vô hiệu hóa bị chặn.
- `NotificationBell` ở SiteHeader, AdminLayout và ConsoleLayout hiển thị badge chưa đọc, danh sách phân trang mới nhất trước, trạng thái trống/lỗi/thử lại, đánh dấu đã đọc, Escape/click ngoài để đóng và mở màn hình liên quan. Cache và trạng thái tách theo tài khoản/vai trò. Trạng thái đọc lưu ở MongoDB, đồng bộ các tab sau commit.
- Realtime cập nhật ngay, lịch phía trình duyệt mỗi 30 giây khi trang đang hiển thị và lúc quay lại trang lấy bù từ DB. Không cài cron hệ điều hành hoặc chạy background worker mới; đóng trang sẽ dừng lịch nhưng thông báo vẫn được lưu để tải khi mở lại.
- Hai danh sách Admin hiện nhãn sandbox; đơn sandbox không đi vào đối soát thủ công. [Biên bản](../sessions/2026-12-26-uc4-sandbox-thong-bao.md).

## 27/12/2026 · UC10 · Xét phản ánh

Danh sách `/admin/cases` mở trang `/admin/cases/:id` có Quay lại; cùng route đọc được bản ghi cũ và có primaryGroup. Trái là cáo buộc, chứng cứ xem tại chỗ và giải trình; phải là mức cũ/mới, kết luận gửi người dùng và ghi chú nội bộ. Khung phải ghim và cuộn riêng ở desktop, xếp dọc trên mobile. Nhận xử lý trước khi kết luận, xem trước cập nhật theo lựa chọn, ban hành qua modal xác nhận. Giữ đảo, yêu cầu bổ sung, gộp vụ và phân loại Khác.

`GET /api/admin/report-accounts?q=&role=` cần `cases`, tìm tên không dấu, tối đa 20 tài khoản active thuộc vai trò. Chỉ trả id/name/displayName/role; form không yêu cầu ObjectId. Mã ngắn là nhãn hiển thị, UUID vẫn dùng nội bộ và trong URL.

Cấu hình `/admin/report-policies` dùng bảng gọn, bấm dòng mở khung sửa từng lý do, nội dung và bằng chứng là textarea. Mẫu theo UC10.7; bản đã công bố bất biến, sao chép sang bản nháp; công bố/ngừng áp dụng cần xác nhận. Chưa công bố chính sách phù hợp thì API quyết định trả 409. Không tự kích hoạt chính sách trong môi trường thật.

Mỗi admin active nhận một thông báo mới theo vụ kể cả offline. Quyền mở chi tiết vẫn cần cases. [Kiểm chứng và chênh lệch mẫu](../sessions/2026-12-27-uc10.md).

## 30/12/2026 · Quy chuẩn thao tác và bố cục

Header 64px với menu tài khoản chứa email/đăng xuất. Sidebar navy, nội dung dùng chiều rộng còn lại. Các cột thao tác dùng một ActionMenu có portal, hỗ trợ bàn phím/focus và không kích hoạt click dòng. Các dòng có handler xem chi tiết hỗ trợ Enter/Space; tài khoản, kết nối, hỗ trợ và xác minh dùng drawer tái sử dụng dữ liệu/handler cũ. Ô ngày hiển thị dd/mm/yyyy và gửi ISO cho API. ID dài của tài khoản bỏ khỏi bảng. Nhãn Chưa xóa mềm đổi Đang sử dụng, giữ nguyên giá trị lọc backend. Quản trị bài đăng tách xem chi tiết với chỉnh sửa, giữ soft delete và các xác nhận cũ.

## 30/12/2026 · Danh sách nhận xét gọn

Nhận xét công khai ở /admin/cases?tab=reviews có bốn tab trạng thái, ô Tìm nhận xét và các mục ngắn (gia sư, phụ huynh, sao, nội dung, cảnh báo). Ẩn và Cho phép/Giữ nhận xét hiện trực tiếp; thao tác vô hiệu/khôi phục điểm trong menu. Drawer dùng EvidenceViewer được xác thực, hiện snapshot và lịch sử. Mọi quyết định phải ghi lý do; kiểm tra phiên bản nhận xét, số lần có báo cáo và quyết định để tránh ghi đè. Việc giữ/ẩn văn bản không tự thay điểm hoặc Token. Header điện thoại giữ một hàng 64px; CSS nút mặc định không còn ghi đè nút/tab có kiểu riêng. [Chi tiết triển khai và kiểm thử](../sessions/2026-12-30-uc10-danh-gia-khang-nghi.md).

## 30/12/2026 · Tên thương hiệu

Sidebar và trang đăng nhập nội bộ hiển thị Educonnect+. Sidebar tiếp tục giữ nhãn Quản trị nội bộ; slogan đầy đủ được khôi phục ở cụm logo header/footer Client. Không đổi route, quyền hoặc dữ liệu tên người quản trị hiện có. [Biên bản](../sessions/2026-12-30-brand-slogan.md).
