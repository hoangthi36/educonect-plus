# UC10 · Đánh giá và khiếu nại

**Phụ trách** — Duy Anh. [Yêu cầu UC10](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — ScenarioTools.jsx mô phỏng kịch bản cũ. Chưa có luồng phán quyết thật.

## Hồ sơ công khai theo UC10.6

Hiện Rating một chữ số thập phân và N phiếu đại diện hợp lệ. Số nhận xét có thể khác N. Rating được ghi nhận tự động, không chờ gia sư/Admin duyệt. API chỉ công khai văn bản được đồng ý chia sẻ và có trạng thái approved; nhận xét hợp lệ được phân loại tự động, chỉ các ngoại lệ chờ Admin. Lọc phiếu đã gỡ, thiếu sao hoặc có thông tin liên hệ trước khi phân trang. Che tên phụ huynh và tải ba nhận xét mỗi lần, mới nhất trước. Giữ điểm từng tiêu chí và trọng số trong hệ thống.

## Trách nhiệm và dữ liệu trao đổi

Quản lý đánh giá, phản ánh, bằng chứng và giải trình. Cung cấp điểm ưu tiên UC3/7, gửi quyết định cho UC5/8.

## Trạng thái và tác động cần triển khai

Lớp đang dạy nhận nhắc theo kỳ. Khi nghỉ chỉ còn yêu cầu cuối. Vụ việc từ tiếp nhận đến xác minh, kết luận, thực thi và hoàn thành. Chờ thực thi nếu cập nhật lỗi.

## Quy tắc bất biến

Bồi hoàn cần xác nhận cả hai phía, đủ bằng chứng và admin duyệt. Chỉ tính phản ánh có căn cứ. Tách đánh giá công khai khỏi chứng cứ riêng.

## Trường hợp biên và nghiệm thu

Thử nghỉ ngay trước kỳ nhắc, bỏ qua đánh giá, bác đơn, từ phản ánh hợp lệ thứ ba sang thứ tư, hoàn lỗi rồi thử lại. Kiểm tra không tính hai lần cùng vụ việc.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Sở hữu công thức, phiên bản và xử lý khiếu nại. Một cặp một phiếu đại diện. Khi sửa, gỡ, thay đổi kết luận, hết phạt hoặc thay đổi bộ đếm K, tính lại từ nguồn cho đúng tài khoản. Admin xem chênh lệch và mã lý do. Thử đồng thời, truy vấn lặp, hết hạn đúng mốc, đảo quyết định, tài khoản mới và các ngưỡng tier.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Đọc UC10.6–10.8 trước khi triển khai. Lưu phiếu có cấu trúc, xử lý FEEDBACK_ONLY, chọn phiếu đại diện và tổng hợp từng tiêu chí. Tách tiếp nhận tố cáo, phân loại, giải trình, quyết định và thực thi. Thử thiếu chứng cứ từng mục, vụ trùng, đảo một phần và mục Khác.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Nối biểu mẫu và bằng chứng thật với [hàng chờ Admin](admin.md). Cấu hình theo phiên bản và vai trò, xử lý mục Khác theo UC10.8. Chỉ cập nhật điểm sau quyết định hợp lệ. Khi đảo quyết định, tính lại từ dữ liệu gốc. Tránh xử phạt hoặc hoàn hai lần. Không kích hoạt hệ số chưa duyệt.

## [19/12 · Quản trị theo quyền](../sessions/2026-12-19-admin-van-hanh.md)

Tách đăng nhập và layout Admin. Thêm dashboard tài chính theo tháng Việt Nam, tài khoản hai vai trò, khóa/xóa mềm/khôi phục có chặn, duyệt hồ sơ, CRUD bài, tra cứu kết nối, phiếu hỗ trợ, FAQ, kiểm tra sổ, nhật ký. Có cấu hình lý do theo phiên bản. Tiếp nhận vụ từ kết nối, chứng cứ riêng, giải trình, quyết định, đảo và bồi hoàn tách bước thực thi. Chưa có nguồn đảo tiền, email, OCR hoặc quét mã độc. Chưa hoàn thiện nhiều mục trong một vụ, ảnh hưởng K/D/C và worker điểm, vụ từ bài/hồ sơ, danh sách phức tạp và mọi thao tác trên mobile. Không kích hoạt chính sách mẫu.

## [19/12 · Nhiều mục và nguồn phản ánh](../sessions/2026-12-19-uc10-nguon.md)

Bổ sung phản ánh từ bài và hồ sơ ngoài kết nối. Từng mục có thời điểm, mô tả và bằng chứng riêng. Chỉ xét hoàn qua lớp. Chọn kết luận từng mục, lọc mã chính hoặc phụ và giữ một hiệu ứng theo vụ. Không chấm điểm khi không có chính sách hiệu lực. Chưa xử lý gộp từng phần nhiều đơn, phân loại lại Khác, bằng chứng chọn từ tin nhắn, tính K/D/C hoặc chuyển khiếu nại sang chính sách mới.

## [20/12 · UC10 · Chứng cứ tin nhắn và phân loại Khác](../sessions/2026-12-20-uc10-tin-nhan.md)

Tiếp tục phần đang dở ngày 19/12. Người trong cặp chọn tin văn bản làm bằng chứng riêng. Chỉ người xét đúng vụ được tải qua nhánh xét phản ánh. Quyền refunds có đường tải riêng trên đơn bồi hoàn. Khi phân loại Khác, lưu mã gốc, tra chính sách theo vai trò và ngày xảy ra. Chưa có chính sách hiệu lực thì mức 0. Chưa triển khai nhóm sự việc và xem trước tác động ở bước này.

## [20/12 · UC10 · Xem trước và gộp sự việc](../sessions/2026-12-20-uc10-tac-dong.md)

Admin kết luận theo mục, gộp vào vụ có cùng tài khoản và vai trò hoặc tách vụ. Giữ mốc quyết định cũ, lấy mức cao nhất còn căn cứ theo từng sự việc, xử lý đảo trong giao dịch. Preview K, D, C chỉ để đối chiếu. Chỉ vụ có chính sách hợp lệ mới vào bộ đếm khóa gia sư. Bồi hoàn kiểm tra bút toán gốc. Chưa bật hệ số điểm công khai. Chưa có worker xếp hạng, chưa xử lý hồi tố dữ liệu cũ.

## [20/12 · UC5 và UC10 · Đối chiếu bồi hoàn](../sessions/2026-12-20-uc5-boi-hoan.md)

Cả hai phía xác nhận. Admin kiểm tra chứng cứ, duyệt rồi thực thi riêng trong giao dịch. Mở lại đúng mã sổ, xác minh mã tham chiếu và không ghi hai lần. Tệp bổ sung thuộc từng vụ. Đếm sự việc theo incidentId, phân trang theo đơn. Không đối soát với ngân hàng thật. Chưa kiểm thử tải hoặc nhiều instance.

## [20/12 · UC8, UC9 và UC10 · Giải trình khi bị khóa vai trò](../sessions/2026-12-20-uc8-giai-trinh.md)

Khi đủ bốn vụ, khóa vai trò gia sư. Vẫn cho đọc thông báo, sổ riêng và vụ của mình, bổ sung chứng cứ, khiếu nại, gửi phiếu hỗ trợ và chuyển sang vai trò còn hiệu lực. Khóa toàn tài khoản vẫn chặn mọi quyền này. Không mở quyền mua, xác nhận hoàn, đăng bài, nhắn tin hoặc kết nối. Admin giới hạn mở mục đầu tiên được cấp. Phản hồi và hoàn tất phiếu ghi notification cùng transaction theo người và vai trò. Không đổi công thức hay tự cộng Token. Chưa cấu hình chat hỗ trợ, hotline, email ngoài hệ thống. Cần kiểm thử tải lớn và các thiết bị thật.

## [20/12 · Admin · Theo dõi uy tín và trạng thái khóa](../sessions/2026-12-20-admin-uy-tin.md)

Hiện tài khoản gia sư kể cả khi chưa có kết quả, trạng thái chờ tính, số vụ và khóa hiện tại độc lập với điểm đã tính. Đọc tối đa 30 thay đổi gần nhất, phân trang 20 gia sư theo ngày tạo, lọc mã và trạng thái qua URL. Định dạng ngày giờ Việt Nam, bút toán và thành phần thay vì xuất JSON thô. Không ghi điểm hoặc khởi chạy worker. Không bật công thức UC10 v2, chưa có worker tổng hợp và backfill. Chưa đo chi phí truy vấn trên dữ liệu lớn.

## [20/12 · Admin · Chống tạo trùng và bàn giao](../sessions/2026-12-20-admin-tao-moi.md)

Tách thao tác tạo bài theo chủ, FAQ và bản nháp mã phản ánh. Dùng requestId giữ suốt một lần mở form và ghi adminCreationRequests cùng bản ghi nghiệp vụ và adminAudit trong một transaction. Lưu mã tham chiếu và dấu kiểm nội dung, không sao chép biểu mẫu hoặc mật khẩu. Gửi lại cùng khóa trả đúng id đã ghi, khác nội dung báo xung đột. Không tự cấp quyền công bố hay kích hoạt chính sách. Chưa đặt hạn xóa khóa. Client tích hợp riêng phải truyền requestId khi tạo ở ba API trên. Còn các giới hạn hạ tầng và quyết định ở phần bàn giao.

## Tích hợp ngày 20/12/2026

Hai loại vụ việc được phân biệt theo primaryGroup. Endpoint nhận bằng chứng kiểm tra phiên, vai trò và CSRF trước khi xác định loại. scoringCases quy đổi hai loại khi tính điểm, loại vụ đã đảo hoặc hết hiệu lực, tránh tính trùng cùng sự việc. Phiếu và thay đổi kiểm duyệt ghi rankingJobs trong transaction. ENABLE_REVIEW_WORKER mặc định tắt theo mục 4 của spec. Cờ này điều khiển nhắc đánh giá nền và tự tính lại điểm khi đọc, gửi hay kiểm duyệt. Vẫn có thao tác tính lại riêng cho Admin đủ quyền accounts và ranking. Không bật trên dữ liệu thật khi chưa chốt chính sách.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md).

