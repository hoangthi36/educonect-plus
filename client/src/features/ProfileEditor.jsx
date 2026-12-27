import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { dashboardPathForRole, roleLabels, useAuth } from './auth/AuthContext.jsx'

const basic = { displayName: 'Tên hiển thị', phone: 'Điện thoại riêng tư', location: 'Tỉnh / thành', ward: 'Phường / xã', headline: 'Giới thiệu ngắn' }
const tutor = { birthYear: 'Năm sinh', address: 'Địa chỉ riêng tư', occupation: 'Nghề nghiệp', institution: 'Trường / cơ quan', degree: 'Trình độ', major: 'Chuyên ngành', experience: 'Kinh nghiệm', method: 'Phương pháp dạy', achievements: 'Thành tích' }
const columns = { subject: 'Môn', level: 'Trình độ', fee: 'Phí/buổi', minutes: 'Thời lượng (phút)' }
const newOffer = () => ({ subject: '', level: '', fee: '', minutes: '', availability: '' })

export default function ProfileEditor({ user, role, adding, cancel }) {
  const { changeRole, updateProfile } = useAuth()
  const navigate = useNavigate()
  const fields = role === 'tutor' ? { ...basic, ...tutor } : basic
  const original = adding ? {} : user.profile
  const [form, setForm] = useState(() => Object.fromEntries(Object.keys(fields).map(key => [key, original[key] ?? ''])))
  const [offers, setOffers] = useState(original.offers ?? (adding ? [newOffer()] : []))
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  async function submit(event) {
    event.preventDefault()
    if (lock.current) return
    const input = { ...form }
    if (!adding) input.name = event.currentTarget.elements.namedItem('name').value
    if (role === 'tutor') {
      input.birthYear = form.birthYear ? Number(form.birthYear) : null
      input.offers = offers.map(row => ({ ...row, fee: Number(row.fee), minutes: Number(row.minutes) }))
    }
    lock.current = true; setError(null); setSaved(false); setBusy(true)
    try {
      if (adding) { await changeRole(role, input); navigate(dashboardPathForRole(role)) }
      else { await updateProfile(input); setSaved(true) }
    } catch (err) { setError(err) }
    finally { lock.current = false; setBusy(false) }
  }
  function field(key) {
    const multiline = ['experience', 'method', 'achievements'].includes(key)
    const props = { value: form[key], disabled: busy, required: adding && key === 'location',
      onChange: event => setForm(values => ({ ...values, [key]: event.target.value })), 'aria-label': fields[key],
      'aria-invalid': Boolean(error?.fields?.[key]), 'aria-describedby': error?.fields?.[key] ? 'profile-error-' + key : undefined }
    return <label className="form-field" key={key}>{fields[key]}
      {multiline ? <textarea rows={4} maxLength={1000} {...props} /> : <input type={key === 'birthYear' ? 'number' : 'text'} {...props} />}
      {error?.fields?.[key] && <small id={'profile-error-' + key} className="field-error" role="alert">{error.fields[key]}</small>}
    </label>
  }
  const sections = role === 'tutor'
    ? [['Cá nhân', ['displayName', 'birthYear', 'phone', 'location', 'ward', 'address', 'occupation']],
      ['Học vấn', ['institution', 'degree', 'major']], ['Giảng dạy', ['headline', 'experience', 'method', 'achievements']]]
    : [['Cá nhân', Object.keys(basic)]]
  return <form className="profile-editor" onSubmit={submit} onChange={() => setSaved(false)}>
    <h2>{adding ? 'Thêm hồ sơ ' : 'Hồ sơ '}{roleLabels[role]}</h2>
    <div className="profile-editor-grid">
      {sections.map(([title, keys], index) => <section className="dashboard-card profile-editor-card" key={title}>
        <h3>{title}</h3>
        {index === 0 && <>
          {!adding && <label className="form-field">Họ và tên tài khoản<input name="name" required minLength={2} maxLength={80} defaultValue={user.name} disabled={busy} />
            {error?.fields?.name && <small className="field-error" role="alert">{error.fields.name}</small>}</label>}
          <label className="form-field">Email<input value={user.email} disabled /></label>
        </>}
        {keys.map(field)}
      </section>)}
      {role === 'tutor' && <section className="dashboard-card profile-editor-card">
        <h3>Bảng giá</h3>
        {!offers.length && <p>Chưa có dòng bảng giá. Thêm môn để cập nhật mức phí.</p>}
        {offers.map((row, index) => <div className="profile-offer" key={index}>
          <div className="profile-offer-row">
            {Object.entries(columns).map(([key, label]) => <label className="form-field" key={key}>{label}
              <input aria-label={label + ' dòng ' + (index + 1)} type={['fee', 'minutes'].includes(key) ? 'number' : 'text'} min="1" step="1" required disabled={busy}
                value={row[key] ?? ''} onChange={event => setOffers(values => values.map((value, i) => i === index ? { ...value, [key]: event.target.value } : value))} />
            </label>)}
            <button type="button" className="text-link profile-offer-remove" aria-label={'Xóa dòng ' + (index + 1)} disabled={busy} onClick={() => setOffers(values => values.filter((_, i) => i !== index))}>Xóa</button>
          </div>
          <label className="form-field">Khung giờ rảnh (tùy chọn)<input value={row.availability ?? ''} disabled={busy}
            onChange={event => setOffers(values => values.map((value, i) => i === index ? { ...value, availability: event.target.value } : value))} /></label>
        </div>)}
        {error?.fields?.offers && <small className="field-error" role="alert">{error.fields.offers}</small>}
        <button type="button" className="button button--outline" disabled={busy} onClick={() => setOffers(values => [...values, newOffer()])}>Thêm môn</button>
      </section>}
    </div>
    <div className="profile-save-bar">
      <div>{error && <p role="alert" className="field-error">{error.fields ? 'Kiểm tra các ô có lỗi ở trên.' : error.message}</p>}
        {error?.fields?.form && <p className="field-error">{error.fields.form}</p>}
        {saved && <p role="status">Đã lưu hồ sơ.</p>}
        {!saved && !error && <span>Kiểm tra thông tin trước khi lưu.</span>}
      </div>
      {adding && <button className="button button--outline" type="button" onClick={cancel} disabled={busy}>Hủy</button>}
      <button className="button button--primary" disabled={busy}>{busy ? 'Đang lưu…' : adding ? 'Thêm và chuyển vai trò' : 'Lưu hồ sơ'}</button>
    </div>
  </form>
}
