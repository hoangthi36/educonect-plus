import { vnDate } from './uc10.js'

export const CRITERIA_ITEMS = Object.freeze([
  {
    key: 'clarity',
    label: 'Khả năng truyền đạt',
    question: 'Khi học sinh chưa hiểu, gia sư có giải thích lại theo cách dễ hiểu hơn không?',
  },
  {
    key: 'preparation',
    label: 'Chuẩn bị và tổ chức',
    question: 'Buổi học có mục tiêu, nội dung và tài liệu phù hợp không?',
  },
  {
    key: 'commitment',
    label: 'Trách nhiệm và giao tiếp',
    question: 'Gia sư có giữ đúng cam kết và chủ động báo khi có thay đổi không?',
  },
  {
    key: 'support',
    label: 'Hỗ trợ học sinh',
    question: 'Gia sư có kiên nhẫn, tôn trọng và khuyến khích học sinh đặt câu hỏi không?',
  },
  {
    key: 'progress',
    label: 'Tiến độ học tập',
    question: 'So với mục tiêu ban đầu, học sinh đã tiến bộ đến mức nào?',
  },
])

export const STAR_SCALE_LABELS = Object.freeze({
  1: 'Rất chưa đạt',
  2: 'Cần cải thiện nhiều',
  3: 'Đạt yêu cầu',
  4: 'Tốt',
  5: 'Rất tốt',
})

export const NOTIFICATION_LABELS = Object.freeze({
  messageReceived: 'Bạn có tin nhắn mới',
  caseOpened: 'Có phản ánh mới',
  caseUpdated: 'Phản ánh đã được cập nhật',
  supportDone: 'Phiếu hỗ trợ đã hoàn tất',
  caseReplyRequested: 'Có phản ánh cần bạn giải trình trong mục Kết nối',
  supportEscalated: 'Yêu cầu hỗ trợ đã chuyển sang xử lý vụ việc',
  supportReply: 'Bạn có phản hồi mới trong Trung tâm hỗ trợ',
  refundCompleted: 'Đã hoàn 1 Token cho gia sư',
  refundRejected: 'Yêu cầu bồi hoàn không được duyệt',
  refundConfirmation: 'Vui lòng xem yêu cầu bồi hoàn trong mục Kết nối',
  teachingEnded: 'Lớp học đã kết thúc',
  finalReviewRequested: 'Mời phụ huynh gửi phiếu đánh giá cuối',
  periodicReviewRequested: 'Mời phụ huynh đánh giá định kỳ trong mục Lớp đang học',
  caseDecided: 'Đã có kết luận xử lý vụ việc',
  caseReversed: 'Quyết định vụ việc đã được đảo lại',
  tokenRefunded: 'Đã hoàn 1 Token vào ví',
  verified: 'Hồ sơ gia sư đã được xác minh',
  supplement: 'Hồ sơ xác minh cần bổ sung',
  rejected: 'Hồ sơ xác minh bị từ chối',
  accept: 'Yêu cầu trao đổi đã được đồng ý',
  decline: 'Yêu cầu trao đổi đã bị từ chối',
  confirm: 'Hai bên đã xác nhận học',
  close: 'Kết nối đã được đóng',
  propose: 'Có đề xuất học mới',
  revise: 'Có đề nghị sửa đề xuất học',
})

export function createEmptyReviewDraft() {
  return {
    formVersion: 'criteria-v2',
    answers: {
      clarity: undefined,
      preparation: undefined,
      commitment: undefined,
      support: undefined,
      progress: undefined,
    },
    noLesson: false,
    comment: '',
    explanation: '',
    shareComment: false,
  }
}

export function toggleNoLessonDraft(draft, nextNoLesson) {
  if (!nextNoLesson) {
    return { ...draft, noLesson: false }
  }
  return {
    ...draft,
    noLesson: true,
    answers: {
      clarity: null,
      preparation: null,
      commitment: null,
      support: null,
      progress: null,
    },
  }
}

export function summarizeCriteriaDraft(draft) {
  const answers = draft?.answers || {}
  const missingKeys = []
  let answeredCount = 0
  let scoredCount = 0
  let starSum = 0

  for (const item of CRITERIA_ITEMS) {
    const val = answers[item.key]
    if (val === undefined) {
      missingKeys.push(item.key)
      continue
    }
    answeredCount += 1
    if (Number.isInteger(val) && val >= 1 && val <= 5) {
      scoredCount += 1
      starSum += val
    }
  }

  const isFeedbackOnly = answeredCount === CRITERIA_ITEMS.length && scoredCount < 3
  const averageScore = scoredCount >= 3 ? starSum / scoredCount : null

  return {
    answeredCount,
    scoredCount,
    missingKeys,
    isFeedbackOnly,
    averageScore,
  }
}

export function buildFinalReviewPayload(draft, { requireFeedback = true } = {}) {
  const summary = summarizeCriteriaDraft(draft)
  if (summary.missingKeys.length > 0) {
    return {
      error: 'Vui lòng chọn số sao hoặc "Chưa đủ cơ sở đánh giá" cho đủ cả 5 tiêu chí.',
      payload: null,
    }
  }

  const cleanAnswers = {}
  for (const item of CRITERIA_ITEMS) {
    const val = draft.answers[item.key]
    if (draft.noLesson && val !== null) {
      return {
        error: 'Khi chọn "Chưa diễn ra buổi học", cả 5 tiêu chí phải ở trạng thái chưa đủ cơ sở.',
        payload: null,
      }
    }
    if (val !== null && (!Number.isInteger(val) || val < 1 || val > 5)) {
      return {
        error: 'Giá trị sao mỗi tiêu chí phải từ 1 đến 5 hoặc "Chưa đủ cơ sở".',
        payload: null,
      }
    }
    cleanAnswers[item.key] = val
  }

  const comment = typeof draft.comment === 'string' ? draft.comment.trim() : ''
  const explanation = typeof draft.explanation === 'string' ? draft.explanation.trim() : ''
  if (requireFeedback && !comment && !explanation && summary.scoredCount < 3) {
    return {
      error: 'Cần nhập nhận xét hoặc lý do chưa thể đánh giá trước khi gửi.',
      payload: null,
    }
  }
  if (comment.length > 1000 || explanation.length > 1000) {
    return {
      error: 'Nhận xét và lý do tối đa 1000 ký tự.',
      payload: null,
    }
  }

  return {
    error: '',
    payload: {
      formVersion: 'criteria-v2',
      answers: cleanAnswers,
      noLesson: Boolean(draft.noLesson),
      comment,
      explanation,
      shareComment: Boolean(comment && draft.shareComment),
    },
  }
}

export function formatTeachingDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return vnDate(date, true)
}
