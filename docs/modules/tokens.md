# UC5 · Sổ giao dịch Token

**Phụ trách** — Thi. [Yêu cầu UC5](../spec.md) · [Ký hiệu hiện có](../symbol-index.md)

**Hiện trạng khi tiếp nhận** — ledgerEntry trong demoReducer.js là hàm mô phỏng.

## Trách nhiệm và dữ liệu trao đổi

Sở hữu thay đổi số dư. UC4 cộng gói, UC2 giữ/trả/dùng, UC10 yêu cầu bồi hoàn. Trả kết quả và mã tham chiếu để đối chiếu.

## Trạng thái và tác động cần triển khai

Mua +2 khả dụng. Giữ chuyển 1 khả dụng vào đang giữ. Trả đảo thao tác giữ. Dùng giảm 1 đang giữ. Bồi hoàn cộng 1 khả dụng theo lần dùng gốc.

## Quy tắc bất biến

Số dư không âm. Một khoản giữ chỉ được trả hoặc dùng một lần. Một lần dùng chỉ được bồi hoàn một lần. Lịch sử giữ cả bút toán gốc và bút toán bù.

## Trường hợp biên và nghiệm thu

Cho hai kết nối tranh Token cuối, gửi lại yêu cầu sau timeout, gửi hai mã khiếu nại cùng lần dùng. So số dư với lịch sử sau mỗi bước.

## Tiến độ

17/12/2026 · Đã đối chiếu mã nguồn và lập đặc tả. [Phiên khởi tạo](../sessions/2026-12-17-docs.md). Các trạng thái mục tiêu ở trên cần được kiểm chứng khi triển khai.

## Xếp hạng v1 · thiết kế đề xuất

Sau ghi mua, đảo mua hoặc bồi hoàn, đồng bộ yêu cầu tính lại trong transaction nguồn. Hoàn khoản dùng ảnh hưởng H nếu cặp mất giao dịch hợp lệ cuối. Không cộng thêm T khi trả khoản giữ hoặc bồi hoàn.

Áp dụng [UC10.1–10.5](../spec.md) và [kiến trúc tính điểm](../architecture.md). [Biên bản](../sessions/2026-12-17-ranking.md).

## 18/12/2026 · [Phiên UC5](../sessions/2026-12-18-uc5-so-token.md)

Số dư mặc định 0, tokenBalances, tokenHolds và tokenLedger ghi cùng transaction. ID theo loại và mã gốc, khoản giữ chỉ trả hoặc dùng một lần. Bồi hoàn giữ nguyên số đã dùng và đánh dấu tính lại điểm.

Còn mở — UC10 cần xác nhận hợp đồng moderationCases. Chưa có nguồn mua bị đảo và phân trang sổ.


## [18/12/2026 · Yêu cầu triển khai UI thật](../sessions/2026-12-18-ui-realtime.md)

Giao dịch của tôi lấy từ sổ UC5 theo gia sư đăng nhập, phân biệt khả dụng, đang giữ, đã dùng, trả giữ và hoàn. Có mã, thời gian, biến động, tham chiếu và phân trang. Nhận token:changed sau commit rồi nạp lại số dư. Thử tải lại, đổi vai trò, hai tab và truy vấn chéo. Không dùng nút cộng thử.
