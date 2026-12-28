import { useRef, useState } from 'react'
import { useAuth } from '../../features/auth/AuthContext.jsx'
import { useResource } from '../../features/auth/useResource.js'
import { formatVnd } from '../../utils/tutorFormat.js'

export default function TokenPricingPanel() {
  const { mutate } = useAuth()
  const { data, error, reload } = useResource('/api/admin/tokens/pricing')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [issue, setIssue] = useState('')
  const lock = useRef(false)

  async function save(event) {
    event.preventDefault()
    if (lock.current) return
    const input = new FormData(event.currentTarget).get('unitPrice')
    lock.current = true
    setBusy(true)
    setNotice('')
    setIssue('')
    try {
      const result = await mutate('/api/admin/tokens/pricing', {
        unitPrice: Number(input), version: data.package.version,
      }, 'PATCH')
      setNotice(`Đã lưu ${formatVnd(result.package.unitPrice)}/Token. Gói ${result.package.quantity} Token: ${formatVnd(result.package.amount)}.`)
      reload()
    } catch (err) {
      setIssue(err.message)
      if (err.status === 409) reload()
    } finally { lock.current = false; setBusy(false) }
  }

  return <article className="dashboard-card admin-stack" aria-labelledby="token-pricing-heading">
    <h2 id="token-pricing-heading">Cấu hình giá Token</h2>
    {error ? <p role="alert">{error} <button className="button button--outline" onClick={reload}>Thử lại</button></p>
      : !data ? <p role="status">Đang tải giá Token…</p> : <>
        <p>Hiện tại: <strong>{formatVnd(data.package.unitPrice)}/Token</strong> · Gói {data.package.quantity} Token: <strong>{formatVnd(data.package.amount)}</strong>.</p>
        <form key={data.package.version} className="admin-stack" onSubmit={save}>
          <label className="form-field">Giá mỗi Token (VND)
            <input name="unitPrice" type="number" inputMode="numeric" min="0" max="1000000000" step="1"
              required defaultValue={data.package.unitPrice} disabled={busy} aria-describedby="token-pricing-help" />
          </label>
          <p id="token-pricing-help">Nhập 0 để tặng gói miễn phí và test cộng Token. Giá mới áp dụng cho đơn tạo sau khi lưu; đơn cũ giữ nguyên giá.</p>
          <div className="admin-actions-row"><button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu giá Token'}
          </button></div>
        </form>
        <p role="status">{data.payosConfigured ? 'PayOS đã cấu hình · Tự động đối soát chuyển khoản.'
          : 'PayOS chưa được cấu hình trên máy chủ. Bạn vẫn có thể đặt giá 0đ để test gói miễn phí.'}</p>
      </>}
    {notice && <p role="status">{notice}</p>}
    {issue && <p role="alert">{issue}</p>}
  </article>
}
