# Educonect+ · Kiến trúc và triển khai

[Đặc tả](spec.md) · [Quy tắc và prompt](agent.md) · [API và hàm](symbol-index.md) · [Module](modules/) · [Biên bản](sessions/)

## CI/CD · 28/12/2026

`.github/workflows/ci.yml` kiểm tra push/PR của `integration` và `main`: lockfile install, lint, tests với DB tạm, React build và production smoke. `render.yaml` định nghĩa Web Service Node Free Singapore trên nhánh `integration`, chỉ auto-deploy code khi CI checks đạt. OTP/email, payment sandbox và review worker giữ false; DB online nhập trực tiếp vào Render, session secret sinh trên nền tảng. Production dùng URL Render cung cấp khi không có APP_ORIGIN; APP_ORIGIN rõ ràng vẫn ưu tiên cho tên miền riêng. Lần tạo service đầu tiên và manual/Blueprint deploy được xác nhận riêng. [Thiết lập và vận hành](modules/deployment.md).

## Kiến trúc mục tiêu 18/12/2026

React + Vite và React Router có ba nhánh PublicLayout, ClientLayout theo vai trò và AdminLayout độc lập. Giữ npm workspaces, Node 22, Express, Mongoose, MongoDB và phiên máy chủ. UC2 trên Node dùng [Socket.IO](modules/connections.md). Kiểm kê mã local trước khi triển khai.

28/12/2026 · UC1 tạm chạy luồng không OTP để thử deploy: `ENABLE_EMAIL_OTP=false` mặc định cho mọi môi trường. Register trả 201 user chưa xác minh và chuyển về login; không gửi email hoặc tạo challenge. Login đúng mật khẩu mở tài khoản đăng ký dở bằng cách bỏ `registrationPending` và challenge cũ, không gán `emailVerifiedAt`. Guard tài khoản khóa, quyền, phiên, CSRF và giới hạn đăng ký/đăng nhập giữ nguyên. Mã Gmail SMTP/Nodemailer được khôi phục và giữ lại kèm comment trong `services/gmail.js`, `services/emailVerification.js`, `routes/authRoutes.js` và `app.js`. Chỉ khi cờ true mới đọc cấu hình Gmail, tạo adapter, đăng ký endpoint OTP và chạy luồng 202/challenge; `config.gmail=null` khi tắt. Delivery recovery cũng không được tự nối khi tắt nên không gửi thư thật. Không còn adapter hoặc cấu hình Brevo HTTPS. Không đổi schema/DB thật. Xem [chế độ thử deploy và bật lại SMTP](modules/accounts.md).

~~~mermaid
flowchart TD
  UI[React] -->|REST| API[Express]
  UI -->|WebSocket| IO[Socket.IO]
  IO --> S[Phiên và quyền]
  API --> S
  S --> B[Nghiệp vụ dùng chung]
  B --> DB[(MongoDB)]
  B -->|Sau commit| IO
~~~

server/src/realtime.js gắn Socket.IO vào cùng HTTP server chạy lâu dài trong server/src/server.js. Dùng chung session middleware và kho phiên với Express. Dev cấu hình Vite proxy /socket.io với ws=true trước SPA fallback. Giữ /api. Nếu chuyển tiếp cùng origin, không làm sai Origin thực của trình duyệt. Production ưu tiên một Node phục vụ cả client/dist, API và wss qua HTTPS. Nếu tách hosting frontend, định tuyến /socket.io tới dịch vụ hỗ trợ Upgrade, kiểm chứng cookie, Origin, TLS, timeout và phiên dùng chung. Không coi rewrite REST đã bảo đảm WebSocket. Nếu nhiều instance, cần adapter liên tiến trình và chuyển sự kiện từ mọi tiến trình ghi tới gateway. Khôi phục từ MongoDB khi mất sự kiện.

