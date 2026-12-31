import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import ExpandableText from './ExpandableText.jsx'
import { formatDistance, formatRating, formatVnd } from '../utils/tutorFormat.js'

export default function TutorCard({ tutor, layout = 'grid' }) {
  const [imageFailed, setImageFailed] = useState(false)
  useEffect(() => setImageFailed(false), [tutor.avatar])
  const name = tutor.name || 'Gia s?'
  const subjects = tutor.offers?.length ? [...new Set(tutor.offers.map(offer => [offer.subject, offer.level].filter(Boolean).join(" · ")))] : tutor.subjects || []
  const fee = Number.isFinite(tutor.rate) ? formatVnd(tutor.rate) + "/buổi" + (tutor.durationMinutes ? " · " + tutor.durationMinutes + " phút" : '') : "Thỏa thuận"
  return <article className={'tutor-card tutor-card--' + layout}>
    <div className="tutor-card__top"><div className="tutor-card__avatar" aria-hidden="true">{tutor.avatar && !imageFailed ? <img src={tutor.avatar} alt="" width="72" height="72" onError={() => setImageFailed(true)} /> : name[0]}</div>
      <div className="tutor-card__body"><span className="verified-badge">{tutor.verified ? "✓ Đã xác minh" : "Chưa xác minh"}</span><h3>{name}</h3><span className="muted">{formatRating(tutor.ratingAvg, tutor.ratingCount)}</span></div>
    </div>
    <ExpandableText lines={2}>{tutor.headline}</ExpandableText>
    <div className="tutor-card__facts">{tutor.experience && <ExpandableText lines={2}>{tutor.experience}</ExpandableText>}{tutor.institution && <span>{tutor.institution}</span>}</div>
    <div className="tutor-card__facts"><span>{subjects.join(" · ") || "—"}</span><span>{tutor.location || "—"}{formatDistance(tutor.distanceKm) ? " · " + formatDistance(tutor.distanceKm) : ''}</span></div>
    <div className="tutor-card__footer"><strong>{fee}</strong><Link className="button button--primary" to={'/tutors/' + tutor.id}>Xem hồ sơ</Link></div>
  </article>
}
