# UC1 · Tài khoản

**Phụ trách** — Thi. [Yêu cầu UC1](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — AuthContext.jsx, User.js, AccountProfilePage.jsx. Đã có phiên và một role.

## Trách nhiệm và dữ liệu trao đổi

Quản lý danh tính, hồ sơ theo vai trò và bảng giá. Cung cấp hồ sơ riêng cho chủ tài khoản, dữ liệu công khai đã lọc cho UC3/7.

## Trạng thái và tác động cần triển khai

Khách → đăng ký → đăng nhập → chọn vai trò đã có. Thêm vai trò qua hoàn thiện hồ sơ. Cập nhật hồ sơ làm mới thông tin hiển thị.

## Quy tắc bất biến

Đổi vai trò phải nạp lại dữ liệu đúng tư cách. Không tự cấp admin, không tự kết nối hoặc chuyển số dư giữa vai trò.

## Trường hợp biên và nghiệm thu

Email trùng sau chuẩn hóa, User cũ chỉ có role, chưa có giá từng lớp, phiên cũ sau đổi quyền. Kiểm tra người dùng cũ vẫn vào đúng dashboard và sửa hồ sơ.

## Tiến độ

17/12/2026 · [Tạm dừng UC1](../sessions/2026-12-17-uc1-ho-so.md). Đã phác thảo schema hồ sơ thứ hai và bảng giá. Luồng đang chạy vẫn dùng một vai trò. Chưa nối API, UI hoặc kiểm thử tích hợp.

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

HomePage và TutorCard đọc tóm tắt từ máy chủ. Mỗi ID gia sư xuất hiện tối đa một lần. Thử danh sách thiếu ứng viên mới và đủ 9+1. Hồ sơ công khai hiển thị R, N, G/N. Trang riêng xem P, thành phần và thời gian tính.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Thẻ chỉ cần R và N. Trang chi tiết dùng criteriaSummary với mẫu số riêng từng dòng. Trang cá nhân hiển thị phân rã P cho gia sư hoặc C cho phụ huynh.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)

## 18/12/2026 · [Phiên UC1](../sessions/2026-12-18-uc1-vai-tro.md)

Đã tách hồ sơ theo phiên. User.role và profile gốc giữ nguyên. otherProfile chỉ dành cho Client còn lại. Hồ sơ cũ giữ giá đơn, bảng offers mới không tự suy diễn. Thêm hồ sơ cần khu vực, gia sư thêm dòng giá. Chặn tự cấp Admin, hai lệnh tạo cùng lúc chỉ một thành công.

Còn mở — Chờ kênh gửi liên kết khôi phục, ảnh đại diện, dữ liệu xếp hạng UC10 và phê duyệt chính sách.

## 18/12/2026 · [Phiên UC1](../sessions/2026-12-18-uc1-khoi-phuc.md)

Thêm luồng khôi phục có điều kiện, mã ngẫu nhiên dùng một lần, lưu digest và hạn 15 phút, thu hồi phiên cũ bằng sessionVersion. Dashboard ưu tiên bảng giá. UC2 sửa regex tránh chặn câu kế tiếp.

Còn mở — Chưa có nhà cung cấp email, không gửi thư thật.


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Form chọn vai trò → tạo tài khoản → gia sư hoàn thiện ảnh, CCCD và CV → xem trước → gửi duyệt. Thêm vai trò đi qua cùng form. Quay lại khi đang dở phải thấy tài liệu đã lưu và trạng thái. Không cho chọn vai trò để tự duyệt. Phụ huynh không bị hỏi CCCD hoặc CV của gia sư. Xem mục 3.2 spec cho trang đầu, menu và chuyển vai trò. Kiểm tra tải lại và Back sau logout. Không render dữ liệu phiên cũ kể cả một khung hình.

## [18/12 · Gỡ nguồn minh họa](../sessions/2026-12-18-uc1-go-demo.md)

App bỏ /demo và DemoProvider. Bỏ features/demo (store, persona, reducer, test, panel, chat, kịch bản, Token), DemoPage, FixtureNotice, publicData, filterTutors và test. Giữ danh mục subjects, chuyển CSS chat sang pair-chat. Bản sao 14 file đã so hash ở thư mục tạm ngoài repo. Không đổi DB. Chờ API danh mục và bài thật.

## [19/12 · Điều hướng theo phiên](../sessions/2026-12-19-uc1-client.md)

Khách giữ trang chủ, phụ huynh vào tìm kiếm, gia sư vào nhu cầu. Menu desktop/mobile, sidebar và dữ liệu riêng gắn id và role. Đổi phiên báo tab khác đọc lại. Admin tách ở bước 7. Kiểm tra đổi vai trò và Back trong vòng tích hợp.

## [19/12 · Hồ sơ gia sư](../sessions/2026-12-19-uc8-tai-lieu.md)

Đăng ký rồi xác thực phiên để lưu nháp chân dung, hai mặt CCCD, CV. Bắt buộc đủ bộ mới gửi, tách chứng chỉ. Nhận xử lý độc quyền trước khi đọc bản gốc. Chỉ công khai bản thu nhỏ sau kiểm tra thủ công. Giữ quyết định cũ, yêu cầu bảng giá và khu vực khi nhận kết nối mới. Chưa quét malware, chưa kiểm camera thiết bị thật, hồ sơ cũ chưa hồi tố.