Tách cache theo accountId và vai trò, dọn khi đổi phiên. Mỗi component nghiệp vụ phải truy được về API, quyền và dữ liệu lưu. Admin tổng hợp ở backend, phân trang, chiếu trường theo quyền. Không tải toàn bộ người dùng về trình duyệt để tính dashboard. Xem [Admin](modules/admin.md).

26/12/2026: namespace Socket.IO mặc định nhận thêm phiên Admin để phát invalidation thông báo vào phòng `admin:<id>`; `roomAccess` vẫn chặn Admin tham gia chat Client. `notifications` tiếp tục là nguồn bền vững; API `/api/notifications` phân trang theo `(createdAt, _id)` giảm dần và lưu `readAt` trực tiếp trên bản ghi. Chuông dùng chung ba header, lấy bù mỗi 30 giây khi trang hiển thị; đây là lịch đồng bộ phía trình duyệt, không phải cron nền trên server và không tạo bản sao/digest thông báo. Chỉ mục người nhận/vai trò/thời gian được tạo khi gắn realtime trên Node thường trực.

## Chạy và xác minh môi trường

- **Local** — từ root, dùng Node theo `.nvmrc`, chạy `npm ci --include=dev`. Chỉ khi thiếu .env mới sao chép .env.example. Đặt MONGODB_URI cho DB dev, SESSION_SECRET riêng ít nhất 32 ký tự, APP_ORIGIN khớp origin Vite, ví dụ http://127.0.0.1:5173. Chạy `npm run dev`. Vite chuyển /api đến 127.0.0.1:3000.
- **Kiểm tra** — `npm run lint`, `npm test`, `npm run build`. Đọc điều kiện DB của test trước khi chạy. Dùng DB kiểm thử tách biệt. `npm run test:auth` gọi bộ test server. Xem server/scripts/smokeProduction.mjs trước khi chạy `npm run test:production`. Lệnh `npm run seed:admin` dùng ADMIN_EMAIL, ADMIN_PASSWORD và ADMIN_NAME tùy chọn, chỉ chạy khi có yêu cầu cấp tài khoản.
- **Vercel** — chọn root repository theo vercel.json. Build client/dist. Rewrite /api trước SPA fallback, truyền __path cho handler khôi phục URL. Handler tái dùng khởi tạo khi có thể, trả 503 khi khởi tạo lỗi. Đặt APP_ORIGIN HTTPS đúng môi trường cùng biến DB và phiên phía server. Kiểm tra /api/health, /api/ready, tải lại deep link và đăng nhập trên môi trường được phép.
- **Node chạy lâu dài** — entry server/src/server.js gọi createApp. Ở production Express có thể phục vụ client/dist sau build. Không khởi động server.listen trong api/index.js.

## Đọc log backend tại terminal · 27/12/2026

Chạy `npm run dev` để xem log khởi động và request như mô tả bên dưới. Bước kết nối MongoDB cũng bao gồm chuyển bài cũ sang schema chung trước khi mở HTTP; xem mục dữ liệu bài đăng bên dưới.

Chạy `npm run dev` ở root để xem dòng có tiền tố `[server]`; nếu chỉ cần backend, chạy `npm run dev --workspace @educonect/server`. Khởi động ghi từng bước cấu hình, kết nối MongoDB, tạo chỉ mục/Socket.IO và lắng nghe HTTP. Khi thất bại, `Server startup failed` có `stage`, mã lỗi và stack trace, ví dụ `EADDRINUSE` ở bước `HTTP listen` khi cổng đang được dùng.

Mỗi request ghi `HTTP request started` rồi `HTTP request completed` với thời gian UTC, method, path, status, durationMs và requestId. Có dòng bắt đầu mà chưa hoàn tất cho biết request còn đang chờ; kết nối bị ngắt ghi `HTTP request aborted`. Lỗi 4xx là WARN, 5xx là ERROR; lỗi máy chủ ghi thêm stack trace. Đối chiếu `requestId` với response header `X-Request-Id` trong tab Network. Session store, kết nối MongoDB và lỗi thao tác Socket.IO cũng ghi log. Không ghi query string, body, header cookie/Authorization hoặc payload chat; logger che MongoDB URI, thông tin xác thực trong URL HTTP và session secret đã cấu hình. Logger mặc định tắt khi `config.nodeEnv === 'test'`; có thể truyền logger riêng vào `createApp` để kiểm thử.

