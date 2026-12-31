export function supportSuggestions({ user, verificationStatus, availableTokens, connections = [], reviewForm, finalClass }) {
  if (!user || user.tutorLocked) return []
  const result = []
  if (user.role === 'tutor' && verificationStatus && verificationStatus !== 'verified') result.push({
    key: 'VERIFY_PROFILE', title: verificationStatus === 'pending' ? 'Hồ sơ đang chờ duyệt' : 'Hoàn thiện hồ sơ gia sư',
    text: verificationStatus === 'pending' ? 'Theo dõi kết quả và yêu cầu bổ sung hồ sơ.' : 'Hoàn thiện thông tin và nộp hồ sơ xác minh.',
    label: 'Xem hồ sơ xác minh', to: '/tutor/dashboard#verification',
  })
  if (user.role === 'tutor' && availableTokens === 0) result.push({ key: 'TOKEN_GUIDE', title: 'Bạn đã hết Token khả dụng', text: 'Xem số dư, điều kiện sử dụng và các gói Token.', label: 'Xem Token', to: '/tutor/credits' })
  const proposal = connections.find(item => item.status === 'chat' && item.proposal && item.proposal.author !== user.id)
  if (proposal) result.push({ key: 'CONFIRM_CLASS', title: 'Có đề xuất học chờ xác nhận', text: 'Kiểm tra lịch học và học phí trước khi xác nhận.', label: 'Xem đề xuất học', to: '/connections?id=' + encodeURIComponent(proposal._id) })
  const canReview = reviewForm?.eligiblePeriodKey && !reviewForm.existingReviews?.some(item => item.periodKey === reviewForm.eligiblePeriodKey)
  if (user.role === 'parent' && (finalClass || canReview)) result.push({ key: 'REVIEW_CLASS', title: finalClass ? 'Lớp học cần đánh giá cuối' : 'Bạn có thể đánh giá lớp học', text: 'Gửi đánh giá dựa trên quá trình học thực tế.', label: 'Xem lớp học', to: '/connections?tab=classes&connection=' + encodeURIComponent(finalClass?.connectionId || reviewForm.connectionId || '') })
  return result
}

export function guideForQuestion(title = '', role) {
  if (/xác minh|hiển thị|duyệt hồ sơ/i.test(title) && role === 'tutor') return { to: '/tutor/dashboard#verification', label: 'Mở xác minh hồ sơ' }
  if (/token|giao dịch|nạp|thanh toán/i.test(title) && role === 'tutor') return { to: '/tutor/credits', label: 'Xem Token và giao dịch' }
  if (/đánh giá|lớp học|kết thúc/i.test(title)) return { to: '/connections?tab=classes', label: 'Mở lớp học' }
  if (/tìm.*gia sư/i.test(title)) return { to: '/tutors', label: 'Tìm gia sư' }
  if (/kết nối|xác nhận|liên hệ|điện thoại/i.test(title)) return { to: '/connections', label: 'Mở tin nhắn' }
  if (/đăng ký/i.test(title)) return { to: '/register', label: 'Đăng ký' }
  return null
}