## 27/12/2026 · UC10 · Thông báo, quyết định và giao diện

`notifyCaseAdmins` lưu đúng một thông báo theo vụ/admin đang active trong cùng transaction của cả hai nhánh tố cáo. Socket.IO chỉ báo thay đổi sau commit; đăng nhập sau đọc lại DB. Chuông admin mở `/admin/cases/:id`. Hai loại bản ghi cũ/mới vẫn giữ schema và endpoint ghi tương ứng.

`planCaseDecision` dùng chung cho xem trước và ban hành ở nhánh có `primaryGroup`; xem trước chi tiết bám lựa chọn có căn cứ, thay vì lấy `pending` thành mức 0. Tính D/K/C bằng các hàm ranking hiện có. Chỉ T02 có xác nhận dừng dạy trái thỏa thuận mới tính K. Mục Khác mức 0 không làm tăng bộ đếm khóa. Không có chính sách đã công bố phù hợp ngày xảy ra thì không ban hành; nhánh cũ kiểm tra bản chính sách tồn tại thật. Người quyết định phải là người nhận xử lý; khóa version giữ nguyên.

`reportCatalog.js` là mẫu duy nhất theo UC10.7 cho T01–T07/P01–P06. Không sửa dữ liệu chính sách đã công bố. [Bảng chênh lệch đầy đủ](../sessions/2026-12-27-uc10.md).

