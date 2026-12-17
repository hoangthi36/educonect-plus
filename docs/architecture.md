# Educonect+ · Kiến trúc và triển khai

[Đặc tả](spec.md) · [Quy tắc và prompt](agent.md) · [API và hàm](symbol-index.md) · [Module](modules/) · [Biên bản](sessions/)

## Hiện trạng trong mã nguồn bàn giao ngày 17/12/2026

Một repository npm workspaces, Node 22.x, JavaScript ESM. React + Vite dùng React Router. Express 5 sử dụng MongoDB qua Mongoose, Argon2 và phiên máy chủ lưu bằng connect-mongo. Mã hiện có cho đăng ký, đăng nhập, đăng xuất, hồ sơ riêng, phân quyền, thống kê người dùng. Các trang danh mục đọc dữ liệu mẫu. Playground chạy reducer trong bộ nhớ và còn mô phỏng Buổi 0. Chuẩn nghiệp vụ mới nằm ở UC2.

~~~mermaid
flowchart TD
  U[Trình duyệt] -->|Trang và tài nguyên| V[Vercel]
  V --> SPA[client/dist]
  U -->|/api/*| F[api/index.js]
  F --> H[server/src/vercelHandler.js]
  H --> A[Express createApp]
  L[Dev Vite proxy] --> N[server/src/server.js]
  N --> A
  A --> R[Auth, profile, admin]
  R --> M[(MongoDB)]
  A --> S[Session store]
  S --> M
  SPA -. /demo .-> D[Reducer cục bộ]
~~~

- **Local** — từ root, dùng Node theo `.nvmrc`, chạy `npm ci --include=dev`. Chỉ khi thiếu .env mới sao chép .env.example. Đặt MONGODB_URI cho DB dev, SESSION_SECRET riêng ít nhất 32 ký tự, APP_ORIGIN khớp origin Vite, ví dụ http://127.0.0.1:5173. Chạy `npm run dev`. Vite chuyển /api đến 127.0.0.1:3000.
- **Kiểm tra** — `npm run lint`, `npm test`, `npm run build`. Đọc điều kiện DB của test trước khi chạy. Dùng DB kiểm thử tách biệt. `npm run test:auth` gọi bộ test server. Xem server/scripts/smokeProduction.mjs trước khi chạy `npm run test:production`. Lệnh `npm run seed:admin` dùng ADMIN_EMAIL, ADMIN_PASSWORD và ADMIN_NAME tùy chọn, chỉ chạy khi có yêu cầu cấp tài khoản.
- **Vercel** — chọn root repository theo vercel.json. Build client/dist. Rewrite /api trước SPA fallback, truyền __path cho handler khôi phục URL. Handler tái dùng khởi tạo khi có thể, trả 503 khi khởi tạo lỗi. Đặt APP_ORIGIN HTTPS đúng môi trường cùng biến DB và phiên phía server. Kiểm tra /api/health, /api/ready, tải lại deep link và đăng nhập trên môi trường được phép.
- **Node chạy lâu dài** — entry server/src/server.js gọi createApp. Ở production Express có thể phục vụ client/dist sau build. Không khởi động server.listen trong api/index.js.

## Hướng phát triển

Giữ một ứng dụng Express chia module. Bổ sung theo từng UC khi cần. Luồng đọc đi từ trang React qua API, middleware, logic nghiệp vụ, model và bộ chọn trường trả về. Luồng ghi kiểm tra phiên, quyền sở hữu, đầu vào và CSRF tại server. Mỗi module chỉ ghi dữ liệu thuộc trách nhiệm của mình. Tách hàm nghiệp vụ ra khỏi router khi nhiều nơi cùng gọi.

| Phạm vi | Nơi phụ trách chính | Tích hợp |
|---|---|---|
| [UC1](modules/accounts.md) và [UC8](modules/security.md) | Thi | Hồ sơ, quyền, xác minh → UC3, 7. Tách dữ liệu công khai khỏi hồ sơ riêng |
| [UC2](modules/connections.md), [UC4](modules/payments.md), [UC5](modules/tokens.md), [UC6](modules/teaching.md) | Thi, Duy Anh làm UI UC6 | UC2 yêu cầu UC5 giữ/trả/dùng, UC4 yêu cầu cộng, UC6 cung cấp trạng thái cho UC10 |
| [UC3](modules/search.md), [UC7](modules/posts.md), [UC9](modules/support.md), [UC10](modules/reviews.md) | Duy Anh | UC10 cung cấp mức ưu tiên, yêu cầu UC5 bồi hoàn và UC8 áp dụng quyền |
| Giao diện dùng chung | Duy Anh phụ trách khung và dashboard, Thi phụ trách phiên và guard | Admin layout riêng. Giữ Brand, SiteHeader, SiteFooter, PublicLayout và CSS hiện có làm chuẩn Client |

### Ranh giới cần giữ khi viết code

1. **Chuyển đổi dữ liệu** — User hiện có một role và giá chung sessionFee. Thiết kế hồ sơ vai trò riêng, đọc tương thích dữ liệu cũ. Không tự gán lớp hoặc giá suy diễn cho từng môn. Tài khoản admin tách riêng. Mọi thay đổi quyền phải kiểm tra phía server.
2. **Đồng thời** — ghi nhận xác nhận học, tiêu thụ khoản giữ và tạo lớp trong cùng giao dịch MongoDB khi dùng nhiều collection. Kiểm tra môi trường hỗ trợ transaction trước. Ràng buộc duy nhất theo sự kiện và giao dịch gốc, kiểm tra trạng thái cũ khi cập nhật. Thông báo phát sau commit, có khóa chống gửi lại. Không dựa vào bộ nhớ của một instance.
3. **Chat và nhắc việc** — đề xuất API lưu tin trước, đồng bộ theo con trỏ khi kết nối lại. Chọn transport realtime phù hợp môi trường trước khi triển khai. Nếu cần socket dài hạn, bố trí tiến trình Node phù hợp. Nhắc đánh giá bằng tác vụ theo lịch có thể chạy lại, kiểm tra trạng thái lớp tại lúc gửi. Các phần này chưa có trong ZIP.
4. **Tệp** — Express giới hạn JSON 16 KB. Thiết kế tải tệp riêng, kiểm tra quyền trước upload và download, dùng kho riêng cho CCCD và bằng chứng. OCR chỉ thuộc ảnh bài công khai. Không đưa tệp thật vào fixture.
5. **Thanh toán** — nguồn đối soát cần chốt theo spec. Chỉ backend ghi nhận sự kiện thành công đã xác thực. Phân biệt tiền bán Token với học phí do hai bên tự trả.
6. **Kiểm thử tích hợp** — chạy luồng tạo hồ sơ → xét duyệt → tìm đúng giá → gửi yêu cầu từ hai phía → giữ → xác nhận hoặc đóng → nghỉ → đánh giá → xét hoàn. Kiểm tra thêm sự kiện lặp, hai yêu cầu đồng thời, phiên hết hạn, truy cập chéo và lỗi giữa chừng.
