import { useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import ForbiddenPage from '../ForbiddenPage.jsx'

function safeAdminNext(value) {
  if (
    typeof value === 'string'
    && value.startsWith('/admin')
    && !value.startsWith('//')
    && !value.startsWith('/admin/login')
  ) {
    return value
  }
  return '/admin'
}

function AdminLoginPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (auth.status === 'authenticated') {
    if (auth.user.role === 'admin') {
      return <Navigate to={safeAdminNext(searchParams.get('next'))} replace />
    }
    return <ForbiddenPage />
  }

  const update = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const submit = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const user = await auth.login(form)
      if (user.role !== 'admin') {
        try {
          await auth.logout()
        } catch {
          // Bỏ qua lỗi logout phụ; thông báo từ chối quyền quản trị.
        }
        setError('Tài khoản này không có quyền quản trị.')
        return
      }
      navigate(safeAdminNext(searchParams.get('next')), { replace: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="admin-login-page">
      <form className="auth-card admin-login-card" onSubmit={submit}>
        <div className="admin-login-card__brand">
          <img src="/brand/educonect-logo.png" alt="" width="40" height="40" />
          <div>
            <span className="eyebrow">Educonect+ · Nội bộ</span>
            <h1>Đăng nhập quản trị</h1>
          </div>
        </div>
        <p className="admin-login-card__note">
          Chỉ dành cho tài khoản quản trị được cấp nội bộ. Mọi thao tác được kiểm tra quyền ở máy chủ.
        </p>
        {error && <div className="form-message form-message--error" role="alert">{error}</div>}
        <label className="form-field">
          <span>Email quản trị</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={form.email}
            onChange={update}
          />
        </label>
        <label className="form-field">
          <span>Mật khẩu</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
            value={form.password}
            onChange={update}
          />
        </label>
        <button
          className="button button--primary"
          type="submit"
          disabled={submitting || auth.status === 'loading'}
        >
          {submitting ? 'Đang đăng nhập…' : 'Đăng nhập quản trị'}
        </button>
      </form>
    </main>
  )
}

export default AdminLoginPage
