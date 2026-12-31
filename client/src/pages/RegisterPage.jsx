import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { dashboardPathForRole, useAuth } from '../features/auth/AuthContext.jsx'
import EmailVerification from '../features/auth/EmailVerification.jsx'

function RegisterPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', role: new URLSearchParams(window.location.search).get('role') === 'tutor' ? 'tutor' : 'parent' })
  const [error, setError] = useState('')
  const [fields, setFields] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [challenge, setChallenge] = useState(null)

  if (auth.status === 'authenticated') {
    return <Navigate to={dashboardPathForRole(auth.user.role)} replace />
  }

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }))

  const submit = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setFields({})
    try {
      const result = await auth.register(form)
      // OTP tạm tắt ở server: dùng lại luồng đăng ký → đăng nhập cũ.
      // Giữ màn OTP để có thể bật lại Gmail SMTP sau này.
      if (result.verificationRequired) setChallenge(result)
      else navigate(form.role==='tutor'?'/login?next=/tutor/dashboard':'/login', { replace: true, state: { registered: true } })
    } catch (requestError) {
      setError(requestError.message)
      setFields(requestError.fields || {})
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="auth-page">
      <div className="container auth-page__grid">
        <div className="auth-page__intro">
          <span className="eyebrow">Đăng ký thật</span>
          <h1>Tạo tài khoản Educonnect+</h1>
          <p>Đăng ký công khai chỉ dành cho phụ huynh và gia sư. Tài khoản quản trị không thể tạo từ biểu mẫu này.</p>
        </div>
        {challenge ? <EmailVerification challenge={challenge} onChallenge={setChallenge}
          onBack={() => { setChallenge(null); setError('') }}
          onVerified={() => navigate(form.role==='tutor'?'/login?next=/tutor/dashboard':'/login', { replace: true, state: { registered: true } })} />
          : <form className="auth-card" onSubmit={submit}>
          <h2>Thông tin cơ bản</h2>
          {error && <div className="form-message form-message--error" role="alert">{error}</div>}
          <label className="form-field">
            <span>Họ và tên</span>
            <input name="name" autoComplete="name" required minLength="2" maxLength="80" value={form.name} onChange={update} />
            {fields.name && <small className="field-error">{fields.name}</small>}
          </label>
          <label className="form-field">
            <span>Email</span>
            <input name="email" type="email" autoComplete="email" required maxLength="254" value={form.email} onChange={update} />
            {fields.email && <small className="field-error">{fields.email}</small>}
          </label>
          <label className="form-field">
            <span>Mật khẩu</span>
            <input name="password" type="password" autoComplete="new-password" required minLength="12" maxLength="128" value={form.password} onChange={update} />
            <small>Từ 12 đến 128 ký tự.</small>
            {fields.password && <small className="field-error">{fields.password}</small>}
          </label>
          <label className="form-field">
            <span>Vai trò</span>
            <select name="role" value={form.role} onChange={update}>
              <option value="parent">Phụ huynh</option>
              <option value="tutor">Gia sư</option>
            </select>
            {fields.role && <small className="field-error">{fields.role}</small>}
          </label>
          {form.role==='tutor' && <p>Bước 1 · Tạo tài khoản. Bước 2 · Đăng nhập để lưu ảnh chân dung, hai mặt CCCD và CV rồi gửi Admin xét duyệt.</p>}
          <button className="button button--primary" type="submit" disabled={submitting || auth.status === 'loading'}>
            {submitting ? 'Đang tạo tài khoản…' : 'Đăng ký'}
          </button>
          <p className="auth-card__footnote">Đã có tài khoản? <Link to="/login">Đăng nhập</Link>.</p>
        </form>}
      </div>
    </section>
  )
}

export default RegisterPage
