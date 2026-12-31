import { useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext.jsx'

function safeNextPath(value, fallback) {
  if (!value?.startsWith('/') || value.startsWith('//') || /[\\\s]/.test(value)) return fallback
  const next = new URL(value, window.location.origin)
  if (next.origin !== window.location.origin || /^\/(?:admin\/)?login\/?$/i.test(next.pathname)) return fallback
  return value
}

function landing(role) {
  return role==='admin'?'/admin':role==='parent'?'/tutors':'/posts'
}

function LoginPage({admin=false}) {
  const auth = useAuth()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [registrationIncomplete, setRegistrationIncomplete] = useState(false)

  if (auth.status === 'authenticated') {
    const next = safeNextPath(searchParams.get('next'), landing(auth.user.role))
    return <Navigate to={next} replace />
  }

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }))

  const submit = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setRegistrationIncomplete(false)
    try {
      await auth.login(form)
    } catch (requestError) {
      setError(requestError.message)
      setRegistrationIncomplete(requestError.code === 'REGISTRATION_INCOMPLETE')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="auth-page">
      <div className="container auth-page__grid">
        <div className="auth-page__intro">
          <span className="eyebrow">Tài khoản thật</span>
          <h1>Đăng nhập {admin?"quản trị":"Educonnect+"}</h1>
          <p>Đăng nhập bằng email đã đăng ký để tiếp tục.</p>
        </div>
        <form className="auth-card" onSubmit={submit}>
          <h2>Chào mừng bạn trở lại</h2>
          {location.state?.registered && <div className="form-message form-message--success">Đăng ký thành công. Hãy đăng nhập.</div>}
          {error && <div className="form-message form-message--error" role="alert">{error}</div>}
          {registrationIncomplete && <Link to="/register" className="text-link">Hoàn tất đăng ký</Link>}
          <label className="form-field">
            <span>Email</span>
            <input name="email" type="email" autoComplete="email" required maxLength="254" value={form.email} onChange={update} />
          </label>
          <label className="form-field">
            <span>Mật khẩu</span>
            <input name="password" type="password" autoComplete="current-password" required maxLength="128" value={form.password} onChange={update} />
          </label>
          <button className="button button--primary" type="submit" disabled={submitting || auth.status === 'loading'}>
            {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
          {!admin && <><Link to="/recovery" className="text-link">Quên mật khẩu?</Link>
          <p className="auth-card__footnote">Chưa có tài khoản? <Link to="/register">Đăng ký phụ huynh hoặc gia sư</Link>.</p></>}
        </form>
      </div>
    </section>
  )
}

export default LoginPage
