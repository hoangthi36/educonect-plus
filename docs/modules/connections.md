# UC2 · Trao đổi và kết nối

**Phụ trách** — Thi. [Yêu cầu UC2](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — DemoStore.jsx, demoReducer.js và DemoChatPanel.jsx chỉ mô phỏng.

## Trách nhiệm và dữ liệu trao đổi

Quản lý cặp, chat, đề xuất và quyền chia sẻ. Gọi UC5 khi cần biến động Token và UC6 khi xác nhận.

## Trạng thái và tác động cần triển khai

Chờ → từ chối hoặc trao đổi → chờ xác nhận → đã xác nhận. Trước xác nhận, đóng trao đổi trả khoản giữ. Sửa đề xuất thay phiên bản, quay lại trao đổi.

## Quy tắc bất biến

Mỗi kết nối chỉ giữ một Token của gia sư. Chỉ người nhận được duyệt đề xuất hiện hành. Lọc cả nội dung đề xuất trước xác nhận, khóa file phía server.

## Trường hợp biên và nghiệm thu

Gửi chéo hai yêu cầu cùng cặp, duyệt sau khi đóng, bấm lặp, hết Token, mạng mất sau commit. Kiểm tra hai chiều và thử đồng thời đóng với xác nhận, chỉ một kết quả có hiệu lực.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.
