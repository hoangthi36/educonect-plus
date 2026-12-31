# 28/12/2026 · Admin · Dùng tài khoản cũ trong database mới

- Phụ trách: Codex; chế độ TUẦN TỰ. Theo yêu cầu người dùng tiếp tục dùng database mới nhưng giữ tài khoản Admin đã có, sao chép riêng tài khoản Admin từ `test` sang `educonect_prod` trên cùng cluster MongoDB cấu hình trong `.env`.
- Không đưa địa chỉ email thật, mật khẩu, hash, URI hoặc thông tin cá nhân vào biên bản này.

## Kiểm tra trước thao tác

- Tài khoản nguồn tồn tại, role admin, trạng thái active, có 12 quyền quản trị.
- Database đích được kiểm tra lại là `educonect_prod`, có 0 user; không trùng email hoặc ID nguồn.
- Script chỉ thêm khi tài khoản chưa tồn tại, không ghi đè tài khoản khác và không thay đổi dữ liệu nguồn.

## Kết quả

- Đã thêm đúng một tài khoản Admin vào `educonect_prod` bằng thao tác một document. Giữ ID, tên, email chuẩn hóa, hash mật khẩu và quyền từ tài khoản nguồn; không yêu cầu biết hoặc đổi mật khẩu gốc.
- Không sao chép user khác, phiên đăng nhập, token khôi phục, OTP, bài đăng hoặc dữ liệu nghiệp vụ. Tài khoản mới không pending OTP; không tự gán mốc email đã xác minh nếu nguồn chưa có.
- Đọc lại xác nhận role admin, active, 12 quyền, hash khớp nguồn, pending=false, user count đích=1. Tài khoản Admin tại `test` vẫn tồn tại; không xóa/chỉnh sửa nguồn.
- Chưa thử đăng nhập thành công trên hosting vì không sử dụng mật khẩu thật của người dùng. Render phải dùng MONGODB_URI trỏ `educonect_prod`; đăng nhập ở `/admin/login` bằng mật khẩu cũ. Cấu hình database trên Render chưa được đọc độc lập trong phiên này.

Không sửa mã nguồn hoặc cấu hình ứng dụng, không commit/push/redeploy. Chỉ cần cập nhật cấu hình Render nếu dịch vụ đang trỏ sang database khác.

## Kiểm tra tiếp sau phản hồi đăng nhập thất bại

- Người dùng báo lỗi Email hoặc mật khẩu không đúng. Đã xác định database Render thực sự dùng bằng một phiên ẩn danh mới do lượt kiểm tra tạo: session tương ứng chỉ xuất hiện tại `educonect_prod`. Không ghi cookie, session ID hoặc CSRF token vào tài liệu/log.
- Đọc lại Admin: active, role admin, activeRoles có admin, 12 quyền, pending=false và hash mật khẩu đích khớp nguồn. Vì vậy đã loại trừ nhầm database và thiếu tài khoản ở thời điểm kiểm tra này; chưa có bằng chứng lỗi code cần push.
- Người dùng chọn kiểm tra mật khẩu đang dùng qua ADMIN_PASSWORD trong `.env` local. Tại hai lượt kiểm tra, giá trị được lưu vẫn trống nên chưa có mật khẩu để so khớp hoặc đăng nhập thành công. Không đoán mật khẩu, không đặt lại, không đổi dữ liệu tài khoản. Tiếp tục khi người dùng lưu mật khẩu riêng trong file; chỉ xuất kết quả boolean và trạng thái HTTP, không xuất bí mật.
- Sau khi người dùng xác nhận đã lưu, đã gọi verifyPassword với đúng giá trị ADMIN_PASSWORD được đọc riêng từ `.env`: kết quả false đối với Admin active trong `educonect_prod`. Không thử login HTTP bằng mật khẩu không khớp để tránh tăng số lần đăng nhập sai. Chưa đổi mật khẩu; việc đặt lại bằng giá trị mới cần người dùng chọn rõ thao tác này. Không có thay đổi mã nguồn cần push từ chẩn đoán hiện tại.

## Đặt lại mật khẩu sau xác nhận của người dùng

- Người dùng đồng ý đặt lại mật khẩu Admin ở database mới theo ADMIN_PASSWORD đã lưu riêng trong `.env`. Giá trị đủ yêu cầu 12–128 ký tự; không xuất giá trị hoặc hash.
- Đã cập nhật đúng một Admin active trong `educonect_prod`, băm bằng hàm hashPassword hiện hành, tăng sessionVersion để thu hồi phiên cũ và xóa token reset/OTP tồn đọng. Giữ nguyên 12 quyền và thông tin tài khoản khác.
- Đọc lại xác nhận mật khẩu mới khớp. Hash và sessionVersion của tài khoản nguồn trong `test` không đổi.
- Kiểm thử trực tiếp trên Render bằng mật khẩu riêng: login 200 với role admin; /api/auth/me 200; /api/admin/summary 200. Đã logout phiên kiểm tra thành công 204. Không in password, cookie hoặc token.
- Không sửa code, không cần push hoặc redeploy. Người dùng đăng nhập bằng mật khẩu vừa lưu ở /admin/login; mật khẩu cũ của database test vẫn giữ nguyên.

## Kiểm tra giao diện khi người dùng tiếp tục báo sai mật khẩu

- Đọc lại xác nhận mật khẩu riêng trong `.env` vẫn khớp Admin active tại `educonect_prod`, pending=false, vai trò admin chưa bị thu hồi. Không đặt lại mật khẩu lần nữa.
- Chạy Chrome headless với hai browser context mới trên website Render thật. Cả `/login` và `/admin/login` đều trả login 200, role admin, chuyển đến `/admin`; `/api/auth/me` và `/api/admin/summary` đều 200, không có pageerror.
- Đã logout cả hai phiên kiểm tra, mỗi lượt trả 204. Không dùng hoặc sửa browser profile/phiên của người dùng, không in mật khẩu hoặc token.
- Lượt UI đầu bị lỗi mã hóa nhãn nút tiếng Việt trong script PowerShell, chưa gửi login; đã đổi sang selector form và chạy lại thành công cả hai trang.
- Ảnh đã xem xác nhận giao diện Admin thực tế: thư mục tạm `C:/Users/admin/AppData/Local/Temp/educonect-live-admin-Vwhy8g/`, gồm normal-success.png và admin-success.png. Không đưa ảnh hoặc dữ liệu người dùng vào Git.
- Chưa tái hiện được lỗi 401 trên browser context mới với mật khẩu đã lưu. Bước tiếp theo phía người dùng là thử cửa sổ ẩn danh và nhập đúng giá trị mật khẩu hiện tại, loại trừ thông tin cũ do trình duyệt tự điền. Không có thay đổi source cần push.
