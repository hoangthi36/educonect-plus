import ProfileEditor from '../features/ProfileEditor.jsx'
import DiscoverySettings from '../features/DiscoverySettings.jsx'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { dashboardPathForRole, roleLabels, useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import { criteriaLabels } from '../utils/tutorFormat.js'

const TIER_LABELS = Object.freeze({
  A: 'Nổi bật A',
  B: 'Nổi bật B',
  C: 'Đề xuất C',
  D: 'Khám phá D',
  E: 'Hạng E',
})

function formatExpiryDate(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function TutorRankingCard() {
  const ranking = useResource('/api/me/tutor-ranking')
  const stats = ranking.data?.stats

  return (
    <article className="dashboard-card tutor-ranking-card">
      <div className="dashboard-card__heading">
        <h2>Điểm ưu tiên gia sư</h2>
        {stats?.tier ? (
          <span className="neutral-status">{TIER_LABELS[stats.tier] || stats.tier}</span>
        ) : null}
      </div>

      {ranking.error ? (
        <p className="form-message form-message--error" role="alert">
          {ranking.error}{' '}
          <button type="button" className="button button--outline button--small" onClick={ranking.reload}>
            Thử lại
          </button>
        </p>
      ) : !stats ? (
        <p className="muted">{ranking.data ? 'Chưa có kết quả tính điểm.' : 'Đang tải điểm ưu tiên…'}</p>
      ) : (
        <dl className="tutor-ranking-grid">
          <div className="tutor-ranking-metric">
            <dt>Điểm ưu tiên (P)</dt>
            <dd>{Number.isFinite(stats.priorityScore) ? stats.priorityScore.toFixed(2) + '/100' : 'Chưa có dữ liệu'}</dd>
          </div>
          <div className="tutor-ranking-metric">
            <dt>Sao TB (R)</dt>
            <dd>
              {stats.ratingAvg != null
                ? `${Number(stats.ratingAvg).toFixed(1)}/5 (${stats.ratingCount ?? 0})`
                : 'Chưa có'}
            </dd>
          </div>
          <div className="tutor-ranking-metric">
            <dt>Chất lượng (Q)</dt>
            <dd>{Number.isFinite(stats.Q) ? stats.Q.toFixed(2) : 'Chưa có dữ liệu'}</dd>
          </div>
          <div className="tutor-ranking-metric">
            <dt>Thưởng hoạt động (B)</dt>
            <dd>{Number.isFinite(stats.B) ? stats.B.toFixed(2) : 'Chưa có dữ liệu'}</dd>
          </div>
          <div className="tutor-ranking-metric">
            <dt>Điểm phạt (D)</dt>
            <dd>{Number.isFinite(stats.D) ? stats.D : 'Chưa có dữ liệu'}</dd>
          </div>
          {stats.D > 0 && stats.nextRecalcAt ? (
            <div className="tutor-ranking-metric">
              <dt>Hết hạn phạt</dt>
              <dd>{formatExpiryDate(stats.nextRecalcAt)}</dd>
            </div>
          ) : null}
        </dl>
      )}
      <ul className="criteria-list">
        {Object.entries(criteriaLabels).map(([code, label]) => {
          const item = stats?.criteriaSummary?.find(item => item.code === code)
          return <li key={code}><span>{label}</span><strong>{item?.count > 0 && Number.isFinite(item.avg) ? `${item.avg.toFixed(1)}/5 · ${item.count} người chấm` : 'Chưa có dữ liệu'}</strong></li>
        })}
      </ul>
    </article>
  )
}

export default function AccountProfilePage() {
  const { user, changeRole } = useAuth()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const other = user.role === 'parent' ? 'tutor' : 'parent'
  async function switchProfile() {
    if (!user.roles.includes(other)) return setAdding(true)
    try {
      await changeRole(other)
      navigate(dashboardPathForRole(other))
    } catch (err) { setError(err.message) }
  }
  return <section className="account-page onboarding-page"><div className="container account-page__inner">
    <div className="account-page__heading">
      <div><span className="eyebrow">Hồ sơ riêng tư</span><h1>Thông tin tài khoản</h1></div>
      {user.role !== 'admin' && !adding && (!user.tutorLocked || user.roles.includes(other)) && <button className="button button--outline" onClick={switchProfile}>
        {user.roles.includes(other) ? 'Chuyển sang ' : 'Thêm hồ sơ '}{roleLabels[other]}
      </button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {user.tutorLocked ? <p>Vai trò gia sư bị khóa. Mở mục Hỗ trợ để xem kết luận và khiếu nại.</p> : <ProfileEditor key={adding ? other : user.role} user={user} role={adding ? other : user.role} adding={adding} cancel={() => setAdding(false)} />}
    {user.role === 'tutor' && !user.tutorLocked && !adding && <><DiscoverySettings /><TutorRankingCard /></>}
  </div></section>
}
