# UC3 · Tìm kiếm

**Phụ trách** — Duy Anh. [Yêu cầu UC3](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — TutorsPage.jsx, TutorProfilePage.jsx, filterTutors.js và publicData.js dùng fixture.

## Trách nhiệm và dữ liệu trao đổi

Lọc hồ sơ UC1 theo điều kiện hiển thị UC8 và mức ưu tiên UC10. Trả thẻ, chi tiết và giá phù hợp.

## Trạng thái và tác động cần triển khai

Đổi bộ lọc → tải → danh sách, trống hoặc lỗi. Chọn hồ sơ → đề nghị kết nối UC2. Thay bộ lọc đặt lại trang.

## Quy tắc bất biến

Tất cả điều kiện môn, lớp, phí đồng thời khớp cùng dòng. Loại hồ sơ bị hạn chế hiển thị. Chỉ trả khu vực tương đối.

## Trường hợp biên và nghiệm thu

Mất GPS vẫn lọc theo vùng. Kiểm tra tên không dấu, nhiều môn, giá sát biên, hồ sơ chưa có sao và kết quả cũ trả về sau kết quả mới.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Áp dụng X sau lọc và trước phân trang. Khi không có GPS, xếp theo P và ID. Thử khoảng cách bằng nhau, mất tọa độ, hai mức học phí cùng gia sư và hồ sơ bị khóa nhưng điểm cũ còn cao.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Dùng ratingAvg, ratingCount và positiveRate mới. Trường hợp chỉ có FEEDBACK_ONLY hiển thị chưa có đánh giá. Chỉ làm tròn khi hiển thị.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Khách và phụ huynh tìm gia sư từ hồ sơ đủ điều kiện. Gia sư lọc nhu cầu UC7. Không tải danh sách gợi ý gia sư ở màn hình gia sư. Kết quả rỗng giữ bộ lọc và cho xóa lọc. Khi chưa có điểm, hiện Chưa có đánh giá. Không chèn hồ sơ mẫu vào vị trí khám phá.

## [18/12 · Gỡ nguồn minh họa](../sessions/2026-12-18-uc1-go-demo.md)

App bỏ /demo và DemoProvider. Bỏ features/demo (store, persona, reducer, test, panel, chat, kịch bản, Token), DemoPage, FixtureNotice, publicData, filterTutors và test. Giữ danh mục subjects, chuyển CSS chat sang pair-chat. Bản sao 14 file đã so hash ở thư mục tạm ngoài repo. Không đổi DB. Chờ API danh mục và bài thật.

## [19/12 · Nguồn dữ liệu thật](../sessions/2026-12-19-uc3-api.md)

Danh mục lọc theo cùng dòng bảng giá, kiểm tra quyền và chỉ chiếu thông tin công khai. Thêm ticket tách chủ và vai trò, phiếu cuối lớp và phân trang giao dịch. Bài đăng ở bước 5. Chưa bật hệ số điểm, GPS, kênh hỗ trợ bên ngoài hoặc đối soát.

## [19/12 · Bài đăng và kết nối hai chiều](../sessions/2026-12-19-uc7-bang-tin.md)

Bài văn bản gắn tác giả và vai trò, lọc, xem trước, sửa, đóng. Mở yêu cầu kiểm tra chủ và version ngay trong transaction, không thay đổi hold khi đóng bài. Chặn ảnh trước khi có OCR. Chỉ đọc điểm đã tính nếu có.

## 18/12/2026 · UC3 Tác vụ 1 · API tìm kiếm công khai

- **Đã triển khai:**
  - `GET /api/tutors/featured`, `GET /api/tutors`, `GET /api/tutors/:id` tại [tutors.js](../../server/src/routes/tutors.js), gắn vào `/api/tutors` trong [app.js](../../server/src/app.js) và xử lý tại [services/tutors.js](../../server/src/services/tutors.js).
  - Kiểm tra điều kiện hiển thị UC8 (`verification.status === 'verified'`, `User.accountStatus === 'active'`, `tutorIncidents.length < 4`).
  - Lọc đồng thời môn – trình độ – mức phí tối thiểu/tối đa trên cùng dòng `offers`; đọc tương thích hồ sơ cũ (`subjects`, `sessionFee`, `sessionDurationMinutes`) và không suy diễn `level` khi lọc theo lớp/trình độ.
  - Chuẩn hóa tìm kiếm tiếng Việt không dấu và chuyển `đ`/`Đ` → `d`.
  - Xếp hạng nổi bật `9 + 1` theo ngày Việt Nam từ 01/01/2026 và điểm `X = 0,70 × A + 0,30 × P` (lấy từ `tutorStats` nếu có, mặc định nền `P = 68`, `N = 0`, `D = 0`, `ratingAvg = null`). Hỗ trợ tính khoảng cách Haversine khi có `coordinates`, đưa hồ sơ thiếu tọa độ xuống cuối khi `near=true` và loại khi có `radius`.
  - Lọc thông tin liên hệ qua `hasContact`, ẩn toàn bộ dữ liệu riêng tư (`phone`, `email`, `address`, `birthYear`, `passwordHash`, `tutorIncidents`, `documents`, `P`, `D`, `T`, `X`, `coordinates`) và loại `identity` khỏi `verifiedDocuments`.
- **Còn mở / giới hạn hiện tại:**
  - `User.js` (`profileSchema`) chưa lưu `coordinates` của gia sư nên lọc/sắp xếp khoảng cách chỉ kích hoạt khi có dữ liệu tọa độ trong hồ sơ.
  - Phân trang dùng `offset` mã hóa trong `cursor` trên bộ nhớ thay vì keyset query DB + index (cần tối ưu khi dữ liệu lớn).
  - Giao diện UI (Tác vụ 2: bộ lọc tên/lớp/giá tối thiểu, chọn sắp xếp, ưu tiên gần, chip xóa từng lọc, phân trang cursor, bảng giá chi tiết, tỷ lệ đánh giá tốt/tiêu chí) và điều hướng theo vai trò `tutor` (Tác vụ 3) chưa sửa ở tác vụ này.
- **Biên bản:** [2026-12-18 · UC3 Tác vụ 1 · API tìm kiếm công khai](../sessions/2026-12-18-uc3-api-tim-kiem.md).

## 18/12/2026 · UC3 Tác vụ 2 · Nâng cấp UI tìm kiếm & hồ sơ công khai

- **Đã triển khai:**
  - Tạo helper định dạng và chip bộ lọc tại [tutorFormat.js](../../client/src/utils/tutorFormat.js) kèm unit test tại [tutorFormat.test.js](../../client/src/utils/tutorFormat.test.js).
  - Nâng cấp [TutorCard.jsx](../../client/src/components/TutorCard.jsx): xử lý an toàn khi `rate` rỗng, hiển thị dòng học phí khớp (`matchedOffer`), nhãn minh chứng đã duyệt (`verifiedDocuments`, loại bỏ CCCD), khoảng cách (khi có) và `Chưa có đánh giá` khi `N = 0`.
  - Nâng cấp [TutorsPage.jsx](../../client/src/pages/TutorsPage.jsx): bổ sung lọc từ khóa tên (`q`), môn (`subject`), lớp/trình độ (`level`), khu vực (`location`), học phí tối thiểu–tối đa (`minPrice`/`maxPrice`), lấy vị trí trình duyệt tùy chọn + bật "Ưu tiên gia sư gần" + bán kính (`radius`), dropdown sắp xếp (`relevance`, `price_asc`, `price_desc`, `distance`), `<details>` giải thích **Cách sắp xếp** (nêu rõ Token đóng góp tối đa 2/100 điểm ưu tiên), chip **xóa từng bộ lọc** cả ở danh sách và trạng thái rỗng, debounce + `AbortController` chống ghi đè kết quả cũ, nút **"Xem thêm"** phân trang theo `nextCursor`.
  - Nâng cấp [TutorProfilePage.jsx](../../client/src/pages/TutorProfilePage.jsx): trả `NotFoundPage` khi API trả `404`, hiển thị bảng giá đầy đủ theo môn/lớp (`offers`, fallback hồ sơ cũ), minh chứng đã duyệt, tỷ lệ đánh giá tốt (`positiveRate`) & từng tiêu chí (`criteriaSummary`), và nút **"Gửi yêu cầu trao đổi"** (`POST /api/connections`) cho phụ huynh (khách → `/login?next=...`, chính chủ → `/account/profile`, gia sư → hướng dẫn chuyển vai trò).
  - Bổ sung CSS responsive trong [pages.css](../../client/src/styles/pages.css).
- **Còn mở (Tác vụ 3):** Ẩn/chuyển hướng tìm gia sư và gợi ý gia sư trên `SiteHeader`, `HomePage` và `TutorsPage` khi người dùng đang ở vai trò `tutor` (theo `spec.md` §3.2).
- **Biên bản:** [2026-12-18 · UC3 Tác vụ 2 · Nâng cấp UI tìm kiếm & hồ sơ công khai](../sessions/2026-12-18-uc3-ui-tim-kiem.md).

## 18/12/2026 · UC3 Tác vụ 3 · Phân tách vai trò & điều hướng tìm kiếm

- **Đã triển khai:**
  - Tạo helper [navigation.js](../../client/src/utils/navigation.js) (`canBrowseTutors`, `getPrimaryNavItems`, `getFooterExploreLinks`) kèm unit test tại [navigation.test.js](../../client/src/utils/navigation.test.js).
  - Cập nhật [SiteHeader.jsx](../../client/src/components/SiteHeader.jsx) và [SiteFooter.jsx](../../client/src/components/SiteFooter.jsx): ẩn link `Tìm gia sư` và `Cách hoạt động` (header) khỏi menu/footer khi vai trò đang hoạt động là `tutor`, thay bằng `Nhu cầu học` (`/posts`), `Kết nối` (`/connections`) và `Token` (`/tutor/credits`); bổ sung `Kết nối` cho `parent`.
  - Cập nhật [TutorsPage.jsx](../../client/src/pages/TutorsPage.jsx): chờ `auth.status !== 'loading'` trước khi gọi `/api/tutors`, và chuyển hướng `<Navigate to="/posts" replace />` khi `role === 'tutor'`.
  - Cập nhật [HomePage.jsx](../../client/src/pages/HomePage.jsx): không gọi `/api/tutors/featured` khi `auth.status === 'loading'` hoặc `role === 'tutor'`; khi là `tutor`, ẩn ô tìm gia sư, chip môn trỏ `/tutors`, khối khám phá gia sư và nút thuê gia sư/đăng ký — thay bằng cụm lối vào nhanh `.hero-tutor-actions` trong [pages.css](../../client/src/styles/pages.css).
- **Tổng kết UC3:** Đã hoàn tất cả 3/3 tác vụ theo lộ trình (Backend API UC3, UI lọc/sắp xếp/hồ sơ công khai, phân tách vai trò). Phần còn mở phụ thuộc các UC khác gồm trường tọa độ GPS trong `User.js` (UC1), API thật cho `/posts` (UC7) và bản tổng hợp `tutorStats` thật (UC10).
- **Biên bản:** [2026-12-18 · UC3 Tác vụ 3 · Phân tách vai trò & điều hướng tìm kiếm](../sessions/2026-12-18-uc3-phan-tach-vai-tro.md).

## Tích hợp ngày 20/12/2026

GET /api/tutors, /featured và /:id dùng services/tutors.js. Hồ sơ hiện hành của đúng vai trò quyết định bảng phí và thời lượng. Quyết định xác minh cùng dữ liệu discovery xác định ảnh và tọa độ dùng cho khoảng cách. Không trả tọa độ gốc, tài liệu hay liên hệ. Ảnh đại diện đã duyệt được phục vụ ở /api/tutors/:id/portrait nếu chưa chọn ảnh discovery.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md). Các ghi chú trước đó mô tả từng nhánh trước khi hợp nhất.

## 30/12/2026 · Giao diện tìm kiếm và hồ sơ công khai

Thay quy tắc ẩn danh mục đối với gia sư: gia sư được mở /tutors và hồ sơ công khai của gia sư khác; thao tác kết nối trên hồ sơ chỉ dành cho phụ huynh. API tiếp tục chọn trường công khai tại server, bổ sung institution từ hồ sơ hiện có, loại nội dung chứa liên hệ hoặc địa chỉ cụ thể. Bộ lọc ngang gồm môn/lớp/khu vực/học phí; khoảng cách, từ khóa và sắp xếp trong drawer. Giữ query string, phân trang cursor, debounce và ghép điều kiện cùng offer. Không có đánh giá hiện Gia sư mới.

Sửa tương phản hai khối giới thiệu trên trang chủ: khối Phụ huynh dùng chữ tối trên nền sáng, tiêu đề dùng primary và mô tả dùng text với opacity 1. Không đổi điều hướng tìm/đăng ký. [Biên bản kiểm tra](../sessions/2026-12-30-home-tuong-phan.md).
