import { Link } from 'react-router-dom'

const formatVnd = (value) => `${new Intl.NumberFormat('vi-VN').format(value)} VNĐ`

function TutorCard({ tutor, layout = 'grid' }) {
  return (
    <article className={`tutor-card tutor-card--${layout}`}>
      <div className="tutor-card__top">
        <div className={`tutor-card__avatar tutor-card__avatar--1`} aria-hidden="true">
          {tutor.avatar ? <img src={tutor.avatar} alt="" width="64" height="64" /> : tutor.name.slice(0, 1)}
        </div>
        <div className="tutor-card__body">
          <span className="tutor-card__caption">Đã xác minh · {tutor.ratingCount ? `${tutor.ratingAvg.toFixed(1)} ★ (${tutor.ratingCount} phụ huynh)` : 'Chưa có đánh giá'}</span>
          <h3>{tutor.name}</h3>
          <p>{tutor.headline} · {tutor.location}</p>
        </div>
      </div>

      <div className="tag-list">
        {tutor.subjects.slice(0, 3).map((item) => <span key={item}>{item}</span>)}
      </div>

      <p className="tutor-card__experience">{tutor.experience}</p>

      <div className="tutor-card__footer">
        <span>
          <small>Mức tham khảo</small>
          <strong>{formatVnd(tutor.rate)}/buổi · {tutor.durationMinutes} phút</strong>
        </span>
        <Link className="button button--outline button--small" to={`/tutors/${tutor.id}`}>
          Xem hồ sơ
        </Link>
      </div>
    </article>
  )
}

export default TutorCard
