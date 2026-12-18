import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext.jsx'

export default function RecoveryPage() {
  const { mutate } = useAuth()
  const [token] = useState(() => window.location.hash.slice(1))
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const input = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    try {
      if (token) {
        await mutate('/api/auth/reset', { ...input, token })
        window.location.replace('/login')
      } else {
        await mutate('/api/auth/recovery', input)
        setMessage('Nếu tài khoản phù hợp, hãy kiểm tra email để tiếp tục.')
      }
    } catch (err) { setMessage(err.message) }
    finally { setBusy(false) }
  }
  return <section className="account-page"><div className="container account-page__inner">
    <form onSubmit={submit} className="account-form">
      <h1>Khôi phục mật khẩu</h1>
      {token ? <label className="form-field">Mật khẩu mới<input name="password" type="password" autoComplete="new-password" required minLength="12" maxLength="128" /></label>
        : <label className="form-field">Email tài khoản<input type="email" name="email" required maxLength="254" /></label>}
      <button className="button button--primary" disabled={busy}>{token ? 'Đặt lại mật khẩu' : 'Yêu cầu liên kết'}</button>
      <p role="status">{message}</p><Link to="/login">Quay lại đăng nhập</Link>
    </form>
  </div></section>
}
