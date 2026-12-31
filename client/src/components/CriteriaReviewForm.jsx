import { useId, useState } from 'react'
import Uc10Modal from './Uc10Modal.jsx'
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
  subtitle = '',
  submitLabel = 'Gửi đánh giá',
  allowEmptyComment = false,
  busy = false,
  error = '',
  onSubmit,
  onCancel,
}) {
  const [draft, setDraft] = useState(() => createEmptyReviewDraft())
  const formId = useId()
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

  const content = (
    <form id={formId} className="dashboard-card criteria-form admin-stack" onSubmit={handleSubmit}>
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
        Thang điểm: 1 Rất chưa đạt · 2 Cần cải thiện nhiều · 3 Đạt yêu cầu · 4 Tốt · 5 Rất tốt. Khi chấm đủ 5 tiêu chí, mỗi tiêu chí đóng góp 20%.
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
              ? 'Dưới 3 tiêu chí có sao: hệ thống lưu phản hồi định tính, chưa tính vào điểm sao.'
              : 'Hãy chọn số sao hoặc "Chưa đủ cơ sở đánh giá" cho đủ cả 5 dòng.'}
        </p>
      </div>

      {!draft.noLesson && (allowEmptyComment || summary.scoredCount >= 3) ? (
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
        <span>Chia sẻ nhận xét công khai trên hồ sơ gia sư</span>
      </label>
      <p className="muted">Điểm được ghi nhận ngay, không cần gia sư duyệt. Nhận xét hợp lệ tự công khai; nội dung có cảnh báo được kiểm tra riêng.</p>

      {shownError ? <div className="form-message form-message--error" role="alert">{shownError}</div> : null}

      {!onCancel && <div className="account-form__actions">
        <button type="submit" className="button button--primary" disabled={busy}>
          {busy ? 'Đang gửi...' : submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className="button button--outline" disabled={busy} onClick={onCancel}>
            Hủy
          </button>
        ) : null}
      </div>}
    </form>
  )
  return onCancel ? <Uc10Modal title={title} onClose={onCancel} busy={busy} wide footer={<>
    <button type="button" className="button button--outline" onClick={onCancel} disabled={busy}>Quay lại</button>
    <button form={formId} className="button button--primary" disabled={busy}>{busy ? 'Đang gửi…' : submitLabel}</button>
  </>}>{subtitle && <p>{subtitle}</p>}{content}</Uc10Modal> : content
}

export default CriteriaReviewForm