## [19/12 · Quản trị theo quyền](../sessions/2026-12-19-admin-van-hanh.md)

Tách đăng nhập và layout Admin. Thêm dashboard tài chính theo tháng Việt Nam, tài khoản hai vai trò, khóa/xóa mềm/khôi phục có chặn, duyệt hồ sơ, CRUD bài, tra cứu kết nối, phiếu hỗ trợ, FAQ, kiểm tra sổ, nhật ký. Có cấu hình lý do theo phiên bản. Tiếp nhận vụ từ kết nối, chứng cứ riêng, giải trình, quyết định, đảo và bồi hoàn tách bước thực thi. Chưa có nguồn đảo tiền, email, OCR hoặc quét mã độc. Chưa hoàn thiện nhiều mục trong một vụ, ảnh hưởng K/D/C và worker điểm, vụ từ bài/hồ sơ, danh sách phức tạp và mọi thao tác trên mobile. Không kích hoạt chính sách mẫu.

## [19/12 · Kiểm thử tích hợp giao diện](../sessions/2026-12-19-ui-e2e.md)

Chrome tách phiên trên DB replica set tạm, đăng ký hai vai trò Client, duyệt bằng Admin, tạo nhu cầu, gửi hai chiều, đóng và xác nhận, kết thúc, phiếu cuối, logout và chuyển vai trò. Kết quả ví khả dụng/giữ/dùng 2/0/0 → 1/1/0 → 2/0/0 → 1/1/0 → 1/0/1. Một lớp đã nghỉ, một phiếu cuối, năm dòng sổ tính cả mua trong test. Chưa chạy Atlas, deploy, WSS production, Vite proxy thực, camera thật, mất ACK có chủ đích, đo tải, mọi biến thể Admin hay kiểm ảnh bằng mắt. Admin còn thiếu thống kê/hiệu ứng UC10 chi tiết và gộp từng phần. API hồ sơ/bài đã bổ sung sau phiên Admin.

## [20/12 · Admin · Đối chiếu tài khoản và khôi phục bài](../sessions/2026-12-20-admin-kiem-soat.md)

Thẻ tổng tài khoản mở danh sách Client duy nhất theo quyền. Hàng chờ gồm cả tài liệu phụ và cập nhật số sau thao tác. Xóa theo vai trò kiểm tra cả bồi hoàn đang xử lý. Khôi phục đúng trạng thái bài trước khi xóa mềm, giữ mốc công khai. Cần chạy lại Vite có kiểm tra trung gian. Hàng chờ chưa có nguồn đảo tiền.

## [20/12 · UC2 · Mất ACK, xét duyệt và phiên nhiều tab](../sessions/2026-12-20-uc2-ack.md)

Ngắt đường truyền sau khi MongoDB commit, trước ACK, gửi lại cùng requestId và kiểm tra cả hai cửa sổ. Chặn vào phòng và phát tin cho phiên sai quyền. Giữ kết quả mới nhất khi đổi phòng, đăng xuất hoặc đổi vai trò. Phân biệt nhận xử lý với ghi quyết định, xác nhận HTTP và trạng thái verified trước khi thử kết nối. Giữ nguyên điều kiện cấp quyền và CSRF, không đổi schema. Chưa kiểm nhiều instance, WSS production, tải cao, quét malware hay outbox khi tiến trình dừng đột ngột.

## [20/12 · UC8, UC9 và UC10 · Giải trình khi bị khóa vai trò](../sessions/2026-12-20-uc8-giai-trinh.md)

Khi đủ bốn vụ, khóa vai trò gia sư. Vẫn cho đọc thông báo, sổ riêng và vụ của mình, bổ sung chứng cứ, khiếu nại, gửi phiếu hỗ trợ và chuyển sang vai trò còn hiệu lực. Khóa toàn tài khoản vẫn chặn mọi quyền này. Không mở quyền mua, xác nhận hoàn, đăng bài, nhắn tin hoặc kết nối. Admin giới hạn mở mục đầu tiên được cấp. Phản hồi và hoàn tất phiếu ghi notification cùng transaction theo người và vai trò. Không đổi công thức hay tự cộng Token. Chưa cấu hình chat hỗ trợ, hotline, email ngoài hệ thống. Cần kiểm thử tải lớn và các thiết bị thật.

## Tích hợp ngày 20/12/2026

assignedRolesOf giữ vai trò đã gán cho thao tác khôi phục. rolesOf và activeRolesOf loại vai trò đã xóa mềm khỏi đăng nhập, chuyển vai trò và xử lý request. Cả hai màn quản trị gọi checkRoleDeleteBlockers, kể cả khi còn yêu cầu hoàn Token. Thay đổi quyền làm mất hiệu lực phiên cũ. Khóa gia sư do vi phạm giữ quyền xem sổ và khiếu nại, tách biệt với khóa toàn tài khoản.

AuthProvider dùng duy nhất một BroadcastChannel edu-session cho mỗi tab. Đăng nhập, đăng xuất và chuyển vai trò cập nhật tab đang thao tác rồi thông báo các tab khác nạp lại phiên. Tab gửi không tự xóa phiên hay ngắt kết nối vừa tạo.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md).