Form React ba bước Lý do → Bằng chứng → Xem lại dùng chung hai vai trò, lỗi dưới ô, chọn tin nhắn hoặc kéo thả JPG/PNG/PDF. Modal qua portal, header/footer cố định và chỉ cuộn thân. Phiếu định kỳ và cuối dùng cùng 5 dòng sao, chưa đủ cơ sở và lựa chọn chia sẻ. Hồ sơ hiển thị 5 tiêu chí với trạng thái chưa có dữ liệu; điểm ưu tiên chỉ chủ gia sư/admin đủ quyền đọc.

Đã chạy test liên quan và kiểm tra Chrome 1366/390 cho phụ huynh, gia sư, admin trên DB cô lập; không bật công thức/worker hay công bố chính sách thật. Chi tiết lệnh và giới hạn ở [biên bản](../sessions/2026-12-27-uc10.md).

## 30/12/2026 · Chính sách một bước và kiểm duyệt kết hợp

Trang Tố cáo và khiếu nại gồm ba tab. Chính sách mở drawer theo quyền policies; route cũ /admin/report-policies vẫn mở drawer. Nút Tạo vụ việc không xuất hiện ở tab nhận xét. Mẫu chỉ được áp dụng sau xem trước và xác nhận, không tự công bố các nháp cũ. POST apply tạo/công bố bản mới và lưu changeSummary trong một transaction, khóa theo vai trò, requestId chống gửi lặp, kiểm tra sourcePolicyId/editVersion chống ghi đè. Bản trước được lưu trữ; quyết định cũ và cách chọn chính sách tại thời điểm sự việc giữ nguyên.

Rating và Comment độc lập. refreshTutorRating dùng nguyên selectRepresentativeReviews/computeCriteriaSummary, cập nhật riêng S/N/G, sao và thống kê tiêu chí; không bật worker và không tự đổi priorityScore. Nhận xét đồng ý chia sẻ được phân loại tại backend: hợp lệ tự công khai; chứa liên hệ/địa chỉ bị chặn để sửa; dấu hiệu ngôn ngữ/nhạy cảm/spam chờ duyệt. Từ khóa chỉ tạo hàng chờ, không xử phạt hoặc kết luận cáo buộc. Nhận xét tiêu cực không tự bị chặn.

Báo cáo nhận xét tạo reviewReports và cờ hậu kiểm, chống trùng mỗi người/nhận xét; không tự xóa/ẩn hoặc đổi Rating. Admin có thể ẩn hoặc khôi phục văn bản. Vô hiệu hóa đánh giá là thao tác riêng, bắt buộc lý do và căn cứ fraud/wrong_subject/ineligible, ghi audit và tính lại sao; không loại điểm chỉ vì nhận xét bị ẩn. Phụ huynh sửa riêng comment với commentVersion, giữ scoreUnits và một review gốc.

