# 2026-12-18 · UC3 Tác vụ 2 · Nâng cấp UI tìm kiếm & hồ sơ công khai

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Nâng cấp `TutorCard.jsx`, `TutorsPage.jsx` và `TutorProfilePage.jsx` để khai thác đầy đủ API tìm kiếm UC3 (bộ lọc nhiều chiều, vị trí/ưu tiên gần, sắp xếp và giải thích "Cách sắp xếp", chip xóa từng lọc, phân trang cursor, bảng giá chi tiết, đánh giá & nút gửi yêu cầu trao đổi), giữ nguyên template và design token hiện có.
- **Kết quả thực tế:** Hoàn thành toàn bộ phần giao diện tìm kiếm, thẻ kết quả, chi tiết hồ sơ và unit test helper định dạng; giữ nguyên `SiteHeader.jsx` và `HomePage.jsx` cho Tác vụ 3.

## File thêm / sửa / xóa

- **Thêm `client/src/utils/tutorFormat.js`:** Helper `formatVnd`, `formatRating`, `formatDistance`, `buildActiveFilterChips` và các danh mục `documentKindLabels`, `criteriaLabels`, `sortOptions`, `levelSuggestions`.
- **Thêm `client/src/utils/tutorFormat.test.js`:** 4 test mới kiểm tra định dạng tiền/sao/khoảng cách và tạo chip bộ lọc.
- **Sửa `client/src/components/TutorCard.jsx`:** Xử lý an toàn khi `rate === null`, hiển thị `matchedOffer`, `verifiedDocuments` (chỉ student/degree/certificate), `distanceKm` và `Chưa có đánh giá`.
- **Sửa `client/src/pages/TutorsPage.jsx`:** Bổ sung bộ lọc tên/từ khóa, môn, lớp/trình độ, khu vực, học phí min–max, nút vị trí hiện tại (`geolocation`), checkbox ưu tiên gần, bán kính, select sắp xếp, khối `<details>` giải thích "Cách sắp xếp", `ActiveFilterChips` ở cả danh sách và empty state, debounce + `AbortController`, và nút "Xem thêm" phân trang `nextCursor`.
- **Sửa `client/src/pages/TutorProfilePage.jsx`:** Xử lý `404` bằng `NotFoundPage`, hiển thị bảng giá `offers` (fallback hồ sơ cũ), minh chứng đã duyệt, tỷ lệ đánh giá tốt và từng tiêu chí, đồng thời nối CTA thật (`POST /api/connections` cho phụ huynh, `/login?next=...` cho khách, `/account/profile` cho chính chủ hoặc chuyển vai trò).
- **Sửa `client/src/styles/pages.css`:** Bổ sung layout grid/responsive cho `.tutor-card--list`, `.filter-panel` tablet, chip bộ lọc, bảng giá `.offers-table` và danh sách tiêu chí.
- **Cập nhật `docs/modules/search.md` và `docs/symbol-index.md`:** Đồng bộ mô tả UI và ký hiệu mới.
- **Không xóa file nào.** Không sửa backend hay `HomePage.jsx` / `SiteHeader.jsx`.

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **API được gọi từ UI:**
  - `GET /api/tutors` từ `TutorsPage.jsx` (qua `apiRequest` kèm `AbortController` và `cursor`).
  - `GET /api/tutors/:id` từ `TutorProfilePage.jsx` (qua `useResource` + `Result`).
  - `POST /api/connections` từ `TutorProfilePage.jsx` (qua `AuthContext.mutate` với `requestId` UUID).
- **Symbol mới:** `formatVnd`, `formatRating`, `formatDistance`, `buildActiveFilterChips`, `documentKindLabels`, `criteriaLabels`, `sortOptions`, `levelSuggestions`, `ActiveFilterChips` (nội bộ `TutorsPage.jsx`).

## Thay đổi dữ liệu, trạng thái và tương thích

- Không thay đổi schema MongoDB hoặc cấu trúc API backend.
- Đồng bộ toàn bộ bộ lọc vào `URLSearchParams` (`replace: true`) để giữ trạng thái khi reload/chia sẻ link, tự động hủy `sort=distance` khi xóa tọa độ.
- Hiển thị an toàn cả hồ sơ mới (`offers`) lẫn hồ sơ cũ (`subjects`, `sessionFee`, `sessionDurationMinutes`).

## Kiểm thử

- `npm run test --workspace @educonect/client`: **5/5 đạt** (1 test `api.test.js` + 4 test mới trong `tutorFormat.test.js`).
- `npm run test --workspace @educonect/server`: **31/31 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 53 modules thành công).
- `git diff --check`: **Đạt** (exit code 0, không lỗi whitespace/conflict).
- **Chưa chạy:** Kiểm thử trình duyệt thật E2E (desktop/mobile, cấp/từ chối quyền `navigator.geolocation`, gửi yêu cầu trao đổi từ `TutorProfilePage` tới `/connections`).

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/search.md` và `docs/symbol-index.md`.
- **Nợ kỹ thuật / điểm mở:**
  1. `TutorsPage` hiện chỉ lọc tọa độ thông qua `navigator.geolocation` (chưa cho chọn quận/tọa độ thủ công nếu người dùng từ chối GPS) và `User.js` chưa lưu `coordinates` của gia sư nên điểm khoảng cách chỉ xuất hiện khi dữ liệu DB có `coordinates`.
  2. Chưa thực hiện ẩn/chuyển hướng tìm gia sư khi `activeRole === 'tutor'` (dành cho Tác vụ 3).

## Bước tiếp theo & trạng thái ACCEPT

- **Tác vụ tiếp theo (UC3 Tác vụ 3):** Cập nhật điều hướng và phạm vi theo vai trò tại `SiteHeader.jsx`, `HomePage.jsx` và `TutorsPage.jsx` (ẩn ô/link tìm gia sư, khối khám phá gia sư, CTA thuê gia sư khỏi giao diện khi đang ở vai trò `tutor`; chuyển hướng `/tutors` sang `/posts` theo `spec.md` §3.2, vẫn cho phép xem hồ sơ cá nhân hoặc `/tutors/:tutorId`), kèm test/kiểm tra build.
- **Trạng thái:** **Chờ ACCEPT** từ người dùng trước khi chuyển sang Tác vụ 3.
