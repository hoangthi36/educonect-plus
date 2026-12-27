import { Link } from 'react-router-dom'
import {
  documentKindLabels,
  formatDistance,
  formatRating,
  formatVnd,
} from '../utils/tutorFormat.js'

function TutorCard({ tutor, layout = 'grid' }) {
  const name = tutor.name || 'Gia sư'
  const subjects = Array.isArray(tutor.subjects) ? tutor.subjects : []
  const verifiedDocs = (tutor.verifiedDocuments || []).filter((kind) => documentKindLabels[kind])
  const distanceLabel = formatDistance(tutor.distanceKm)
  const metaParts = [tutor.headline, tutor.location, distanceLabel].filter(Boolean)
  const matchedLabel = [tutor.matchedOffer?.subject, tutor.matchedOffer?.level].filter(Boolean).join(' · ')
  const feeLabel = Number.isFinite(tutor.rate)
    ? `${formatVnd(tutor.rate)}/buổi${tutor.durationMinutes ? ` · ${tutor.durationMinutes} phút` : ''}`
    : 'Chưa cập nhật'

  return (
    <article className={`tutor-card tutor-card--${layout}`}>
      <div className="tutor-card__top">
        <div className="tutor-card__avatar tutor-card__avatar--1" aria-hidden="true">
          {tutor.avatar ? <img src={tutor.avatar} alt="" width="64" height="64" /> : name.slice(0, 1)}
        </div>
        <div className="tutor-card__body">
          <span className="tutor-card__caption">
            Đã xác minh · {formatRating(tutor.ratingAvg, tutor.ratingCount)}
          </span>
          <h3>{name}</h3>
          {metaParts.length > 0 && <p>{metaParts.join(' · ')}</p>}
        </div>
      </div>

      {subjects.length > 0 && (
        <div className="tag-list">
          {subjects.slice(0, 3).map((item) => <span key={item}>{item}</span>)}
        </div>
      )}

      {matchedLabel && <p className="tutor-card__matched">Phù hợp: {matchedLabel}</p>}

      {verifiedDocs.length > 0 && (
        <div className="tutor-card__badges">
          {verifiedDocs.map((kind) => (
            <span className="verified-badge" key={kind}>✓ {documentKindLabels[kind]}</span>
          ))}
        </div>
      )}

      {tutor.experience && <p className="tutor-card__experience">{tutor.experience}</p>}

      <div className="tutor-card__footer">
        <span>
          <small>Mức tham khảo</small>
          <strong>{feeLabel}</strong>
        </span>
        <Link className="button button--outline button--small" to={`/tutors/${tutor.id}`}>
          Xem hồ sơ
        </Link>
      </div>
    </article>
  )
}

export default TutorCard
