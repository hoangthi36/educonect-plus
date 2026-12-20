import { useState } from 'react'
import {
  CRITERIA_ITEMS,
  STAR_SCALE_LABELS,
  buildFinalReviewPayload,
  createEmptyReviewDraft,
  summarizeCriteriaDraft,
  toggleNoLessonDraft,
} from '../utils/teachingForm.js'

function CriteriaReviewForm({
  title = 'Phiếu đánh giá lớp học',
  subtitle = 'Đánh giá dựa trên điều bạn đã quan sát được trong quá trình học.',
  submitLabel = 'Gửi phiếu đánh giá',
  allowEmptyComment = false,
  busy = false,
  error = '',
  onSubmit,
  onCancel,
}) {
  const [draft, setDraft] = useState(() => createEmptyReviewDraft())
  const [clientError, setClientError] = useState('')
  const summary = summarizeCriteriaDraft(draft)

  const setAnswer = (key, value) => {
    setClientError('')
    setDraft((cur) => ({
      ...cur,
      answers: {
        ...cur.answers,
        [key]: value,
      },
    }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (busy) return
    const result = buildFinalReviewPayload(draft, { requireFeedback: !allowEmptyComment })
    if (result.error) {
      setClientError(result.error)
      return
    }
    setClientError('')
    await onSubmit(result.payload)
  }

  const shownError = clientError || error

  return (
    <form className="dashboard-card criteria-form admin-stack" onSubmit={handleSubmit}>
      <div className="dashboard-card__heading">
        <div>
          <h3>{title}</h3>
          {subtitle ? <p className="muted">{subtitle}</p> : null}
        </div>
        {onCancel ? (
          <button type="button" className="button button--ghost button--small" disabled={busy} onClick={onCancel}>
            Đóng
          </button>
        ) : null}
      </div>

      <p className="muted">
        Thang điểm: 1 Rất chưa đạt · 2 Cần cải thiện nhiều · 3 Đạt yêu cầu · 4 Tốt · 5 Rất tốt (mỗi tiêu chí chấm sao đóng góp 20%).
      </p>

      <label className="filter-checkbox">
        <input
          type="checkbox"
          checked={draft.noLesson}
          disabled={busy}
          onChange={(e) => {
            setClientError('')
            setDraft((cur) => toggleNoLessonDraft(cur, e.target.checked))
          }}
        />
        <span>Chưa diễn ra buổi học (đánh dấu cả 5 tiêu chí là Chưa đủ cơ sở đánh giá)</span>
      </label>

      <div className="criteria-rows">
        {CRITERIA_ITEMS.map((item) => {
          const currentValue = draft.answers[item.key]
          return (
            <div className="criteria-row" key={item.key}>
              <div className="criteria-row__head">
                <div>
                  <strong>{item.label}</strong>
                  <p className="muted">{item.question}</p>
                </div>
                <span className="neutral-status">
                  {Number.isInteger(currentValue)
                    ? `${currentValue}/5 · ${STAR_SCALE_LABELS[currentValue]}`
                    : currentValue === null
                      ? 'Chưa đủ cơ sở'
                      : 'Chưa chọn'}
                </span>
              </div>

              <div className="criteria-stars" role="group" aria-label={item.label}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-pressed={currentValue === star}
                    aria-label={`${item.label}: ${star} sao (${STAR_SCALE_LABELS[star]})`}
                    disabled={draft.noLesson || busy}
                    className={`star-btn${currentValue === star ? ' is-active' : ''}`}
                    onClick={() => setAnswer(item.key, star)}
                  >
                    {star} ★
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={currentValue === null}
                  disabled={busy}
                  className={`star-btn star-btn--na${currentValue === null ? ' is-active' : ''}`}
                  onClick={() => setAnswer(item.key, null)}
                >
                  Chưa đủ cơ sở đánh giá
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="admin-impact-box">
        <strong>Tóm tắt phiếu ({summary.answeredCount}/5 tiêu chí đã trả lời)</strong>
        <p className="muted">
          {summary.averageScore !== null
            ? `Điểm phiếu dự kiến: ${summary.averageScore.toFixed(2)}/5 (tính đều trên ${summary.scoredCount} tiêu chí có sao).`
            : summary.isFeedbackOnly
              ? 'Dưới 3 tiêu chí có sao: hệ thống ghi nhận phản hồi định tính (FEEDBACK_ONLY), không tạo điểm sao ảo.'
              : 'Hãy chọn số sao hoặc "Chưa đủ cơ sở đánh giá" cho đủ cả 5 dòng.'}
        </p>
      </div>

      {allowEmptyComment && !draft.noLesson ? (
        <label className="form-field">
          <span>Nhận xét (không bắt buộc)</span>
          <textarea
            rows={3}
            maxLength={1000}
            value={draft.comment}
            disabled={busy}
            onChange={(e) => {
              const nextComment = e.target.value
              setClientError('')
              setDraft((cur) => ({
                ...cur,
                comment: nextComment,
                shareComment: nextComment.trim() ? cur.shareComment : false,
              }))
            }}
            placeholder="Chia sẻ điều gia sư làm tốt hoặc cần cải thiện (có thể bỏ trống)..."
          />
        </label>
      ) : (
        <div className="account-form__grid">
          <label className="form-field">
            <span>Nhận xét (Điều gia sư làm tốt / cần cải thiện)</span>
            <textarea
              rows={3}
              maxLength={1000}
              value={draft.comment}
              disabled={busy}
              onChange={(e) => {
                const nextComment = e.target.value
                setClientError('')
                setDraft((cur) => ({
                  ...cur,
                  comment: nextComment,
                  shareComment: nextComment.trim() ? cur.shareComment : false,
                }))
              }}
              placeholder="Chia sẻ trải nghiệm thực tế của bạn (không bắt buộc nếu đã điền lý do bên cạnh)..."
            />
          </label>
          <label className="form-field">
            <span>Lý do chưa thể đánh giá / phản hồi riêng</span>
            <textarea
              rows={3}
              maxLength={1000}
              value={draft.explanation}
              disabled={busy}
              onChange={(e) => {
                setClientError('')
                setDraft((cur) => ({ ...cur, explanation: e.target.value }))
              }}
              placeholder="Ví dụ: Chưa học buổi đầu, hoặc ghi chú riêng tư khi nghỉ..."
            />
          </label>
        </div>
      )}

      <label className="filter-checkbox">
        <input
          type="checkbox"
          checked={draft.shareComment}
          disabled={busy || !draft.comment.trim()}
          onChange={(e) => setDraft((cur) => ({ ...cur, shareComment: e.target.checked }))}
        />
        <span>Đồng ý chia sẻ nhận xét công khai trên hồ sơ gia sư (qua kiểm duyệt)</span>
      </label>

      {shownError ? <div className="form-message form-message--error" role="alert">{shownError}</div> : null}

      <div className="account-form__actions">
        <button type="submit" className="button button--primary" disabled={busy}>
          {busy ? 'Đang gửi...' : submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className="button button--outline" disabled={busy} onClick={onCancel}>
            Hủy
          </button>
        ) : null}
      </div>
    </form>
  )
}

export default CriteriaReviewForm
