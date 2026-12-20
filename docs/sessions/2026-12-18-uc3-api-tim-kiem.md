# 2026-12-18 · UC3 Tác vụ 1 · API tìm kiếm công khai

- **Người phụ trách & chế độ:** Duy Anh · `TUẦN TỰ`
- **Mục tiêu:** Triển khai tầng backend API cho UC3 (`GET /api/tutors/featured`, `GET /api/tutors`, `GET /api/tutors/:id`), lọc đồng thời môn – lớp – giá trên từng dòng `offers`, kiểm tra quyền hiển thị UC8, xếp hạng theo UC10.4 (có fallback khi chưa có `tutorStats` và tọa độ), lọc dữ liệu riêng tư và viết kiểm thử độc lập.
- **Kết quả thực tế:** Hoàn thành toàn bộ API công khai và bộ test đơn vị + tích hợp HTTP; chưa chỉnh sửa UI frontend (dành cho Tác vụ 2 & 3).

## File thêm / sửa / xóa

- **Thêm `server/src/services/tutors.js`:** Cài đặt logic chuẩn hóa tiếng Việt (`đ`/`Đ`), Haversine, parse/validate tham số tìm kiếm, khớp dòng `offers` + tương thích hồ sơ cũ, tính điểm `X` và nổi bật `9 + 1`, phân trang `cursor`, lọc thông tin liên hệ và ẩn dữ liệu nhạy cảm.
- **Thêm `server/src/routes/tutors.js`:** Khai báo `tutorsRouter()` với 3 route `/featured`, `/`, `/:id`.
- **Sửa `server/src/app.js`:** Import `tutorsRouter` và mount tại `/api/tutors` trước `notFoundApi`.
- **Thêm `server/test/tutors.test.js`:** 9 ca kiểm thử unit và integration qua HTTP với `MongoMemoryServer` + `supertest`.
- **Cập nhật `docs/modules/search.md` và `docs/symbol-index.md`:** Đồng bộ hiện trạng, hợp đồng API và danh sách ký hiệu mới.
- **Không xóa file nào.** Không sửa `User.js`, `services/connections.js` hay thư mục `client/`.

## Hàm, endpoint và nơi gọi bị ảnh hưởng

- **Endpoints mới:** `GET /api/tutors/featured`, `GET /api/tutors`, `GET /api/tutors/:id` tại `server/src/routes/tutors.js`.
- **Hàm export mới tại `server/src/services/tutors.js`:** `normalizeText`, `haversineKm`, `extractCoords`, `encodeCursor`, `decodeCursor`, `parseSearchQuery`, `matchOffers`, `computeSearchRank`, `selectFeatured`, `toPublicTutorCard`, `toPublicTutorDetail`, `listFeaturedTutors`, `searchTutors`, `getPublicTutor`.
- **Nơi gọi hiện hữu được kích hoạt:** `client/src/pages/HomePage.jsx`, `client/src/pages/TutorsPage.jsx`, `client/src/pages/TutorProfilePage.jsx` (trước đó gọi 3 endpoint này nhưng nhận `404`).

## Thay đổi dữ liệu, trạng thái và tương thích

- Không thay đổi schema Mongoose (`User.js`) và không tạo collection mới.
- Đọc dữ liệu đã duyệt từ collection `verification` (`status: 'verified'`), đối chiếu `User` (`accountStatus: 'active'`, `tutorIncidents.length < 4`) và đọc `tutorStats` (nếu có; mặc định `P = 68`, `N = 0`, `D = 0`, `ratingAvg = null`).
- Hỗ trợ đọc tương thích hồ sơ cũ (`subjects`, `sessionFee`, `sessionDurationMinutes`) khi chưa có `offers`, nhưng từ chối khớp nếu người dùng lọc theo `level` (không suy diễn trình độ cho hồ sơ cũ).

## Kiểm thử

- `node --test server/test/tutors.test.js`: **9/9 đạt** (unit `normalizeText`, `matchOffers`, `computeSearchRank`, `selectFeatured`, `encodeCursor`/`decodeCursor`; integration `GET /api/tutors/featured`, `GET /api/tutors` lọc/sắp xếp/gần/cursor, lỗi `400 VALIDATION_ERROR`, `GET /api/tutors/:id` ẩn trường nhạy cảm và `404` khi bị khóa/chưa duyệt/disabled).
- `npm run test --workspace @educonect/server`: **31/31 đạt** (không làm hỏng các test auth, env, vercelHandler, workflow).
- `npm run test --workspace @educonect/client`: **1/1 đạt**.
- `npm run lint`: **Đạt** (exit code 0).
- `npm run build`: **Đạt** (`vite build` 52 modules thành công).
- **Chưa chạy:** `npm run test:production` (smoke test), kiểm thử trình duyệt thật E2E với dữ liệu Atlas thực tế và kiểm thử tải/cursor trên tập dữ liệu lớn.

## Tài liệu đã đồng bộ, quyết định và nợ kỹ thuật

- Đã đồng bộ `docs/modules/search.md` và `docs/symbol-index.md`.
- **Nợ kỹ thuật / điểm cần lưu ý:**
  1. `User.js` (`profileSchema`) hiện chưa lưu `coordinates` của gia sư (UC1), nên phần lọc/sắp xếp khoảng cách hiện chỉ có dữ liệu thật khi trường `coordinates` được bổ sung vào hồ sơ lưu duyệt.
  2. Phân trang đang lọc và sắp xếp trong bộ nhớ bằng `offset` trong `cursor`; cần chuyển sang truy vấn kết hợp chỉ mục + cursor keyset DB khi quy mô hồ sơ tăng.
  3. Cần đối chiếu giao diện `TutorCard` và `TutorProfilePage` ở Tác vụ 2 cho trường hợp hồ sơ công khai có `rate: null` hoặc `offers` nhiều dòng (hiện `TutorCard` chỉ hiển thị `tutor.rate`, `TutorProfilePage` chưa hiển thị toàn bộ bảng giá từng môn hay `positiveRate`/`criteriaSummary`).

## Bước tiếp theo & trạng thái ACCEPT

- **Tác vụ tiếp theo (UC3 Tác vụ 2):** Nâng cấp UI `TutorsPage.jsx`, `TutorCard.jsx` và `TutorProfilePage.jsx` theo `spec.md` (lọc từ khóa tên/môn, lớp, học phí min–max, sắp xếp uy tín/giá/gần nhất, tùy chọn ưu tiên gần/vị trí trình duyệt, nút xóa từng bộ lọc, phân trang nút "Xem thêm" theo `nextCursor`, bảng giá từng môn và `positiveRate`/`criteriaSummary`, hướng dẫn "Cách sắp xếp").
- **Trạng thái:** **Chờ ACCEPT** từ người dùng trước khi chuyển sang Tác vụ 2.
