import MyReviewComments from './MyReviewComments.jsx'
import TutorReviewAppeals from './TutorReviewAppeals.jsx'
import ActionMenu from '../components/ActionMenu.jsx'
import { useSearchParams } from 'react-router-dom'
import { useState } from 'react'
import CriteriaReviewForm from '../components/CriteriaReviewForm.jsx'
import ReportModal from '../components/ReportModal.jsx'
import { NOTIFICATION_LABELS, formatTeachingDate } from '../utils/teachingForm.js'
import { formatVnd } from '../utils/tutorFormat.js'
import { apiRequest } from './auth/api.js'
import { useAuth } from './auth/AuthContext.jsx'
import CaseActions from './CaseActions.jsx'
import { useResource } from './auth/useResource.js'
import { shortCode } from '../utils/uc10.js'

const REPORT_STATUS_LABELS = Object.freeze({
  open: 'Mới tiếp nhận',
  in_review: 'Đang xét',
  pending_supplement: 'Chờ bổ sung',
  resolved: 'Đã kết luận',
})

function TeachingPanel({ connectionView = false }) {
  const { user, mutate, upload } = useAuth()
  const teaching = useResource('/api/teaching')
  const notifications = useResource(connectionView ? null : '/api/teaching/notifications')
  const reports = useResource('/api/reports/mine')

  const [busy, setBusy] = useState(false)
  const [actionState, setActionState] = useState(null)
  const [reportTarget, setReportTarget] = useState(null)
  const [actionError, setActionError] = useState('')
  const [tutorReason, setTutorReason] = useState('')
  const [banner, setBanner] = useState(null)

  const reloadAll = () => {
    teaching.reload()
    notifications.reload()
    reports.reload()
  }

  const closeAction = () => {
    setActionState(null)
    setActionError('')
    setTutorReason('')
  }

  const submitReviewAction = async (payload) => {
    if (!actionState || busy) return
    setBusy(true)
    setActionError('')
    setBanner(null)
    const { mode, record } = actionState
    try {
      if (mode === 'parent_end') {
        await mutate(`/api/teaching/${encodeURIComponent(record._id)}/end`, { review: payload })
        setBanner({ kind: 'success', text: 'Đã ghi nhận kết thúc lớp và lưu phiếu đánh giá cuối.' })
      } else if (mode === 'parent_final') {
        await mutate(`/api/teaching/${encodeURIComponent(record._id)}/final`, payload)
        setBanner({ kind: 'success', text: 'Đã gửi phiếu đánh giá cuối cho lớp học đã kết thúc.' })
      } else if (mode === 'parent_periodic') {
        const res = await mutate(
          `/api/teaching/${encodeURIComponent(record._id)}/reviews/${encodeURIComponent(actionState.periodKey)}`,
          payload,
          'PUT',
        )
        setBanner({
          kind: 'success',
          text: res?.review?.status === 'FEEDBACK_ONLY'
            ? `Đã lưu phản hồi định tính cho kỳ ${actionState.periodKey}.`
            : `Đã lưu đánh giá định kỳ ${actionState.periodKey}.`,
        })
      }
      closeAction()
      reloadAll()
    } catch (error) {
      const details = error.fields ? Object.values(error.fields).join(' ') : ''
      setActionError(details || error.message || 'Không thể gửi phiếu đánh giá.')
      if (error.status === 409) reloadAll()
    } finally {
      setBusy(false)
    }
  }

  const openPeriodicReview = async (record) => {
    if (busy) return
    closeAction()
    setBanner(null)
    setBusy(true)
    try {
      const formMeta = await apiRequest(`/api/teaching/${encodeURIComponent(record._id)}/review-form`, {
        headers: user ? { 'x-active-role': user.role } : {},
      })
      if (!formMeta.eligiblePeriodKey) {
        setBanner({ kind: 'error', text: 'Lớp học đã kết thúc. Vui lòng dùng phiếu đánh giá cuối.' })
        return
      }
      setActionState({
        mode: 'parent_periodic',
        record,
        periodKey: formMeta.eligiblePeriodKey,
        tutorName: formMeta.tutorName || '',
        subject: formMeta.subject || record.proposal?.content || '',
      })
    } catch (error) {
      const details = error.fields ? Object.values(error.fields).join(' ') : ''
      setBanner({ kind: 'error', text: details || error.message || 'Không thể mở biểu mẫu đánh giá định kỳ.' })
    } finally {
      setBusy(false)
    }
  }

  const submitTutorEnd = async (event) => {
    event.preventDefault()
    if (!actionState || actionState.mode !== 'tutor_end' || busy) return
    const trimmed = tutorReason.trim()
    if (!trimmed) {
      setActionError('Vui lòng nhập lý do kết thúc lớp học.')
      return
    }
    setBusy(true)
    setActionError('')
    setBanner(null)
    try {
      await mutate(`/api/teaching/${encodeURIComponent(actionState.record._id)}/end`, {
        reason: trimmed,
      })
      setBanner({
        kind: 'success',
        text: 'Đã kết thúc lớp dạy và gửi lời mời đánh giá cuối tới phụ huynh.',
      })
      closeAction()
      reloadAll()
    } catch (error) {
      const details = error.fields ? Object.values(error.fields).join(' ') : ''
      setActionError(details || error.message || 'Không thể kết thúc lớp dạy.')
      if (error.status === 409) reloadAll()
    } finally {
      setBusy(false)
    }
  }

  const [viewParams] = useSearchParams()
  const selectedConnection = connectionView ? viewParams.get('connection') : null
  const records = (teaching.data?.items ?? []).filter(item => !selectedConnection || item.connectionId === selectedConnection)
  const activeRecords = records.filter((item) => item.status === 'active')
  const endedRecords = records.filter((item) => item.status === 'ended')
  const pendingFinalCount = user?.role === 'parent'
    ? endedRecords.filter((item) => item.finalRequested).length
    : 0
  const notifItems = notifications.data?.items ?? []
  const myReports = reports.data?.items ?? []

  const uploadSupplement = async (reportId, event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy) return
    setBusy(true)
    setBanner(null)
    try {
      await upload(`/api/reports/${encodeURIComponent(reportId)}/evidence?filename=${encodeURIComponent(file.name)}`, file)
      setBanner({ kind: 'success', text: 'Đã bổ sung chứng cứ cho phản ánh.' })
      reports.reload()
    } catch (error) {
      setBanner({ kind: 'error', text: error.message || 'Không thể bổ sung chứng cứ.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section id="reviews" className="admin-stack" aria-label="Quản lý lớp học và thông báo">
      {!connectionView && <CaseActions />}
      {user.role === 'tutor' ? <TutorReviewAppeals /> : <MyReviewComments />}
      <article className="dashboard-card admin-stack">
        <div className="dashboard-card__heading teaching-heading">
          <div>
            <h2>{user?.role === 'tutor' ? 'Lớp đang dạy & đã kết thúc' : 'Lớp đang học & đánh giá cuối'}</h2>
            <p className="muted">
              {user?.role === 'tutor' ? 'Kết thúc lớp không tự hoàn Token đã dùng. ' : ''}Bạn có thể gửi yêu cầu xem xét tại <a className="text-link" href="/support">Trung tâm hỗ trợ</a>.
            </p>
          </div>
          <div className="admin-actions-row">
            <span className="neutral-status">{user?.role === 'tutor' ? 'Đang dạy' : 'Đang học'}: {activeRecords.length}</span>
            {pendingFinalCount > 0 ? (
              <span className="post-status-pill post-status-pill--pending">
                Cần đánh giá cuối: {pendingFinalCount}
              </span>
            ) : null}
          </div>
        </div>

        {banner ? (
          <div className={`form-message form-message--${banner.kind}`} role="status">
            {banner.text}
          </div>
        ) : null}

        {actionState?.mode === 'tutor_end' ? (
          <form className="admin-impact-box admin-stack" onSubmit={submitTutorEnd}>
            <div className="dashboard-card__heading">
              <h3>Kết thúc lớp dạy ({actionState.record.proposal?.content || 'Lớp học'})</h3>
              <button type="button" className="button button--ghost button--small" disabled={busy} onClick={closeAction}>
                Hủy
              </button>
            </div>
            <p className="muted">
              Lý do nghỉ được lưu riêng tư (không hiển thị cho phụ huynh). Sau khi xác nhận, hệ thống mời phụ huynh hoàn thành phiếu đánh giá cuối.
            </p>
            <label className="form-field">
              <span>Lý do kết thúc lớp dạy (bắt buộc)</span>
              <textarea
                required
                rows={3}
                maxLength={1000}
                value={tutorReason}
                disabled={busy}
                onChange={(e) => setTutorReason(e.target.value)}
                placeholder="Ghi rõ lý do kết thúc lớp dạy..."
              />
            </label>
            {actionError ? <div className="form-message form-message--error" role="alert">{actionError}</div> : null}
            <div className="account-form__actions">
              <button type="submit" className="button button--danger" disabled={busy}>
                {busy ? 'Đang xử lý...' : 'Xác nhận kết thúc lớp'}
              </button>
              <button type="button" className="button button--outline" disabled={busy} onClick={closeAction}>
                Quay lại
              </button>
            </div>
          </form>
        ) : null}

        {actionState && (
          actionState.mode === 'parent_end'
          || actionState.mode === 'parent_final'
          || actionState.mode === 'parent_periodic'
        ) ? (
          <CriteriaReviewForm
            key={`${actionState.mode}:${actionState.record._id}:${actionState.periodKey || ''}`}
            title={actionState.mode === 'parent_end'
              ? 'Kết thúc lớp học & đánh giá cuối'
              : actionState.mode === 'parent_periodic'
                ? `Đánh giá định kỳ (${actionState.periodKey})`
                : 'Hoàn thành phiếu đánh giá cuối cho lớp đã kết thúc'}
            subtitle={actionState.mode === 'parent_periodic'
              ? ([actionState.tutorName, actionState.subject].filter(Boolean).join(' · ') || 'Lớp đang học')
                : actionState.record.proposal?.content || 'Lớp học'}
            submitLabel={actionState.mode === 'parent_end'
              ? 'Xác nhận kết thúc & gửi phiếu'
              : actionState.mode === 'parent_periodic'
                ? 'Lưu đánh giá định kỳ'
                : 'Gửi phiếu đánh giá cuối'}
            allowEmptyComment={actionState.mode === 'parent_periodic'}
            busy={busy}
            error={actionError}
            onSubmit={submitReviewAction}
            onCancel={closeAction}
          />
        ) : null}

        {teaching.error ? (
          <div className="form-message form-message--error" role="alert">
            <span>{teaching.error}</span>{' '}
            <button type="button" className="button button--outline button--small" onClick={teaching.reload}>
              Thử lại
            </button>
          </div>
        ) : !teaching.data ? (
          <p className="muted" role="status">Đang tải danh sách lớp học...</p>
        ) : records.length === 0 ? (
          <p className="muted">Chưa có lớp học nào được xác nhận. Khi hai bên xác nhận đề xuất học ở mục Kết nối, lớp sẽ hiển thị tại đây.</p>
        ) : (
          <div className="teaching-list">
            {records.map((record) => {
              const isEnded = record.status === 'ended'
              const isEndedByMe = isEnded && record.endedBy === user?.id
              const needsParentFinal = isEnded && record.finalRequested && user?.role === 'parent'
              return (
                <article className="teaching-card" key={record._id}>
                  <div className="post-card__topline">
                    <span className={`post-status-pill ${isEnded ? 'post-status-pill--closed' : 'post-status-pill--published'}`}>
                      {isEnded ? 'Đã kết thúc' : 'Đang học / dạy'}
                    </span>
                  </div>

                  <h3>{record.proposal?.content || 'Lớp học đã xác nhận'}</h3>
                  <dl className="post-details">
                    <div><dt>Lịch học</dt><dd>{record.proposal?.schedule || 'Theo thỏa thuận'}</dd></div>
                    <div>
                      <dt>Học phí</dt>
                      <dd>{Number.isFinite(record.proposal?.fee) ? formatVnd(record.proposal.fee) : 'Thỏa thuận'}</dd>
                    </div>
                    <div><dt>Xác nhận lúc</dt><dd>{formatTeachingDate(record.confirmedAt)}</dd></div>
                    {isEnded ? (
                      <div>
                        <dt>Kết thúc lúc</dt>
                        <dd>{formatTeachingDate(record.endedAt)} ({isEndedByMe ? 'Bạn kết thúc' : 'Đối phương kết thúc'})</dd>
                      </div>
                    ) : null}
                  </dl>

                  <div className="post-card__actions">
                    {!isEnded && user?.role === 'parent' ? (
                      <>
                        <button
                          type="button"
                          className="button button--outline button--small"
                          disabled={busy}
                          onClick={() => openPeriodicReview(record)}
                        >
                          Đánh giá định kỳ
                        </button>
                        <button
                          type="button"
                          className="button button--danger button--small"
                          disabled={busy}
                          onClick={() => {
                            closeAction()
                            setActionState({ mode: 'parent_end', record })
                          }}
                        >
                          Kết thúc học &amp; gửi phiếu cuối
                        </button>
                      </>
                    ) : null}

                    {!isEnded && user?.role === 'tutor' ? (
                      <button
                        type="button"
                        className="button button--danger button--small"
                        disabled={busy}
                        onClick={() => {
                          closeAction()
                          setActionState({ mode: 'tutor_end', record })
                        }}
                      >
                        Kết thúc dạy
                      </button>
                    ) : null}

                    {needsParentFinal ? (
                      <button
                        type="button"
                        className="button button--primary button--small"
                        disabled={busy}
                        onClick={() => {
                          closeAction()
                          setActionState({ mode: 'parent_final', record })
                        }}
                      >
                        Gửi phiếu đánh giá cuối
                      </button>
                    ) : null}

                    {isEnded && record.finalRequested && user?.role === 'tutor' ? (
                      <span className="muted">Đã mời phụ huynh gửi phiếu đánh giá cuối.</span>
                    ) : null}

                    <ActionMenu actions={[{ label: 'Báo cáo', disabled: busy, onClick: () => setReportTarget(record) }]} />
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </article>

      {reportTarget ? (
        <ReportModal
          contextType="teaching"
          contextId={reportTarget._id}
          targetName={reportTarget.proposal?.content || 'Lớp học'}
          onClose={() => setReportTarget(null)}
          onSubmitted={() => {
            setReportTarget(null)
            setBanner({ kind: 'success', text: 'Đã gửi phản ánh tới Admin xem xét.' })
            reports.reload()
          }}
        />
      ) : null}

      {myReports.length > 0 ? (
        <article className="dashboard-card admin-stack">
          <div className="dashboard-card__heading">
            <h3>Phản ánh đã gửi ({myReports.length})</h3>
          </div>
          <ul className="notifications-list">
            {myReports.map((item) => (
              <li key={item.id}>
                <div>
                  {item.summary}{' '}
                  <span className="neutral-status">{REPORT_STATUS_LABELS[item.status] || item.status}</span>
                  {item.supplementNote ? <div><small className="muted">Bổ sung: {item.supplementNote}</small></div> : null}
                  {item.publicConclusion ? <div><small className="muted">Kết luận: {item.publicConclusion}</small></div> : null}
                </div>
                {item.status !== 'resolved' ? (
                  <label className="button button--outline button--small">
                    Bổ sung chứng cứ
                    <input
                      type="file"
                      hidden
                      accept="image/jpeg,image/png,application/pdf"
                      disabled={busy}
                      onChange={(e) => uploadSupplement(item.id, e)}
                    />
                  </label>
                ) : null}
              </li>
            ))}
          </ul>
        </article>
      ) : null}

      {!connectionView && <article className="dashboard-card admin-stack">
        <div className="dashboard-card__heading">
          <h3>Thông báo hệ thống</h3>
        </div>

        {notifications.error ? (
          <div className="form-message form-message--error" role="alert">
            <span>{notifications.error}</span>{' '}
            <button type="button" className="button button--outline button--small" onClick={notifications.reload}>
              Thử lại
            </button>
          </div>
        ) : !notifications.data ? (
          <p className="muted">Đang tải thông báo...</p>
        ) : notifItems.length === 0 ? (
          <p className="muted">Chưa có thông báo mới cho vai trò hiện tại.</p>
        ) : (
          <ul className="notifications-list">
            {notifItems.map((item) => (
              <li key={item._id}>
                <div>
                  <strong>{NOTIFICATION_LABELS[item.type] || 'Có cập nhật mới'}</strong>
                  <small className="muted"> · Tham chiếu: {shortCode(item.reference)}</small>
                </div>
                <small className="muted">{formatTeachingDate(item.createdAt)}</small>
              </li>
            ))}
          </ul>
        )}
      </article>}
    </section>
  )
}

export default TeachingPanel
