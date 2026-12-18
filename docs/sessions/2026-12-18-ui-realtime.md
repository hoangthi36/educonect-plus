# 18/12/2026 · Đặc tả UI thật và realtime

Chỉ cập nhật tài liệu. Đầu vào gồm spec UC10 v2, biên bản UC2 và báo cáo tiến độ do Thi cung cấp. Chưa đối chiếu source ngày 18/12 trên máy Windows.

- File sửa gồm spec.md, architecture.md, agent.md, symbol-index.md và modules/{accounts,security,connections,search,posts,payments,tokens,teaching,reviews,support}.md. Thêm modules/admin.md và biên bản này.
- Hàm ứng dụng thêm, sửa, xóa trong phiên này đều bằng 0. Hợp đồng socket và admin là mục tiêu. Lịch sử polling mô tả bản cần thay.
- Kiểm thử ứng dụng chưa chạy. Dùng checklist docs/agent.md khi sửa source. Không suy ra trạng thái code từ ngày cập nhật docs.
- Còn mở gồm hạ tầng WebSocket production, đối soát, email, quét tệp, lưu khóa lặp, chính sách học lại, hệ số UC10 và xử lý hồ sơ cũ. Không tự duyệt, tự cấp Token hoặc tạo dữ liệu giả để vượt bước bị chặn.
