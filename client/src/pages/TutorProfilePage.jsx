import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import ReportModal from '../components/ReportModal.jsx'
import { Result } from '../components/Resource.jsx'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import {
  criteriaLabels,
  documentKindLabels,
  formatRating,
  formatVnd,
} from '../utils/tutorFormat.js'
import NotFoundPage from './NotFoundPage.jsx'
import '../styles/onboarding.css'
import { vnDate } from '../utils/uc10.js'

function TutorProfilePage() {
  const { tutorId } = useParams()
  const resource = useResource('/api/tutors/' + encodeURIComponent(tutorId))

  if (resource.status === 404) return <NotFoundPage />
  return <Result resource={resource}>{(tutor) => <Profile tutor={tutor} />}</Result>
}

function formatReviewDate(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return vnDate(date)
}

function Profile({ tutor }) {
  const { user, mutate } = useAuth()
  const navigate = useNavigate()
  const reviewsResource = useResource('/api/reviews/tutor/' + encodeURIComponent(tutor.id))
  const canSeePriority = user?.role === 'tutor' && user.id === tutor.id
    || user?.role === 'admin' && user.permissions?.includes('accounts') && user.permissions?.includes('ranking')
  const ranking = useResource(canSeePriority ? user.role === 'admin' ? '/api/admin/tutors/' + tutor.id + '/ranking' : '/api/me/tutor-ranking' : null)
  const connections = useResource(user?.role === 'parent' ? '/api/connections' : null)
  const existing = connections.data?.items.find(item => item.tutorId === tutor.id && item.parentId === user?.id && !item.endedAt && ['pending', 'chat', 'confirmed'].includes(item.status))
  const requestId = useRef(crypto.randomUUID())
  const [sending, setSending] = useState(false)
  const [connectError, setConnectError] = useState('')
  const [reporting, setReporting] = useState(false)
  const [reportNotice, setReportNotice] = useState('')

  const name = tutor.name || 'Gia sư'
  const offers = Array.isArray(tutor.offers) ? tutor.offers : []
  const subjects = Array.isArray(tutor.subjects) ? tutor.subjects : []
  const availability = Array.isArray(tutor.availability) ? tutor.availability : []
  const verifiedDocs = (tutor.verifiedDocuments || []).filter((kind) => documentKindLabels[kind])
  const criteriaSummary = Object.keys(criteriaLabels).map(code => (tutor.criteriaSummary || []).find(item => item.code === code) || { code, count: 0, avg: null })
  const publicReviews = reviewsResource.data?.items ?? []
  const hasRatingSummary = tutor.ratingCount > 0 && Number.isFinite(tutor.ratingAvg)
  const hasAbout = Boolean(tutor.introduction || tutor.approach || tutor.experience || tutor.achievements)

  const sendConnect = async () => {
    if (sending) return
    setSending(true)
    setConnectError('')
    try {
      const created = await mutate('/api/connections', { targetId: tutor.id, requestId: requestId.current })
      navigate('/connections?id=' + created._id)
    } catch (error) {
      setConnectError(Object.values(error.fields ?? {}).join(' ') || error.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="profile-page request-profile">
      <div className="container">
        <nav className="breadcrumbs" aria-label="Đường dẫn trang">
          <Link to="/tutors">Tìm gia sư</Link>
          <span aria-hidden="true">/</span>
          <span>{name}</span>
        </nav>

        <div className="profile-layout">
          <div className="profile-main">
            <article className="profile-card profile-card--summary">
              <div className="profile-avatar tutor-card__avatar--1" aria-hidden="true">
                {tutor.avatar ? <img src={tutor.avatar} alt="" width="64" height="64" /> : name.slice(0, 1)}
              </div>
              <div>
                <span className="tutor-card__caption">
                  Đã xác minh · {formatRating(tutor.ratingAvg, tutor.ratingCount)}
                </span>
                <h1>{name}</h1>
                {tutor.headline && <p className="profile-headline">{tutor.headline}</p>}
                {tutor.education && <p className="profile-meta">{tutor.education}</p>}
                {tutor.occupation && <p className="profile-meta">Nghề nghiệp: {tutor.occupation}</p>}
                <p className="profile-meta">Khu vực tương đối: {tutor.location || 'Chưa cập nhật'}</p>
                {verifiedDocs.length > 0 && (
                  <div className="tutor-card__badges">
                    {verifiedDocs.map((kind) => (
                      <span className="verified-badge" key={kind}>✓ {documentKindLabels[kind]}</span>
                    ))}
                  </div>
                )}
              </div>
            </article>

            <article className="profile-card">
              <h2>Giới thiệu &amp; phương pháp</h2>
              {hasAbout ? (
                <>
                  {tutor.introduction && <p>{tutor.introduction}</p>}
                  {tutor.approach && (
                    <>
                      <h2>Phương pháp đồng hành</h2>
                      <p>{tutor.approach}</p>
                    </>
                  )}
                  {tutor.experience && (
                    <>
                      <h2>Kinh nghiệm</h2>
                      <p>{tutor.experience}</p>
                    </>
                  )}
                  {tutor.achievements && (
                    <>
                      <h2>Thành tích</h2>
                      <p>{tutor.achievements}</p>
                    </>
                  )}
                </>
              ) : (
                <p>Gia sư chưa cập nhật mô tả chi tiết.</p>
              )}
            </article>

            <article className="profile-card">
              <h2>Bảng giá &amp; lịch tham khảo</h2>
              {offers.length > 0 ? (
                <div className="offers-table-wrap">
                  <table className="offers-table">
                    <thead>
                      <tr>
                        <th>Môn học</th>
                        <th>Lớp / trình độ</th>
                        <th>Học phí / buổi</th>
                        <th>Thời lượng</th>
                        <th>Khung giờ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {offers.map((offer, index) => (
                        <tr key={`${offer.subject}-${offer.level}-${index}`}>
                          <td>{offer.subject || '—'}</td>
                          <td>{offer.level || '—'}</td>
                          <td>{Number.isFinite(offer.fee) ? formatVnd(offer.fee) : 'Thỏa thuận'}</td>
                          <td>{Number.isFinite(offer.minutes) ? `${offer.minutes} phút` : '—'}</td>
                          <td>{offer.availability || 'Thỏa thuận'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <>
                  {subjects.length > 0 && (
                    <div className="tag-list tag-list--large">
                      {subjects.map((subject) => <span key={subject}>{subject}</span>)}
                    </div>
                  )}
                  {availability.length > 0 && (
                    <>
                      <h2>Khung thời gian tham khảo</h2>
                      <div className="availability-list">
                        {availability.map((slot) => <span key={slot}>{slot}</span>)}
                      </div>
                    </>
                  )}
                </>
              )}
              <p className="profile-footnote">
                Lịch thực tế và học phí cuối cùng được hai bên thống nhất trước khi xác nhận học.
              </p>
            </article>

            <article className="profile-card">
              <h2>Đánh giá từ phụ huynh</h2>
              {hasRatingSummary ? (
                <>
                  <div className="rating-summary">
                    <strong>{tutor.ratingAvg.toFixed(1)}/5 ★</strong>
                    <span>{tutor.ratingCount} phụ huynh đã đánh giá</span>
                    {Number.isFinite(tutor.positiveRate) && (
                      <span>Tỷ lệ đánh giá tốt (≥ 4,0★): {Math.round(tutor.positiveRate)}%</span>
                    )}
                  </div>
                </>
              ) : <p>Chưa có đánh giá sao.</p>}
                  {criteriaSummary.length > 0 && (
                    <ul className="criteria-list">
                      {criteriaSummary.map((item) => (
                        <li key={item.code}>
                          <span>{criteriaLabels[item.code] || item.code}</span>
                          <strong>
                            {Number.isFinite(item.avg) && item.count > 0
                              ? `${item.avg.toFixed(1)}/5 (${item.count})`
                              : 'Chưa có dữ liệu'}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  )}

              {publicReviews.length > 0 ? (
                <ul className="public-reviews-list">
                  {publicReviews.map((review) => (
                    <li className="public-review-item" key={review.id}>
                      <div className="public-review-item__head">
                        <strong>{review.parentName}</strong>
                        <span className="muted">
                          {Number.isFinite(review.rating) ? `${review.rating.toFixed(1)}/5 ★ · ` : ''}
                          {formatReviewDate(review.submittedAt)}
                        </span>
                      </div>
                      <p>{review.comment}</p>
                    </li>
                  ))}
                </ul>
              ) : !hasRatingSummary ? (
                <p>Chưa có đánh giá.</p>
              ) : null}
            </article>
          </div>

          <aside className="profile-sidebar">
            {canSeePriority && <article className="profile-card"><h2>Điểm ưu tiên</h2>
              {ranking.error ? <p role="alert">{ranking.error} <button onClick={ranking.reload}>Thử lại</button></p>
                : !ranking.data ? <p role="status">Đang tải điểm ưu tiên…</p>
                  : Number.isFinite(ranking.data.stats?.priorityScore) ? <strong>{ranking.data.stats.priorityScore.toFixed(2)}/100</strong>
                    : <p>Chưa có kết quả tính điểm.</p>}
            </article>}
            <div className="profile-card profile-cta-card">
              <span>Mức phí tham khảo</span>
              <strong>
                {Number.isFinite(tutor.rate)
                  ? `${offers.length > 1 ? 'Từ ' : ''}${formatVnd(tutor.rate)}${tutor.durationMinutes ? ' / '+tutor.durationMinutes+' phút' : ''}`
                  : 'Chưa cập nhật'}
                {Number.isFinite(tutor.rate) && !tutor.durationMinutes && <small> /buổi</small>}
              </strong>
              <p>Học phí mỗi buổi do hai bên tự thỏa thuận. Phụ huynh không đặt cọc qua nền tảng.</p>

              {!user ? (
                <>
                  <Link
                    className="button button--primary"
                    to={`/login?next=${encodeURIComponent(`/tutors/${tutor.id}`)}`}
                  >
                    Đăng nhập phụ huynh để kết nối
                  </Link>
                  <small>Cần tài khoản phụ huynh để gửi yêu cầu trao đổi.</small>
                </>
              ) : user.id === tutor.id ? (
                <>
                  <p>Đây là hồ sơ công khai của bạn.</p>
                  <Link className="button button--outline" to="/account/profile">
                    Chỉnh sửa hồ sơ
                  </Link>
                </>
              ) : user.role === 'parent' ? (
                <>
                  <button
                    className="button button--primary"
                    type="button"
                    disabled={sending || !connections.data}
                    onClick={() => existing ? navigate('/connections?id=' + existing._id) : sendConnect()}
                  >
                    {sending ? 'Đang gửi yêu cầu…' : !connections.data ? 'Đang kiểm tra kết nối…' : existing ? (existing.status === 'pending' ? 'Đang chờ' : 'Mở trò chuyện') : 'Gửi yêu cầu trao đổi'}
                  </button>
                  {connectError && <p className="form-message form-message--error" role="alert">{connectError}</p>}
                  {connections.error && <p role="alert">{connections.error} <button onClick={connections.reload}>Thử lại</button></p>}
                  <small>Gửi yêu cầu không mất phí; liên hệ chỉ mở sau khi xác nhận học.</small>
                  <button
                    className="button button--ghost button--small"
                    type="button"
                    onClick={() => setReporting(true)}
                  >
                    Báo cáo hồ sơ
                  </button>
                  {reportNotice ? <p className="form-message form-message--success" role="status">{reportNotice}</p> : null}
                </>
              ) : user.role === 'tutor' ? (
                <>
                  <p>Chỉ vai trò phụ huynh có thể gửi yêu cầu trao đổi từ hồ sơ gia sư.</p>
                  <Link className="button button--outline" to="/account/profile">
                    Chuyển vai trò
                  </Link>
                </>
              ) : (
                <p>Tài khoản quản trị không gửi yêu cầu kết nối.</p>
              )}
            </div>

            <div className="privacy-card">
              <strong>Thông tin công khai có giới hạn</strong>
              <p>Chỉ hiển thị chuyên môn, khu vực tương đối, lịch tham khảo và mức phí dự kiến.</p>
            </div>
          </aside>
        </div>
      </div>
      {reporting ? (
        <ReportModal
          contextType="tutor_profile"
          contextId={tutor.id}
          targetName={name}
          onClose={() => setReporting(false)}
          onSubmitted={() => {
            setReporting(false)
            setReportNotice('Đã gửi phản ánh tới Admin xem xét.')
          }}
        />
      ) : null}
    </section>
  )
}

export default TutorProfilePage