Chi tiết và kiểm chứng tại [phiên log backend](sessions/2026-12-27-backend-log.md).

## Hướng phát triển

Giữ một ứng dụng Express chia module. Bổ sung theo từng UC khi cần. Luồng đọc đi từ trang React qua API, middleware, logic nghiệp vụ, model và bộ chọn trường trả về. Luồng ghi kiểm tra phiên, quyền sở hữu, đầu vào và CSRF tại server. Mỗi module chỉ ghi dữ liệu thuộc trách nhiệm của mình. Tách hàm nghiệp vụ ra khỏi router khi nhiều nơi cùng gọi.

| Phạm vi | Nơi phụ trách chính | Tích hợp |
|---|---|---|
| [UC1](modules/accounts.md) và [UC8](modules/security.md) | Thi | Hồ sơ, quyền, xác minh → UC3, 7. Tách dữ liệu công khai khỏi hồ sơ riêng |
| [UC2](modules/connections.md), [UC4](modules/payments.md), [UC5](modules/tokens.md), [UC6](modules/teaching.md) | Thi, Duy Anh làm UI UC6 | UC2 yêu cầu UC5 giữ/trả/dùng, UC4 yêu cầu cộng, UC6 cung cấp trạng thái cho UC10 |
| [UC3](modules/search.md), [UC7](modules/posts.md), [UC9](modules/support.md), [UC10](modules/reviews.md) | Duy Anh | UC10 cung cấp mức ưu tiên, yêu cầu UC5 bồi hoàn và UC8 áp dụng quyền |
| Giao diện dùng chung | Duy Anh phụ trách khung và dashboard, Thi phụ trách phiên và guard | Admin layout riêng. Giữ Brand, SiteHeader, SiteFooter, PublicLayout và CSS hiện có làm chuẩn Client |

### Ranh giới cần giữ khi viết code

1. **Tương thích** — kiểm tra mô hình đa vai trò hiện hành. Không tự gán giá, quyền hoặc trạng thái duyệt cho hồ sơ cũ.

