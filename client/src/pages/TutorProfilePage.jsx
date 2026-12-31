import ReviewReportForm from '../components/ReviewReportForm.jsx'
import ActionMenu from '../components/ActionMenu.jsx'
import ExpandableText from '../components/ExpandableText.jsx'
import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import ReportModal from '../components/ReportModal.jsx'
import { Result } from '../components/Resource.jsx'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import {
  documentKindLabels,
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

function Stars({ rating }) {
  return <div className="review-stars" role="img" aria-label={rating.toFixed(1) + '/5 sao'}>
    <span style={{ width: rating * 20 + '%' }}>★★★★★</span>★★★★★
  </div>
}

function ReviewPage({ tutorId, cursor = '' }) {
  const { user } = useAuth()
  const [report, setReport] = useState(null)
  const [notice, setNotice] = useState('')
  const ownProfile = user?.role === 'tutor' && user.id === tutorId
  const [expanded, setExpanded] = useState(false)
  const { data, error, reload } = useResource('/api/reviews/tutor/' + encodeURIComponent(tutorId)
    + '?limit=3&cursor=' + encodeURIComponent(cursor))
  if (error) return <p role="alert">{error} <button onClick={reload}>Thử lại</button></p>
  if (!data) return <p role="status">Đang tải nhận xét…</p>
  if (!data.items.length) return null
  return <>
    {report && <ReviewReportForm review={report} tutorId={tutorId} appeal={ownProfile} onClose={() => setReport(null)} onSubmitted={() => { setReport(null); setNotice(ownProfile ? 'Đã gửi kháng nghị.' : 'Đã gửi báo cáo.') }} />}
    {notice && <p role="status">{notice}</p>}
    <ul className="public-reviews-list">
      {data.items.map((review, index) => (
        <li className="public-review-item" key={index}>
          <div className="public-review-item__head">
            <span className="review-avatar" aria-hidden="true">{review.parentName.split(' ').at(-1)[0]}</span>
            <div><strong>{review.parentName}</strong><Stars rating={review.rating} /></div>
            <time className="muted">{formatReviewDate(review.submittedAt)}</time>
          </div>
          <ExpandableText>{review.comment}</ExpandableText>
          {user && ['parent', 'tutor'].includes(user.role) && review.publicId && <ActionMenu actions={[{ label: ownProfile ? 'Kháng nghị nhận xét' : 'Báo cáo nhận xét', onClick: () => { setReport(review); setNotice('') } }]} />}
        </li>
      ))}
    </ul>
    {data.nextCursor && (expanded
      ? <ReviewPage tutorId={tutorId} cursor={data.nextCursor} />
      : <button className="button button--outline button--small" onClick={() => setExpanded(true)}>Xem thêm</button>)}
  </>
}

function Profile({ tutor }) {
  const { user, mutate } = useAuth()
  const navigate = useNavigate()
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
                  Đã xác minh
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
                  {tutor.introduction && <ExpandableText>{tutor.introduction}</ExpandableText>}
                  {tutor.approach && (
                    <>
                      <h2>Phương pháp đồng hành</h2>
                      <ExpandableText>{tutor.approach}</ExpandableText>
                    </>
                  )}
                  {tutor.experience && (
                    <>
                      <h2>Kinh nghiệm</h2>
                      <ExpandableText>{tutor.experience}</ExpandableText>
                    </>
                  )}
                  {tutor.achievements && (
                    <>
                      <h2>Thành tích</h2>
                      <ExpandableText>{tutor.achievements}</ExpandableText>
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
              {tutor.ratingCount > 0 && tutor.ratingAvg >= 1 && Number.isFinite(tutor.ratingAvg) ? (
                <>
                  <div className="rating-summary">
                    <strong>{tutor.ratingAvg.toFixed(1)}</strong>
                    <div><Stars rating={tutor.ratingAvg} /><span>{tutor.ratingCount} lượt đánh giá</span></div>
                  </div>
                  <ReviewPage key={tutor.id} tutorId={tutor.id} />
                </>
              ) : <p className="muted review-empty">Gia sư chưa có đánh giá</p>}
            </article>
          </div>

          <aside className="profile-sidebar">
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
                  <ActionMenu actions={[{ label: 'Báo cáo hồ sơ', onClick: () => setReporting(true) }]} />
                  {reportNotice ? <p className="form-message form-message--success" role="status">{reportNotice}</p> : null}
                </>
              ) : user.role === 'tutor' ? null : (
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
