import DiscoverySettings from '../features/DiscoverySettings.jsx'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { dashboardPathForRole, roleLabels, useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'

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
        <p className="muted">Đang tải điểm ưu tiên...</p>
      ) : (
        <dl className="tutor-ranking-grid">
          <div className="tutor-ranking-metric">
            <dt>Điểm ưu tiên (P)</dt>
            <dd>{Number(stats.priorityScore ?? 0).toFixed(2)}/100</dd>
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
            <dd>{Number(stats.Q ?? 0).toFixed(2)}</dd>
          </div>
          <div className="tutor-ranking-metric">
            <dt>Thưởng hoạt động (B)</dt>
            <dd>{Number(stats.B ?? 0).toFixed(2)}</dd>
          </div>
          <div className="tutor-ranking-metric">
            <dt>Điểm phạt (D)</dt>
            <dd>{Number(stats.D ?? 0)}</dd>
          </div>
          {stats.D > 0 && stats.nextRecalcAt ? (
            <div className="tutor-ranking-metric">
              <dt>Hết hạn phạt</dt>
              <dd>{formatExpiryDate(stats.nextRecalcAt)}</dd>
            </div>
          ) : null}
        </dl>
      )}
    </article>
  )
}

const basic = { displayName: 'Tên hiển thị', phone: 'Điện thoại riêng tư', location: 'Tỉnh / thành', ward: 'Phường / xã', headline: 'Giới thiệu ngắn' }
const tutor = { birthYear: 'Năm sinh', address: 'Địa chỉ riêng tư', occupation: 'Nghề nghiệp', institution: 'Trường / cơ quan', degree: 'Trình độ', major: 'Chuyên ngành', experience: 'Kinh nghiệm', method: 'Phương pháp dạy', achievements: 'Thành tích' }
const columns = { subject: 'Môn', level: 'Lớp / chương trình', fee: 'Học phí (VNĐ/buổi)', minutes: 'Thời lượng (phút)', availability: 'Khung giờ rảnh' }
const newOffer = () => ({ subject: '', level: '', fee: '', minutes: '', availability: '' })

function ProfileForm({ user, role, adding, cancel }) {
  const { changeRole, updateProfile } = useAuth()
  const navigate = useNavigate()
  const fields = role === 'tutor' ? { ...basic, ...tutor } : basic
  const original = adding ? {} : user.profile
  const [form, setForm] = useState(() => Object.fromEntries(Object.keys(fields).map(k => [k, original[k] ?? ''])))
  const [offers, setOffers] = useState(original.offers ?? (adding ? [newOffer()] : []))
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const input = { ...form }
    if (!adding) input.name = event.currentTarget.elements.namedItem('name').value
    if (role === 'tutor') {
      input.birthYear = form.birthYear ? Number(form.birthYear) : null
      input.offers = offers.map(row => ({ ...row, fee: Number(row.fee), minutes: Number(row.minutes) }))
    }
    setError(null)
    setSaved(false)
    setBusy(true)
    try {
      if (adding) {
        await changeRole(role, input)
        navigate(dashboardPathForRole(role))
      } else {
        await updateProfile(input)
        setSaved(true)
      }
    } catch (err) { setError(err) } finally { setBusy(false) }
  }

  return <form className="account-form" onSubmit={submit} onChange={() => setSaved(false)}>
    <h2>{adding ? 'Thêm hồ sơ ' : 'Hồ sơ '}{roleLabels[role]}</h2>
    <div className="account-form__grid">
      {!adding && <label className="form-field">Họ và tên tài khoản<input name="name" required minLength="2" maxLength="80" defaultValue={user.name} /></label>}
      <label className="form-field">Email<input value={user.email} disabled /></label>
      {Object.entries(fields).map(([k, label]) => <label className="form-field" key={k}>{label}
        <input type={k === 'birthYear' ? 'number' : 'text'} required={adding && k === 'location'} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} />
        {error?.fields?.[k] && <small className="field-error">{error.fields[k]}</small>}
      </label>)}
    </div>
    {role === 'tutor' && <>
      <h3>Bảng giá theo môn</h3>
      {original.sessionFee && <p>Giá chung trước đây: {original.sessionFee.toLocaleString('vi-VN')} VNĐ/buổi · {original.sessionDurationMinutes} phút. Hãy nhập từng dòng giá theo lớp.</p>}
      {original.subjects?.length > 0 && <p>Môn đã lưu: {original.subjects.join(', ')}</p>}
      {offers.map((row, i) => <div key={i} className="account-form__grid">
        {Object.entries(columns).map(([k, label]) => <label key={k} className="form-field">{label}
          <input type={['fee','minutes'].includes(k) ? 'number' : 'text'} min="1" required={k !== 'availability'} value={row[k] ?? ''}
            onChange={e => setOffers(offers.map((r, j) => j === i ? { ...r, [k]: e.target.value } : r))} />
        </label>)}
        <button type="button" className="button button--outline" onClick={() => setOffers(offers.filter((_, j) => j !== i))}>Bỏ dòng {i + 1}</button>
      </div>)}
      <button type="button" className="button button--outline" onClick={() => setOffers([...offers, newOffer()])}>Thêm môn và mức phí</button>
      <div className="profile-fee-preview">
        <strong>Xem trước · {form.displayName || user.name} · {form.location}</strong>
        {offers.map((o, i) => <p key={i}>{o.subject} · {o.level} · {Number(o.fee).toLocaleString('vi-VN')} VNĐ/buổi · {o.minutes} phút · {o.availability}</p>)}
      </div>
    </>}
    {error && <p role="alert" className="form-message form-message--error">{Object.values(error.fields ?? {}).join(' ') || error.message}</p>}
    {saved && <p role="status">Đã lưu hồ sơ.</p>}
    <div className="account-form__actions">
      {adding && <button className="button button--outline" type="button" onClick={cancel} disabled={busy}>Hủy</button>}
      <button className="button button--primary" disabled={busy}>{busy ? 'Đang lưu…' : adding ? 'Thêm và chuyển vai trò' : 'Lưu hồ sơ'}</button>
    </div>
  </form>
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
  return <section className="account-page"><div className="container account-page__inner">
    <div className="account-page__heading">
      <div><span className="eyebrow">Hồ sơ riêng tư</span><h1>Thông tin tài khoản</h1></div>
      {user.role !== 'admin' && !adding && <button className="button button--outline" onClick={switchProfile}>
        {user.roles.includes(other) ? 'Chuyển sang ' : 'Thêm hồ sơ '}{roleLabels[other]}
      </button>}
    </div>
    {error && <p role="alert">{error}</p>}
    <ProfileForm key={adding ? other : user.role} user={user} role={adding ? other : user.role} adding={adding} cancel={() => setAdding(false)} />
    {user.role === 'tutor' && !adding ? <><DiscoverySettings /><TutorRankingCard /></> : null}
  </div></section>
}