2. **Đồng thời** — ghi nhận xác nhận học, tiêu thụ khoản giữ và tạo lớp trong cùng giao dịch MongoDB khi dùng nhiều collection. Kiểm tra môi trường hỗ trợ transaction trước. Ràng buộc duy nhất theo sự kiện và giao dịch gốc, kiểm tra trạng thái cũ khi cập nhật. Thông báo phát sau commit, có khóa chống gửi lại. Không dựa vào bộ nhớ của một instance.
3. **Chat** — Socket.IO chỉ WebSocket, ACK sau lưu, phát sau commit. Nhắc đánh giá kiểm tra trạng thái lớp lúc gửi. Tham khảo [transport](https://socket.io/docs/v4/client-options/#transports) và [giao nhận](https://socket.io/docs/v4/delivery-guarantees/).

4. **Tệp** — Express giới hạn JSON 16 KB. Thiết kế tải tệp riêng, kiểm tra quyền trước upload và download, dùng kho riêng cho CCCD và bằng chứng. OCR chỉ thuộc ảnh bài công khai. Không đưa tệp thật vào fixture.
5. **Thanh toán** — nguồn đối soát cần chốt theo spec. Chỉ backend ghi nhận sự kiện thành công đã xác thực. Phân biệt tiền bán Token với học phí do hai bên tự trả.
6. **Kiểm thử tích hợp** — chạy luồng tạo hồ sơ → xét duyệt → tìm đúng giá → gửi yêu cầu từ hai phía → giữ → xác nhận hoặc đóng → nghỉ → đánh giá → xét hoàn. Kiểm tra thêm sự kiện lặp, hai yêu cầu đồng thời, phiên hết hạn, truy cập chéo và lỗi giữa chừng.

## Xếp hạng v1 · thiết kế mục tiêu, chưa có trong mã

### Khảo sát và lựa chọn

| Tham chiếu | Điều quan sát được | Áp dụng cho Educonect+ |
|---|---|---|
| [TeacherOn](https://www.teacheron.com/how-we-rank-teachers-on-teacheron) | Có xét trạng thái hồ sơ và lượng coin đã mua | Tách quyền hiển thị khỏi điểm. Hạn chế đóng góp Token |
| [Superprof](https://www.superprof.com/help/tutors/manage-my-ad/my-ad-s-visibility/52/) | Nhấn mạnh chất lượng hồ sơ, phản hồi, đánh giá và Premium | Cho phụ huynh xem sao thật và giải thích cách xếp |
| [Preply](https://help.preply.com/en/articles/11405781-tutoring-standards-policy) | Dùng tiêu chuẩn vận hành để xét khả năng xuất hiện trong tìm kiếm | Lọc tài khoản trước khi xếp. Dùng thời hạn cho phạt điểm |
| [MongoDB Computed Pattern](https://www.mongodb.com/docs/manual/data-modeling/design-patterns/computed-values/computed-schema-pattern/) | Lưu kết quả tính trước khi đọc thường xuyên | Một bản tổng hợp cho mỗi gia sư. Truy vấn chi tiết chỉ khi cần |
| [MongoDB Atomicity](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/) | Ghi một document là nguyên tử, nhiều document cần phối hợp | Cập nhật dữ liệu gốc và yêu cầu tính lại trong cùng transaction |
| [TanStack Query](https://tanstack.com/query/latest/docs/framework/react/guides/query-invalidation) | Làm mất hiệu lực truy vấn theo khóa rồi nạp lại | Áp dụng nguyên tắc với lớp fetch hiện có, chưa yêu cầu thêm thư viện |

Các nguồn trên gợi ý cách thiết kế. Công thức duy nhất nằm tại spec.md UC10. Tính toàn bộ lịch sử mỗi lần mở trang dễ triển khai nhưng tốn chi phí khi đọc nhiều. Đồng bộ điểm vào mọi bài viết làm tăng số bản ghi phải sửa. Chọn bản tổng hợp bền vững theo gia sư, tính điểm phụ thuộc truy vấn lúc đọc. V1 dùng MongoDB hiện có, chưa cần Redis hay tiến trình Change Stream chạy liên tục.

### Dữ liệu gốc và dữ liệu phục vụ đọc

| Collection dự kiến | Dữ liệu và khóa |
|---|---|
| reviews | tutorId, parentId, teachingId, periodKey, periodEnd, schemaVersion, formVersion, answers, scoreUnits, status, submittedAt. Unique (teachingId, parentId, periodKey), dùng FINAL cho phiếu cuối. Kiểm tra tác giả từ giao dịch |
| moderationCases | incidentId duy nhất cho sự việc đã gộp, subjectAccountId, category, severity, decision, effectiveAt, expiresAt, decisionVersion, appeal. Tách bằng chứng khỏi bản trả công khai |
| teachingRecords, tokenLedger | UC6 làm nguồn cặp và mốc bắt đầu, UC5 cung cấp mua thành công, đảo giao dịch và bồi hoàn. Không suy T từ số dư |
| tutorStats | _id = tutorId, S,N,G,H,M,T, penaltyPoints, confirmedCount, ratingAvg, positiveRate, priorityScore, tier, policyVersion, sourceVersion, computedAt, nextRecalcAt. Một document có kích thước hữu hạn cho mỗi tài khoản gia sư |
| rankingJobs | _id = tutorId, revision tăng dần, processedRevision, dueAt, leaseUntil, attempts. Gộp các yêu cầu đang chờ của cùng tài khoản, giữ revision qua các lần xử lý |
| rankingHistory | tutorId, revision, policyVersion, trigger, oldScore, newScore, changedAt. Unique (tutorId, revision). Không đính kèm giấy tờ hoặc nội dung khiếu nại |

### Luồng cập nhật

1. Khi phiếu thay đổi, xác nhận học, mua hoặc đảo gói, hoàn Token, thay đổi quyết định hay quyền, module nguồn ghi dữ liệu và tăng revision của job trong cùng transaction. Chỉ tăng khi thay đổi hợp lệ. Chống lặp bằng khóa nghiệp vụ tại nguồn. MongoDB phải hỗ trợ transaction. Với tài khoản cũ, backfill theo lô trước khi bật xếp hạng.
2. Sau commit, thử xử lý ngay cho gia sư liên quan. Tiến trình theo lịch lấy lại job lỗi hoặc đến hạn bằng lease có hạn. Tính lại từ dữ liệu gốc của đúng tutorId, theo thời điểm asOf cố định. Dùng hàm thuần, không cộng dồn delta vào điểm cũ. Định kỳ so khớp mẫu với phép tính lại toàn phần.
3. Kiểm tra revision vẫn khớp trong transaction ghi stats, history và đánh dấu đã xử lý. Bỏ kết quả cũ nếu có revision mới, chạy lại. Trường hợp hết hạn phạt hoặc ra khỏi cửa sổ K, nextRecalcAt là mốc sớm nhất còn tới. Đến hạn tạo revision mới đúng một lần. Khi đổi policyVersion, tính thử trên dữ liệu mẫu rồi backfill trước khi chuyển phiên bản.
4. Quyền khóa, ẩn và hạn chế do UC8 kiểm tra trực tiếp ở mỗi yêu cầu đọc, kể cả khi stats cũ. Không trả hồ sơ bị khóa từ cache. Mục tiêu đề xuất cập nhật điểm trong 60 giây, cần cấu hình bộ chạy lịch phù hợp trước khi cam kết. Khi job lỗi giữ điểm đã tính gần nhất kèm thời gian, báo admin. Phân biệt thiếu bản tổng hợp với N = 0.
5. Lịch sử sao, điểm và thành phần được trả theo quyền. Trình duyệt chỉ định dạng. Sau ghi, làm mới khóa hồ sơ, danh sách, bảng tin và dashboard bị ảnh hưởng. Khi job hoàn thành có thể phát tutorId và revision qua kênh thời gian thực đã xác thực. Nếu chưa có kênh, nạp lại khi quay về tab và mỗi 60 giây khi đang xem. Bỏ phản hồi cũ, hủy request khi thay bộ lọc, xóa cache riêng khi đổi vai trò. Tránh nhảy danh sách đang đọc bằng nút “Có cập nhật” để tải lại trang đầu. Gỡ ngay hồ sơ khi nhận tín hiệu khóa.

### Truy vấn và chỉ mục đề xuất

- Trang chủ dùng tutorStats {priorityScore:-1,N:-1,_id:1}. Trước khi giới hạn phải kiểm tra quyền, nhu cầu và loại trùng. Kênh khám phá xử lý riêng khi có ứng viên, tránh chia cho 0.
- Tìm kiếm dùng cùng phần tử bảng giá qua $elemMatch, chỉ mục theo vùng và môn, 2dsphere cho tọa độ hợp lệ khi cần. Bảng tin dùng {status:1,firstPublishedAt:-1,_id:1}. Ghép stats theo tutorId bằng $lookup sau lọc, tính X hoặc F trước sort và phân trang. Không tải lịch sử từng thẻ hoặc chỉ xếp lại một trang đã cắt.
- reviews {tutorId:1,parentId:1,periodEnd:-1}, moderationCases {subjectAccountId:1,decision:1,effectiveAt:-1}, rankingJobs {dueAt:1}. Dùng [ESR](https://www.mongodb.com/docs/v8.0/tutorial/equality-sort-range-guideline/) và explain executionStats để kiểm tra trên phân bố dữ liệu thật. Điểm kết hợp theo khoảng cách và tuổi bài cần đo chi phí sort riêng.
- [Phân trang bằng cursor](https://www.mongodb.com/docs/manual/reference/method/cursor.skip/) mang bộ lọc, thời điểm asOf, các khóa sort và ID duy nhất. Giữ nguyên mốc tính tuổi bài trong lượt xem. Điểm tài khoản có thể đổi giữa hai trang, cần loại ID lặp và làm mới từ đầu khi phiên bản chính sách thay đổi. Nếu cần kết quả tuyệt đối cố định, lưu danh sách ID theo phiên truy vấn trong thời hạn ngắn.

## Phiếu và tố cáo v2 · bổ sung cho Ranking v1

### Căn cứ khảo sát

- [Preply](https://help.preply.com/en/articles/11196386-what-are-subcategory-reviews-on-my-tutor-profile) hiển thị điểm và số đánh giá theo bốn khía cạnh. [Airbnb](https://www.airbnb.com/help/article/1257) cho chấm tổng thể riêng. Educonect+ chọn một lần chấm từng tiêu chí rồi tính điểm phiếu theo UC10.6 để tránh mâu thuẫn hai lần nhập.
- [Zendesk](https://support.zendesk.com/hc/en-us/articles/4408834799770-Creating-conditional-ticket-fields) dùng trường phụ thuộc lựa chọn. Áp dụng một bộ mã lý do xuyên suốt Client, Admin, bộ lọc và thống kê.
- MongoDB hỗ trợ [nhúng dữ liệu](https://www.mongodb.com/docs/manual/data-modeling/embedding/), [tham chiếu](https://www.mongodb.com/docs/manual/applications/data-models-relationships/), [phiên bản schema](https://www.mongodb.com/docs/manual/data-modeling/design-patterns/data-versioning/schema-versioning/) và [lưu kết quả tính trước](https://www.mongodb.com/docs/manual/data-modeling/design-patterns/computed-values/computed-schema-pattern/). Dùng chung kiến trúc rankingJobs và tutorStats ở trên.

### Cấu trúc đọc và ghi

1. **Form theo cấu hình** — reviewForms và reportPolicies có version, hiệu lực, trạng thái nháp/công bố, mã ổn định, nhãn và thứ tự. Tiêu chí có weight, minScored nằm ở cấp form. Lý do có reporterRole, subjectRole, groupCode, code, evidenceRules, penaltyPoints, durationDays và cờ xét hành vi dừng dạy. Phiên bản đã công bố bất biến. UI lấy cấu hình đúng ngữ cảnh. Server xác minh lại, không nhận mức phạt, điểm tổng hoặc vai trò do client tự quyết định.
2. **Phiếu nhúng** — mỗi reviews chứa năm câu trả lời cố định, hạn chế kích thước. null nghĩa là chưa quan sát, bắt buộc đủ khóa. schemaVersion mô tả dạng dữ liệu, formVersion chỉ quy tắc chấm, policyVersion chỉ bộ xếp hạng. Phiếu trước đây có stars hợp lệ được đọc tương thích như điểm tổng cũ, không tự gán cho năm tiêu chí. Nếu thay đổi trọng số tương lai, lưu phiên bản và giá trị chính xác theo quy tắc mới, tránh ép mọi phân số vào thang 60.
3. **Tố cáo có tham chiếu** — reports chứa reporterId, subjectAccountId, subjectRole, contextId, occurredAt, policyVersion, items gồm reasonCode, description và evidenceIds riêng từng dòng. evidence lưu metadata, chủ sở hữu, objectKey riêng, trạng thái kiểm tra. Chỉ cấp URL ngắn hạn sau kiểm tra quyền từng tệp. Chat bị khóa ảnh vẫn có thể gửi chứng cứ riêng qua form. Không lưu file nhị phân trong User, tokenLedger hoặc tutorStats.
4. **Xử lý vụ việc** — moderationCases chứa incidentId, subjectAccountId, subjectRole, primaryGroup, state, assigneeId, decisionVersion. Dùng caseItems tham chiếu incidentId và reportId + itemId, lưu mã ban đầu, mã sau phân loại, verdict và snapshot chính sách. caseDecisions lưu lịch sử bất biến, actor, mốc và lý do. Unique (incidentId,decisionVersion). Admin phải kiểm tra version khi ghi để tránh hai người xử lý đè nhau. Cùng đối tượng và sự việc chỉ có một hiệu ứng phạt đang áp dụng. Đảo quyết định tính lại theo các mục còn hiệu lực.
5. **Tổng hợp khi đọc nhiều** — thêm criteriaSummary vào tutorStats. Mỗi mã có sum, count và avg nullable. Giữ S,N,G,Q,P và D như UC10. Thêm parentStats theo parentId cho C và nextRecalcAt. Khóa job v2 theo (subjectRole, accountId) để hai vai trò không ghi đè nhau. Với job cũ, coi khóa tutorId thuộc vai trò tutor. Đồng bộ job sau thay đổi nguồn theo quy trình transaction của v1. Khi nhận quyết định khóa hoặc hạn chế, UC8 và UC7 phải kiểm tra quyền hiệu lực trước thao tác, tránh chờ bản tổng hợp bất đồng bộ.
6. **Hiển thị** — thẻ danh sách đọc ratingAvg, ratingCount. Hồ sơ chi tiết đọc thêm nhận xét công khai theo UC10.6. criteriaSummary chỉ dùng nội bộ. Admin lọc theo subjectRole, primaryGroup, state, updatedAt và _id. Dùng cùng bộ lọc cho danh sách và số đếm, group theo incidentId trước khi đếm nếu có join. Chỉ truy vấn chi tiết chứng cứ khi mở vụ việc. Chỉ mục đề xuất (subjectRole, state, primaryGroup, updatedAt giảm, _id), (incidentId, reportId, itemId) duy nhất và (subjectRole, code, version) duy nhất cho từng lý do. Đo bằng explain trên truy vấn thật.
7. **Sau thay đổi** — vô hiệu hóa dữ liệu liên quan sau commit. Phiếu cập nhật thẻ, hồ sơ và ranking. Quyết định làm mới các cụm admin, chi tiết vụ, dashboard đúng vai trò và những danh sách bị ảnh hưởng. Từ chối phiên bản cũ bằng 409, giữ bản nháp để người dùng đối chiếu.

### Ví dụ document reviews rút gọn

~~~json
{
  "schemaVersion": 2,
  "formVersion": "criteria-v2",
  "teachingId": "class-01",
  "parentId": "parent-01",
  "tutorId": "tutor-01",
  "periodKey": "FINAL",
  "answers": {"clarity": 4, "preparation": 4, "commitment": 3, "support": null, "progress": null},
  "scoreUnits": 220,
  "status": "SCORED",
  "shareComment": false
}
~~~

Ví dụ trên lưu 220/60 = 11/3. Phiếu FEEDBACK_ONLY có scoreUnits = null. Tái tạo bản tổng hợp từ phiếu gốc khi thay đổi thuật toán. Chạy song song so sánh với kết quả cũ trước khi chuyển đọc.

## Dữ liệu bài đăng thống nhất · 27/12/2026

`PostFeedPage` phục vụ `/posts`; `/posts/feed` chỉ chuyển hướng và giữ query/hash. Client và cả hai khung Admin dùng cùng API bài đầy đủ trong `services/posts.js` và `services/adminPosts.js`. Không còn bộ CRUD bài văn bản riêng trong router hoặc operations.

Sau khi kết nối MongoDB và trước khi phục vụ HTTP, `connectDatabase` gọi `migrateLegacyPosts(db)`. Chuyển tại chỗ các bài chưa có `authorId`: owner/role → authorId/authorRole/kind, description/area/budget → content/location/fee, open → published. Giữ nguyên `_id`, version, createdAt, updatedAt, firstPublishedAt và các trường cũ; lưu trạng thái gốc ở `legacyTextPost`. Bài xóa mềm chuyển sang deletedAt + statusBeforeDelete, không công khai lại bài pending/hidden/closed/deleted. Mỗi document cập nhật nguyên tử, có kiểm tra authorId chưa tồn tại và version; chạy lại bỏ qua bài đã chuyển. Không sửa hoặc xóa connections, receipts, audit hay sổ Token. Các tham chiếu postId cũ được đọc tương thích, yêu cầu mới ghi sourcePostId và cùng kiểm tra bài published trong transaction. Kiểm chứng trên DB cô lập, chưa chạy chuyển dữ liệu trên DB thật trong phiên này.

## 30/12/2026 · Thành phần giao diện và UC10

CSS tokens tại styles.css, quy chuẩn ghi đè tại styles/refinement.css; không thêm thư viện runtime. ActionMenu dùng portal vào dialog đang mở hoặc body, Drawer dùng native dialog và Uc10Modal hỗ trợ nằm trên drawer. Menu account dùng cùng ActionMenu. reportPolicyHeads là khóa ghi theo vai trò; adminCreationRequests lưu biên nhận apply; reviewReports lưu hậu kiểm nhận xét. Các trường bổ sung có giá trị mặc định cho dữ liệu cũ, không migration phá dữ liệu và không khởi tạo chính sách khi startup. Rating cập nhật trong transaction đánh giá, tách khỏi worker Ranking hiện hành.

30/12/2026 · sendMessage ghi thêm notification type=messageReceived, reference=connectionId, recipientId/recipientRole của phía đối diện trong cùng transaction với messages/messageRequests/chatFiles/messageCount. Dùng notify hiện có; notification:changed chỉ gửi invalidation rỗng sau commit đến phòng người nhận, độc lập chat room. Chuông vẫn đọc API theo phiên/vai trò và dùng cursor/đánh dấu đã đọc cũ. Không thêm route/collection/worker/thư viện hoặc sao chép nội dung chat vào thông báo. [Biên bản](./sessions/2026-12-30-uc2-chuong-tin-nhan.md).

## 30/12/2026 · Kháng nghị nhận xét theo phiên bản

reviewReports tiếp tục là hàng hậu kiểm độc lập với moderationCases và Token. Mỗi biên nhận khóa theo (reviewId,actorId,commentVersion), lưu kind, snapshot văn bản/sao, evidenceIds/evidenceRef, trạng thái và kết quả. reportEvidence thêm reviewReportId, loại trừ gắn lại bằng chứng vào vụ khác. Không đưa tệp hoặc metadata kháng nghị vào hồ sơ công khai. reviews thêm commentVersion/reportRevision/moderationVersion và moderationHistory; mặc định 0/[] với dữ liệu cũ. Quyết định/giải quyết báo cáo/audit/notification trong cùng transaction, thay điểm chỉ khi removed đổi. Sự kiện Socket.IO vẫn là invalidation rỗng tới đúng hai vai trò sau commit. Không bật worker Ranking hoặc thay công thức/chính sách.

reconcileUnmoderatedComments chỉ phân loại criteria-v2/schemaVersion 2 đang pending chưa có báo cáo, flags/lý do, người/thời gian hoặc lịch sử kiểm duyệt; bộ lọc điều kiện được kiểm tra lại khi cập nhật để không ghi đè quyết định đang diễn ra. Các hàng đã có dấu vết xử lý không tự công khai. Không migration startup hoặc ghi dữ liệu production trong phiên triển khai. [Biên bản](./sessions/2026-12-30-uc10-danh-gia-khang-nghi.md).
