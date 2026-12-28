import { useEffect, useState } from 'react'
import { useAuth } from './AuthContext.jsx'

export default function EmailVerification({ challenge, onChallenge, onVerified, onBack }) {
  const auth = useAuth()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const wait = Math.max(0, Math.ceil((new Date(challenge.resendAt).getTime() - now) / 1000))
  const expired = new Date(challenge.expiresAt).getTime() <= now

  async function verify(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await auth.mutate('/api/auth/verify-email', { challengeId: challenge.challengeId, code })
      await onVerified()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function resend() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const next = await auth.mutate('/api/auth/resend-verification', { challengeId: challenge.challengeId })
      onChallenge(next)
      setCode('')
      setNow(Date.now())
      setMessage('Đã gửi mã mới. Vui lòng kiểm tra hộp thư và mục Thư rác.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  return <form className="auth-card" onSubmit={verify}>
    <h2>Xác thực email</h2>
    <p>Nhập mã OTP 6 số được gửi đến <strong className="email-verification__address">{challenge.email}</strong>. Mã có hiệu lực trong 10 phút.</p>
    <p>Kiểm tra cả mục Thư rác. Nếu tải lại trang, hãy đăng ký lại bằng email và mật khẩu ban đầu để tiếp tục.</p>
    {error && <div className="form-message form-message--error" role="alert">{error}</div>}
    {message && <div className="form-message form-message--success" role="status">{message}</div>}
    {expired && <p role="status">Mã đã hết hạn. Hãy gửi lại mã OTP.</p>}
    <label className="form-field">
      <span>Mã OTP</span>
      <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
        required minLength="6" maxLength="6" value={code}
        onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
      <small>Tối đa 5 lần nhập sai cho mỗi mã.</small>
    </label>
    <button className="button button--primary" type="submit" disabled={busy || expired}>
      {busy ? 'Đang xử lý…' : 'Xác thực email'}
    </button>
    <button className="button button--secondary" type="button" disabled={busy || wait > 0} onClick={resend}>
      {wait > 0 ? `Gửi lại mã sau ${wait}s` : 'Gửi lại mã OTP'}
    </button>
    <button className="button button--ghost" type="button" disabled={busy} onClick={onBack}>Quay lại</button>
  </form>
}
