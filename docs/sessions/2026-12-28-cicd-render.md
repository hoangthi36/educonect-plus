# 28/12/2026 · CI/CD · GitHub Actions và Render

- Phụ trách: Codex; chế độ TUẦN TỰ, thực hiện phạm vi CI/CD người dùng yêu cầu tiếp sau bản tạm tắt OTP.
- Hiện trạng: nhánh `integration` tại `4a49d2e`, remote integration khớp HEAD; các thay đổi không OTP đang ở local. Chưa có workflow hoặc Render service. Người dùng xác nhận chưa tạo Render và đã có MongoDB online.
- Kết quả local: thêm workflow CI và Blueprint Render, giữ nguyên chế độ không OTP. Không thay đổi module thanh toán, quyền, chat hoặc schema DB.

## Thay đổi

- `.github/workflows/ci.yml`: chạy push/PR cho integration/main; Ubuntu 24.04, Node từ `.nvmrc`, npm cache, install đúng lockfile, lint, tests, build và production smoke. Chỉ contents:read, không có secret production. Một job không có skip condition để service Render nhìn thấy kết quả rõ ràng. Checkout/setup-node v7 được ghim theo commit đã đối chiếu bằng git ls-remote từ repo chính thức.
- `render.yaml`: Node Web Service Free Singapore, branch integration, autoDeployTrigger checksPass, build npm ci + React, start npm start, health /api/ready. Node 22.20.0 trùng local. Tắt OTP/sandbox/worker, sinh session secret và yêu cầu nhập Mongo URI riêng trên Render.
- `config/env.js`: production ưu tiên APP_ORIGIN rõ ràng; nếu thiếu thì lấy RENDER_EXTERNAL_URL do Render cấp. Vẫn kiểm HTTPS/origin; development vẫn yêu cầu APP_ORIGIN. Không cần đoán URL trước khi tạo service. Thêm test fallback/override/URL sai.
- `.env.example` cập nhật cách đặt origin. Thêm `docs/modules/deployment.md`, cập nhật architecture, accounts và symbol-index. Không đổi nghiệp vụ nên giữ spec của bản không OTP.
- Giữ công việc local của phiên không OTP; không reset nhánh hoặc merge main. Các thay đổi đăng ký không OTP cần đi cùng workflow khi đưa bản deploy lên integration. `.env` thật, node_modules và client/dist không thuộc commit.

## Kiểm chứng trước khi đưa lên GitHub

- YAML của workflow và render.yaml parse đạt bằng js-yaml đã có trong repo.
- Workflow đạt kiểm tra SchemaStore với AJV hiện có. Validator draft-07 có cảnh báo về sibling keywords của các nhánh event không sử dụng; cấu hình push/PR/jobs hiện hành hợp lệ. Chưa dùng Render API validator vì chưa kết nối tài khoản Render.
- `npm ci --include=dev --ignore-scripts --dry-run --offline --no-audit --no-fund`: đạt kiểm tra lockfile; đây là dry-run, chưa phải bằng chứng cài native dependency trên Linux.
- `npm test` với biến môi trường fixture giống CI: đạt 139/139 (16 client, 123 server), không lỗi/bỏ qua. Không sử dụng DB online hoặc bí mật thật.
- `npm run lint`: đạt.
- `npm run build`: đạt.
- `npm run test:production`: đạt smoke cùng origin/static/API/deep link/secret paths/secure cookie với DB tạm.
- `git diff --check`: đạt trước bàn giao.

## Triển khai ngoài local

Mục tiêu là đưa bản không OTP và cấu hình CI/CD lên nhánh integration rồi theo dõi lần CI đầu trên GitHub. Kết quả cài dependency/test thật trên Ubuntu phải xem workflow run của commit đó; kết quả local không thay thế runner GitHub.

Render chưa có service khi ghi biên bản này. Đã kiểm tra plugin directory theo skill Plugin Management và chuẩn bị kết nối Render để tạo service; không yêu cầu người dùng dán credentials vào chat. Khi kết nối, dùng repo/branch/Blueprint đã chuẩn bị và nhập Mongo URI trực tiếp vào phần environment của Render. Lần tạo service đầu tiên là thao tác deploy riêng; các lần code push tiếp theo dùng After CI Checks Pass. Theo dõi /api/ready và commit đang chạy, sau đó kiểm đăng ký/login/WSS/thanh toán theo deployment.md. Chưa coi pipeline hoặc ứng dụng là đã deploy thành công khi chưa có service/live URL.

Không tạo Compose/Caddy trong phiên này. Không gửi thư hoặc giao dịch thật. Phần tạo Render/live smoke còn phụ thuộc kết nối dịch vụ; không tự thay DB hoặc bật lại OTP.
