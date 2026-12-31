# UC7 · Bài đăng

## UI/UX · 27/12/2026

`/posts` chỉ có ba tab công khai. `/posts/mine` quản lý trạng thái và thao tác bài của mình; `/posts/new`, `/posts/:id/edit` dùng form riêng theo vai trò; `/posts/:id` xem bài. Menu hai vai trò cùng tên Bảng tin/Bài của tôi. Thẻ ngang, bộ lọc thu gọn và trạng thái yêu cầu đọc kết nối thật. Form có ba nhóm, gợi ý môn/trình độ/khu vực, định dạng tiền, thỏa thuận, xem trước ảnh, lỗi từng trường và xác nhận hủy khi có thay đổi. DELETE `/api/posts/:id` chỉ xóa mềm bản nháp của đúng chủ/vai trò/version. Giờ HH:mm hợp lệ trong lịch không bị nhận nhầm thành số điện thoại. Tên bài lấy tên tài khoản hiện hành để thống nhất header. Kiểm chứng và giới hạn tại [phiên UI/UX](../sessions/2026-12-27-uc7-ui-ux.md).

**Phụ trách** — Duy Anh. [Yêu cầu UC7](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — PostsPage.jsx đọc publicData.js.

## Trách nhiệm và dữ liệu trao đổi

Quản lý nhu cầu của phụ huynh và bài giới thiệu, ưu đãi của gia sư. Mở UC2 khi chọn kết nối.

## Trạng thái và tác động cần triển khai

Nháp → kiểm tra → công khai hoặc cần sửa. Chủ bài có thể đóng. Admin có thể ẩn và khôi phục kèm lý do. Sửa bài phải kiểm tra lại.

## Quy tắc bất biến

Chỉ chủ bài sửa nội dung. Chặn liên hệ trong chữ và kiểm tra OCR ảnh công khai. Không đưa ảnh chưa kiểm tra lên bảng tin.

## Trường hợp biên và nghiệm thu

Kiểm tra OCR lỗi, sửa bài đã bị ẩn, đóng bài khi có cuộc chat, bấm yêu cầu trên bài của chính mình. Đóng bài không tự kết thúc lớp.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Tính F bằng firstPublishedAt và P mới nhất của tác giả khi đọc. Không sao chép điểm vào từng bài. Thử sửa bài cũ, mốc 168 giờ, hai bài cùng tác giả và bài phụ huynh. Kiểm tra không đổi tuổi khi sửa.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## Biểu mẫu và xử lý phản ánh v2

Khi C của phụ huynh dưới 80, bài nhu cầu mới chờ admin xét. Không tính P của gia sư cho vai trò phụ huynh. Thử C = 79, 80 và khi hết hạn phạt.

[Đặc tả](../spec.md) · [Biên bản](../sessions/2026-12-17-forms.md)


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Cần nguồn thật cho hai loại bài và chi tiết tác giả công khai tối thiểu. Phụ huynh tạo nhu cầu → gia sư lọc thấy → gửi yêu cầu từ bài. Gia sư đăng ưu đãi → phụ huynh mở hồ sơ và gửi yêu cầu. Kiểm tra chủ, trạng thái và quyền tại lúc ghi. Admin CRUD theo [Admin](admin.md). Thử ẩn bài khi tab khác đang mở. Không bỏ OCR bài công khai khi bỏ OCR chat.

## [18/12 · Gỡ nguồn minh họa](../sessions/2026-12-18-uc1-go-demo.md)

App bỏ /demo và DemoProvider. Bỏ features/demo (store, persona, reducer, test, panel, chat, kịch bản, Token), DemoPage, FixtureNotice, publicData, filterTutors và test. Giữ danh mục subjects, chuyển CSS chat sang pair-chat. Bản sao 14 file đã so hash ở thư mục tạm ngoài repo. Không đổi DB. Chờ API danh mục và bài thật.

## [19/12 · Bài đăng và kết nối hai chiều](../sessions/2026-12-19-uc7-bang-tin.md)

Bài văn bản gắn tác giả và vai trò, lọc, xem trước, sửa, đóng. Mở yêu cầu kiểm tra chủ và version ngay trong transaction, không thay đổi hold khi đóng bài. Chặn ảnh trước khi có OCR. Chỉ đọc điểm đã tính nếu có.

## [19/12 · Quản trị theo quyền](../sessions/2026-12-19-admin-van-hanh.md)

Tách đăng nhập và layout Admin. Thêm dashboard tài chính theo tháng Việt Nam, tài khoản hai vai trò, khóa/xóa mềm/khôi phục có chặn, duyệt hồ sơ, CRUD bài, tra cứu kết nối, phiếu hỗ trợ, FAQ, kiểm tra sổ, nhật ký. Có cấu hình lý do theo phiên bản. Tiếp nhận vụ từ kết nối, chứng cứ riêng, giải trình, quyết định, đảo và bồi hoàn tách bước thực thi. Chưa có nguồn đảo tiền, email, OCR hoặc quét mã độc. Chưa hoàn thiện nhiều mục trong một vụ, ảnh hưởng K/D/C và worker điểm, vụ từ bài/hồ sơ, danh sách phức tạp và mọi thao tác trên mobile. Không kích hoạt chính sách mẫu.

## [19/12 · Kiểm thử tích hợp giao diện](../sessions/2026-12-19-ui-e2e.md)

Chrome tách phiên trên DB replica set tạm, đăng ký hai vai trò Client, duyệt bằng Admin, tạo nhu cầu, gửi hai chiều, đóng và xác nhận, kết thúc, phiếu cuối, logout và chuyển vai trò. Kết quả ví khả dụng/giữ/dùng 2/0/0 → 1/1/0 → 2/0/0 → 1/1/0 → 1/0/1. Một lớp đã nghỉ, một phiếu cuối, năm dòng sổ tính cả mua trong test. Chưa chạy Atlas, deploy, WSS production, Vite proxy thực, camera thật, mất ACK có chủ đích, đo tải, mọi biến thể Admin hay kiểm ảnh bằng mắt. Admin còn thiếu thống kê/hiệu ứng UC10 chi tiết và gộp từng phần. API hồ sơ/bài đã bổ sung sau phiên Admin.

## [20/12 · Admin · Đối chiếu tài khoản và khôi phục bài](../sessions/2026-12-20-admin-kiem-soat.md)

Thẻ tổng tài khoản mở danh sách Client duy nhất theo quyền. Hàng chờ gồm cả tài liệu phụ và cập nhật số sau thao tác. Xóa theo vai trò kiểm tra cả bồi hoàn đang xử lý. Khôi phục đúng trạng thái bài trước khi xóa mềm, giữ mốc công khai. Cần chạy lại Vite có kiểm tra trung gian. Hàng chờ chưa có nguồn đảo tiền.

## [20/12 · Admin · Chống tạo trùng và bàn giao](../sessions/2026-12-20-admin-tao-moi.md)

Tách thao tác tạo bài theo chủ, FAQ và bản nháp mã phản ánh. Dùng requestId giữ suốt một lần mở form và ghi adminCreationRequests cùng bản ghi nghiệp vụ và adminAudit trong một transaction. Lưu mã tham chiếu và dấu kiểm nội dung, không sao chép biểu mẫu hoặc mật khẩu. Gửi lại cùng khóa trả đúng id đã ghi, khác nội dung báo xung đột. Không tự cấp quyền công bố hay kích hoạt chính sách. Chưa đặt hạn xóa khóa. Client tích hợp riêng phải truyền requestId khi tạo ở ba API trên. Còn các giới hạn hạ tầng và quyết định ở phần bàn giao.

## Tiến độ · 18/12/2026 · UC7 Tác vụ 1 · API Bảng tin & Bài đăng Client

- **Đã xong Backend (`server/src/services/posts.js`, `server/src/routes/posts.js`, `server/src/app.js`, tái sử dụng `validatePostFields`/`assertAuthorEligible` từ `adminPosts.js`):**
  - 7 endpoint `/api/posts*`: `GET /api/posts` (công khai, lọc `kind`, `subject`, `level`, `location`, `q`, `minFee`/`maxFee`, phân trang cursor), `GET /api/posts/mine`, `GET /api/posts/:id` (chặn bài chưa công khai nếu không phải chủ bài/Admin quyền `posts`), `POST /api/posts`, `PATCH /api/posts/:id` (giữ `firstPublishedAt`, khóa `version`), `POST /api/posts/:id/close` (không đóng `connections`/`teachingRecords`), và `POST /api/posts/:id/connect` (gọi `sendRequest` của UC2, chặn tự kết nối/bài đã đóng).
  - Bảng tin áp dụng UC10.4: `tutor_promo` xếp theo `F = 0,60 × P + 0,40 × L` (`L = 100 × max(0, 1 − tuổi giờ / 168)`, tối đa 1 bài/gia sư trong top 10, kèm `ratingAvg`/`ratingCount` từ `tutorStats`), `parent_need` xếp thời gian giảm dần, tab `all` luân phiên 1–1; phụ huynh có `C < 80` tự chuyển `pending` chờ Admin duyệt (khi `C >= 80` hoặc hết hạn phạt quay lại `published`).
- **Đã kiểm thử:** `node --test server/test/posts.test.js` (2/2 đạt), `npm run test --workspace @educonect/server` (41/41 đạt), `npm run test --workspace @educonect/client` (11/11 đạt), `npm run lint`, `npm run build` (66 modules).
- **Còn mở:** **UC7 · Tác vụ 2** (tải ảnh bài đăng, kiểm tra OCR theo Phương án A adapter, hàng chờ duyệt ảnh Admin) và **UC7 · Tác vụ 3** (nối `PostsPage.jsx`).
- **Biên bản:** [2026-12-18 · UC7 Tác vụ 1 · API Bảng tin & Bài đăng Client](../sessions/2026-12-18-uc7-api-bai-dang.md).

## Tiến độ · 18/12/2026 · UC7 Tác vụ 2 · Ảnh bài đăng, OCR & hàng chờ Admin

- **Đã xong Backend (`server/src/services/postOcr.js`, `posts.js`, `adminPosts.js`, `routes/posts.js`, `routes/adminRoutes.js`, `app.js`):**
  - Áp dụng Phương án A: kiến trúc adapter `runPostImageOcr(buffer, mime, adapter)` tách biệt khỏi transaction DB, kiểm tra định dạng JPG/PNG qua `validatePostImageBuffer` (`checkFile`), giữ ảnh ở `pending_ocr` an toàn khi chưa cấu hình engine OCR ngoài, chạy `hasContact` để đánh dấu `flagged` khi có liên hệ, ghi `failed` khi adapter lỗi, hoặc `clean` khi hợp lệ.
  - Lưu nhị phân ảnh tách riêng trong `postImages` (`POST /api/posts/:id/images` tối đa 4 ảnh/bài và ≤ 3 MB, `DELETE /api/posts/:id/images/:imageId`), `GET /api/posts/:id/images/:imageId` chỉ trả công khai khi `ocrStatus === 'clean' && post.status === 'published'` (còn lại chỉ chủ bài hoặc Admin quyền `posts`).
  - Hàng chờ Admin (`GET /api/admin/posts?status=pending_images`, `POST /api/admin/posts/:id/images/:imageId/review`, `POST /api/admin/posts/:id/images/:imageId/retry-ocr`) ghi `adminAudit` (`review_image`, `retry_ocr`).
- **Đã xong Frontend Admin (`client/src/pages/admin/AdminPostsPage.jsx`, `client/src/styles/admin.css`):**
  - Bổ sung bộ lọc `Có ảnh chờ duyệt OCR`, badge `Có ảnh chờ OCR`, và khung duyệt ảnh/chạy lại OCR kèm lý do trong màn hình chỉnh sửa bài.
- **Đã kiểm thử:** `node --test server/test/postOcr.test.js` (1/1 đạt đủ 4 nhánh `pending_ocr`/`flagged`/`failed`/`clean`), `npm run test --workspace @educonect/server` (42/42 đạt), `npm run test --workspace @educonect/client` (11/11 đạt), `npm run lint`, `npm run build` (66 modules).
- **Còn mở:** **UC7 · Tác vụ 3** (nối giao diện `PostsPage.jsx` thật: bảng tin, đăng/sửa/đóng, tải/xem ảnh OCR và kết nối UC2).
- **Biên bản:** [2026-12-18 · UC7 Tác vụ 2 · Ảnh bài đăng, OCR & hàng chờ Admin](../sessions/2026-12-18-uc7-anh-ocr-admin.md).

## Tiến độ · 18/12/2026 · UC7 Tác vụ 3 · Giao diện Bảng tin thật (`PostsPage.jsx`)

- **Đã xong Frontend (`client/src/utils/postFormat.js`, `client/src/pages/PostsPage.jsx`, `client/src/styles/pages.css`):**
  - Giữ nguyên khung `.posts-page`, `.post-grid`, `.post-card`, `.post-details`, thay thế hoàn toàn luồng tĩnh bằng 4 tab đồng bộ URL (`Tất cả`, `Nhu cầu phụ huynh`, `Giới thiệu gia sư`, `Bài của tôi` khi là `parent`/`tutor`), bộ lọc (`q`, `subject`, `level`, `location`, `minFee`, `maxFee`, `status`) và nút `Tải thêm bài đăng` qua `nextCursor`.
  - Hỗ trợ tạo, lưu nháp, xem trước, sửa (cập nhật lại `version` và danh sách ảnh OCR sau khi upload), đóng bài với xác nhận inline, tải/xóa ảnh JPG/PNG tối đa 4 ảnh (≤ 3 MB/ảnh), cảnh báo khi phụ huynh có `C < 80`, hiển thị đánh giá gia sư và gửi kết nối UC2 trực tiếp qua `POST /api/posts/:id/connect` (tự tải lại nếu bài vừa đóng `409`).
- **Đã kiểm thử:** `node --test client/src/utils/postFormat.test.js` (2/2 đạt), `npm run test --workspace @educonect/client` (13/13 đạt), `npm run test --workspace @educonect/server` (42/42 đạt), `npm run lint`, `npm run build` (67 modules).
- **Mốc UC7:** Hoàn thành trọn vẹn 3/3 tác vụ UC7 (API bảng tin + xếp hạng UC10.4 + `C < 80`, tải ảnh & OCR Phương án A + hàng chờ Admin, giao diện `PostsPage.jsx`).
- **Biên bản:** [2026-12-18 · UC7 Tác vụ 3 · Giao diện Bảng tin thật](../sessions/2026-12-18-uc7-ui-bang-tin.md).

## Tích hợp ngày 20/12/2026

Mốc tích hợp từng giữ hai luồng bài nhanh và bài đầy đủ; đã được thay thế bởi mục thống nhất 27/12/2026 bên dưới. Lịch sử quyết định và kiểm thử của mốc cũ giữ trong phiên tích hợp.

Xem [phiên tích hợp](../sessions/2026-12-20-integration.md). Các ghi chú trước đó mô tả từng nhánh trước khi hợp nhất.

## 27/12/2026 · Thống nhất Bảng tin, bỏ bài đăng nhanh

- `/posts` dùng duy nhất `PostFeedPage`: văn bản, ảnh tùy chọn/OCR, nháp, tìm từ khóa và bộ lọc, sửa/đóng, báo cáo và kết nối. Xóa `PostsPage.jsx`, bỏ liên kết chọn hai bảng tin. `/posts/feed` chuyển hướng giữ bộ lọc; link cũ `?mine=1` vẫn mở Bài của tôi, điều hướng mới dùng `?tab=mine`.
- `routes/posts.js` chỉ gọi `services/posts.js`; bỏ phân nhánh theo view=text, area, budget và action=close. Chỉ tạo/sửa với content/location/fee; đóng qua POST `/:id/close`, kết nối qua POST `/:id/connect`. Dashboard phụ huynh lấy tổng bài published từ cùng API `/mine`.
- `AdminLayout` và console đều dùng `AdminPostsPage` và API `/api/admin/posts*`. Bỏ CRUD bài nhanh từ `/api/admin/posts/:id/manage`; bộ đếm/hàng chờ đọc bài chung và ảnh chờ OCR.
- `config/database.js` chuyển bài văn bản cũ tại chỗ bằng `services/postMigration.js` khi kết nối DB. Giữ mã, phiên bản, thời điểm và dữ liệu cũ; không chuyển pending/hidden/closed/deleted thành published. Chạy lại không tạo bài trùng. Giữ nguyên lịch sử kết nối/Token; metadata postId cũ tiếp tục đọc được.
- Bộ kiểm thử API bao phủ chuyển dữ liệu, quyền sở hữu, lifecycle, tìm kiếm, phiên bản, gửi lặp và lịch sử cũ. Xem kết quả kiểm thử giao diện và bàn giao tại [phiên thống nhất](../sessions/2026-12-27-uc7-thong-nhat.md).

## 30/12/2026 · Tinh gọn bảng tin

Bảng tin công khai rộng 640px, nội dung có Xem thêm, học phí và lịch giữ trực tiếp. ActionMenu dùng chung chứa thao tác quản lý/báo cáo theo điều kiện cũ. Gửi yêu cầu hoặc Mở trò chuyện ở ngoài menu. Bài của tôi giữ nút tạo mới và trạng thái. Không thêm hành động mở lại/xóa ở trạng thái backend chưa hỗ trợ.
