import { Report } from '../features/Reports.jsx'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { Connect } from './PostsPage.jsx'
import Resource from '../components/Resource.jsx'
import { Link, useParams } from 'react-router-dom'

const formatVnd = (value) => `${new Intl.NumberFormat('vi-VN').format(value)} VNĐ`

function TutorProfilePage() {
  const { tutorId } = useParams()
  return <Resource path={'/api/tutors/' + encodeURIComponent(tutorId)}>{tutor => <Profile tutor={tutor} />}</Resource>
}

function Profile({ tutor }) {
  const {user}=useAuth()

  return (
    <section className="profile-page">
      <div className="container">
        <nav className="breadcrumbs" aria-label="Đường dẫn trang">
          {user?.role==='tutor'?<Link to="/posts">Nhu cầu học</Link>:<Link to="/tutors">Tìm gia sư</Link>}
          <span aria-hidden="true">/</span>
          <span>{tutor.name}</span>
        </nav>



        <div className="profile-layout">
          <div className="profile-main">
            <article className="profile-card profile-card--summary">
              <div className={`profile-avatar tutor-card__avatar--1`} aria-hidden="true">
                {tutor.avatar ? <img src={tutor.avatar} alt="" width="64" height="64" /> : tutor.name.slice(0, 1)}
              </div>
              <div>
                <span className="tutor-card__caption">Đã xác minh · {tutor.ratingCount ? `${tutor.ratingAvg.toFixed(1)} ★ (${tutor.ratingCount} phụ huynh)` : 'Chưa có đánh giá'}</span>
                <h1>{tutor.name}</h1>
                <p className="profile-headline">{tutor.headline}</p>
                <p className="profile-meta">{tutor.education}</p>
                <p className="profile-meta">Khu vực tương đối: {tutor.location}</p>

              </div>
            </article>

            <article className="profile-card">
              <h2>Giới thiệu</h2>
              <p>{tutor.introduction}</p>
              <h2>Phương pháp đồng hành</h2>
              <p>{tutor.approach}</p>
            </article>

            <article className="profile-card">
              <h2>Môn học có thể trao đổi</h2>
              <div className="tag-list tag-list--large">
                {tutor.subjects.map((subject) => <span key={subject}>{subject}</span>)}
              </div>
              <h2>Bảng giá mỗi buổi</h2>
              {tutor.offers.map((o,i)=><p key={i}>{o.subject} · {o.level} · {formatVnd(o.fee)} / {o.minutes} phút · {o.availability}</p>)}
              <h2>Khung thời gian tham khảo</h2>
              <div className="availability-list">
                {tutor.availability.map((slot) => <span key={slot}>{slot}</span>)}
              </div>
              <p className="profile-footnote">Lịch thực tế cần được hai bên trao đổi lại; bản hiện tại chưa có đặt lịch.</p>
            </article>
          </div>

          <aside className="profile-sidebar">
            <div className="profile-card profile-cta-card">
              <span>Mức phí tham khảo</span>
              <strong>{formatVnd(tutor.rate)} <small>/buổi</small></strong>
              <p className="profile-session-duration">Thời lượng mỗi buổi: <strong>{tutor.durationMinutes} phút</strong></p>
              <p>Học phí mỗi buổi do hai bên tự thỏa thuận. Phụ huynh không đặt cọc qua nền tảng.</p>
              {user?.role==='parent'&&user.id!==tutor.id&&<Report record={{_id:'profile:'+tutor.id}}/>}
              <Connect targetId={tutor.id} role="tutor"/>
            </div>

            <div className="privacy-card">
              <strong>Thông tin công khai có giới hạn</strong>
              <p>Chỉ hiển thị chuyên môn, khu vực tương đối, lịch tham khảo và mức phí dự kiến.</p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}

export default TutorProfilePage
