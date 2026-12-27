// Danh mục UC10.7. Đây là mẫu để soạn chính sách, không tự công bố.
export const REPORT_REASONS = [
  ['T01', 'schedule', 'Lịch hẹn', 'Đến muộn, thay đổi không báo', 'Thỏa thuận giờ và tin nhắn hoặc dấu thời gian thực tế', 5, 30],
  ['T02', 'commitment', 'Cam kết', 'Bỏ hẹn, tự ý nghỉ trái thỏa thuận', 'Lịch đã chốt và trao đổi xác nhận bỏ hẹn hoặc dừng', 10, 60],
  ['T03', 'content', 'Nội dung', 'Dạy sai phạm vi đã thống nhất', 'Đề xuất đã xác nhận và tài liệu hoặc trao đổi thể hiện sai lệch', 10, 60],
  ['T04', 'contact', 'Liên hệ', 'Cố tình lách kiểm soát trước xác nhận', 'Mã tin nhắn, bài đăng hoặc nhật ký có ngữ cảnh', 10, 60],
  ['T05', 'profile', 'Hồ sơ', 'Giả mạo trình độ, danh tính', 'Hồ sơ đã công bố và căn cứ để admin đối chiếu tài liệu gốc', 20, 90],
  ['T06', 'conduct', 'Ứng xử', 'Quấy rối, đe dọa, tiết lộ dữ liệu', 'Đoạn trao đổi hoặc nội dung bị phát tán đã che thông tin trẻ em', 20, 90],
  ['T07', 'fraud', 'Gian lận', 'Thao túng đánh giá, Token hoặc bồi hoàn', 'Mã giao dịch và trao đổi hoặc lịch sử đối soát liên quan', 20, 90],
  ['P01', 'schedule', 'Lịch hẹn', 'Đổi sát giờ trái cam kết', 'Lịch và thời điểm báo đổi', 5, 30],
  ['P02', 'commitment', 'Cam kết', 'Bỏ hẹn hoặc cung cấp nhu cầu sai có chủ ý', 'Bài đăng hoặc đề xuất và trao đổi liên quan', 10, 60],
  ['P03', 'tuition', 'Học phí', 'Vi phạm thỏa thuận thanh toán trực tiếp', 'Thỏa thuận, căn cứ đã dạy và trao đổi đối soát đã che dữ liệu ngân hàng', 10, 60],
  ['P04', 'contact', 'Liên hệ', 'Cố tình lách kiểm soát', 'Tin nhắn hoặc nhật ký có ngữ cảnh', 10, 60],
  ['P05', 'conduct', 'Ứng xử', 'Quấy rối, đe dọa hoặc tiết lộ dữ liệu', 'Tin nhắn, hình ảnh liên quan đã che thông tin riêng', 20, 90],
  ['P06', 'fraud', 'Gian lận', 'Ép đánh giá, giả bằng chứng, thông đồng hoàn Token', 'Lịch sử trao đổi và mã vụ việc hoặc giao dịch', 20, 90],
].map(([code, groupCode, groupLabel, label, evidenceRules, penaltyPoints, durationDays]) => ({
  code, groupCode, groupLabel, label, evidenceRules, penaltyPoints, durationDays,
  countsTowardK: code === 'T02', isOther: false, active: true,
}))