## 30/12/2026 · Điểm tự ghi nhận và kháng nghị nhận xét

Kế hoạch UI/UX duy nhất đã gom trong mục cuối của [spec](../spec.md). Giao diện và quyền đánh giá theo bổ sung đã được người dùng yêu cầu triển khai, xem [biên bản](../sessions/2026-12-30-uc10-danh-gia-khang-nghi.md).

- Phiếu định kỳ/cuối chấm đủ ít nhất ba tiêu chí có sao được tính ngay; nhận xét là tùy chọn. Phiếu cuối dưới ba tiêu chí có sao vẫn cần phản hồi/lý do. Không thay thang 60, ngưỡng ba tiêu chí, phiếu đại diện hoặc Ranking worker.
- Nhận xét hợp lệ (kể cả 1 sao/tiêu cực) tự công khai nếu đồng ý chia sẻ. Liên hệ/địa chỉ cần sửa, nhạy cảm/xúc phạm/spam/cáo buộc nghiêm trọng chuyển kiểm tra. Nhãn Cáo buộc cần xác minh không khẳng định đúng/sai và không áp phạt. Dữ liệu criteria-v2/schemaVersion 2 đang pending, chưa có xử lý thủ công/cờ/lý do/báo cáo được phân loại an toàn khi đọc; giữ hàng chờ có dấu vết xử lý, phiếu cũ stars và dữ liệu riêng.
- Gia sư xem Đánh giá về tôi ở Lớp học hoặc Hỗ trợ. Kháng nghị đúng nhận xét về mình, cần lý do và tối đa ba tệp JPG/PNG/PDF (3 MB/tệp) hoặc tham chiếu bằng chứng. Dùng lại reportEvidence; kiểm tra uploaderId/uploaderRole, chưa gắn vụ/kháng nghị khác. API hồ sơ công khai không trả tệp, người báo cáo, phản hồi riêng hoặc lịch sử xử lý.
- reviewReports lưu kind, status open/resolved, phiên bản và snapshot văn bản/sao lúc gửi. Chống trùng người/nhận xét/phiên bản bằng khóa cố định. Gửi báo cáo/kháng nghị không tự ẩn văn bản, không bỏ phiếu, không tạo vụ vi phạm/phạt hoặc bồi hoàn.
- Admin có bốn tab Chờ duyệt/Bị báo cáo/Đã công khai/Đã ẩn, tìm kiếm và danh sách gọn. Đã ẩn bao gồm rejected để không giấu các nhận xét cần sửa. Ẩn/Cho phép/Giữ nhận xét là nút trực tiếp; xem chi tiết, vô hiệu/khôi phục điểm qua menu. Không có Tạo vụ việc trong tab nhận xét. Drawer hiển thị lý do, tệp, snapshot cũ khi văn bản đã sửa và lịch sử.
- Mọi quyết định thủ công cần lý do; UI gửi commentVersion/reportRevision/moderationVersion để API trả 409 nếu nội dung hoặc hàng báo cáo đổi. Lưu moderationHistory, giải quyết reviewReports và adminAudit cùng transaction. Vô hiệu hóa vẫn phải có căn cứ fraud/wrong_subject/ineligible; ẩn văn bản không thay Rating. Khôi phục điểm xóa căn cứ vô hiệu hiện hành, lịch sử vẫn giữ.
- Thông báo cho Admin có quyền cases khi có báo cáo; khi có kết quả, phụ huynh/gia sư nhận thông báo đúng vai trò. Gia sư mở /support?reviews=1, phụ huynh mở Lớp học. Quyền cases bị thu hồi không còn đọc được thông báo báo cáo nhận xét. Invalidation sau commit và sự kiện client làm mới danh sách sau gửi/sửa phiếu.
- Gia sư bị khóa vai trò vẫn đọc /api/reviews/mine, tải bằng chứng của mình và gửi kind=appeal đúng nhận xét của mình; giới hạn API chủ sở hữu/CSRF giữ nguyên. Không mở lại quyền chat, kết nối, Token hay kiểm duyệt. Khóa toàn tài khoản vẫn chặn.

Giới hạn: từ khóa chỉ sàng lọc, chưa tích hợp dịch vụ xác minh nội dung. Danh sách nhận xét của người dùng tối đa 50; truy vấn Admin/phân loại dữ liệu cũ cần đo tải trước khi mở rộng quy mô. Các client cũ chưa gửi ba version của quyết định vẫn tương thích; UI hiện hành luôn gửi. Không tự backfill hàng đợi đã có quyết định hoặc khởi chạy worker chính sách trên dữ liệu thật.
