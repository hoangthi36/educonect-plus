# CI/CD và triển khai Render

## Cấu hình hiện hành

Repo: `hoangthi36/educonect-plus`. Nhánh deploy: `integration`; không cần chuyển hoặc merge vào `main`. Giữ `ENABLE_EMAIL_OTP=false`, đăng ký bằng email thử nghiệm đúng định dạng và đăng nhập bằng mật khẩu. Gmail/OTP được giữ để bật sau. Không dùng Brevo.

`.github/workflows/ci.yml` chạy khi push hoặc mở/cập nhật PR vào `integration`/`main`. Một job trên Ubuntu 24.04 dùng Node theo `.nvmrc`, cài đúng lockfile rồi lần lượt chạy:

1. `npm ci --include=dev --no-audit --no-fund`
2. `npm run lint`
3. `npm test`
4. `npm run build`
5. `npm run test:production`

Test dùng MongoDB tạm và cấu hình fixture, không cần secret GitHub hoặc DB online. Workflow chỉ có quyền đọc repo, không gửi email, không chạy thanh toán thật. GitHub Actions được ghim theo commit của bản v7 đã kiểm tra. UI desktop/mobile tiếp tục chạy local bằng `test:ui:auth`/`test:ui:otp`; chưa đưa hai script UI vào workflow này.

`render.yaml` mô tả một Node Web Service Free ở Singapore. Express phục vụ React build, REST và Socket.IO chung origin. Code tự dùng `RENDER_EXTERNAL_URL` khi production không đặt `APP_ORIGIN`; nếu đặt thủ công thì giá trị đó được ưu tiên và phải là HTTPS origin hợp lệ. [Biến do Render cấp](https://render.com/docs/environment-variables)

```mermaid
flowchart LR
  A[Push integration] --> B[GitHub CI]
  B -->|Đạt| C[Render build và deploy]
  C --> D[/api/ready]
  B -->|Lỗi| E[Dừng auto-deploy]
```

Render sử dụng `autoDeployTrigger: checksPass`, tương ứng **After CI Checks Pass**. Các push code bình thường chỉ tự deploy sau khi các CI checks đạt; nhánh `main` chỉ chạy CI, không thay service của `integration`. Lần tạo service đầu tiên, manual deploy và đồng bộ thay đổi Blueprint là thao tác triển khai riêng, cần xem lại kế hoạch trước khi áp dụng. Không dùng deploy hook hoặc đưa token Render vào GitHub. [Tích hợp CI trên Render](https://render.com/docs/deploys)

## Tạo dịch vụ lần đầu

1. Đưa bản không OTP cùng `ci.yml` và `render.yaml` lên GitHub nhánh `integration`, kiểm tra tab Actions và chờ job CI đạt.
2. Tại Render, kết nối tài khoản GitHub có quyền truy cập repo. Chọn **New > Blueprint**, repo `hoangthi36/educonect-plus`, branch `integration`, file `render.yaml`.
3. Xem kế hoạch chỉ tạo service Free `educonect-plus`. Điền `MONGODB_URI` trực tiếp trên Render bằng chuỗi kết nối MongoDB online/Atlas của bạn, gồm tên database dành cho bản deploy. Không đưa chuỗi này vào Git, tài liệu hoặc chat. Database phải hỗ trợ transaction và cho phép kết nối từ dịch vụ Render.
4. Blueprint tự tạo `SESSION_SECRET` và đặt các biến runtime; OTP, payment sandbox và review worker đều false. Node version trùng `.nvmrc` (22.20.0). Không đặt `APP_ORIGIN` nếu dùng URL Render mặc định.
5. Chọn **Deploy Blueprint** sau khi kiểm tra cấu hình. Xem build/runtime logs và health `/api/ready`. [Hướng dẫn Blueprint](https://render.com/docs/infrastructure-as-code)

Nếu tạo **Web Service** thủ công thay vì Blueprint, nhập các trường tương ứng:

| Trường | Giá trị |
|---|---|
| Branch | `integration` |
| Root Directory | Để trống |
| Runtime | Node |
| Plan / Region | Free / Singapore |
| Build | `npm ci --include=dev --no-audit --no-fund && npm run build` |
| Start | `npm start` |
| Health check | `/api/ready` |
| Auto-Deploy | After CI Checks Pass |
| Environment | `NODE_ENV=production`, `NODE_VERSION=22.20.0`, `ENABLE_EMAIL_OTP=false`, `PAYMENT_SANDBOX=false`, `ENABLE_REVIEW_WORKER=false` |
| Bí mật | `MONGODB_URI` và `SESSION_SECRET` ngẫu nhiên ít nhất 32 ký tự |

## Xác nhận sau deploy

Kiểm tra URL trang chủ và deep link `/login`, `/api/health`, `/api/ready`; đăng ký bằng email thử nghiệm, đăng nhập, reload và đăng xuất. Với tài khoản gia sư đã duyệt, kiểm tra kết nối/chat hai chiều qua WSS, lịch sử và Token. Với PayOS thật cần thêm đủ `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` trên Render và đăng ký webhook theo [module thanh toán](payments.md). Chưa có các khóa này thì thanh toán giá dương không khả dụng; giá 0 dùng luồng cấp Token đã có.

Không tự seed Admin mỗi lần deploy; dùng tài khoản quản trị online hiện có hoặc cấp một lần theo quy trình nội bộ. Email recovery tạm ngắt. Review worker vẫn false theo cấu hình hiện tại. Render Free có sleep, giới hạn RAM và filesystem tạm; cần kiểm thực tế OCR/tải tệp và realtime sau khi tạo service. Không coi CI xanh là bằng chứng mọi tích hợp online đã hoạt động. [Giới hạn Render Free](https://render.com/docs/free)

## Các lần cập nhật tiếp theo

Giữ nhánh `integration`, commit/push thay đổi. Xem Actions; nếu CI lỗi thì sửa bước lỗi trước khi deploy. Khi CI đạt, xem Deploys của Render và xác nhận commit đang chạy khớp commit vừa kiểm. Chuyển service sang `main` chỉ khi chủ dự án quyết định đổi nhánh triển khai; không force-push để bỏ qua lỗi CI.

Khi thay đổi `render.yaml`, đọc lại kế hoạch Blueprint vì có thể đổi cấu hình hoặc tạo tài nguyên. Nếu rollback bằng Deploy a specific commit, kiểm tra lại Auto-Deploy trước lần cập nhật sau. Chưa thiết lập Compose/Caddy trong cấu hình này.
