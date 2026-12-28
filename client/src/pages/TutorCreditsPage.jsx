import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import '../styles/credits.css'

const events = { purchase: 'Mua gói', hold: 'Tạm giữ', release: 'Trả khoản giữ', consume: 'Sử dụng', refund: 'Bồi hoàn' }
const totals = { available: 'Khả dụng', held: 'Đang giữ', used: 'Đã dùng', refunded: 'Bồi hoàn' }

function Balances() {
  const { data, error, reload } = useResource('/api/tokens')
  return <article className="dashboard-card credit-summary" aria-label="Số dư Token">
    {error ? <p role="alert">{error} <button onClick={reload}>Thử lại</button></p> : !data ? <p role="status">Đang tải số dư…</p>
      : <dl className="credit-balances">{Object.entries(totals).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{data.wallet[key]}</dd></div>)}</dl>}
  </article>
}

export function Ledger({ audit = false }) {
  const [code, setCode] = useState('')
  const [filter, setFilter] = useState('')
  const path = audit ? '/api/tokens/audit?code=' : '/api/tokens?reference='
  return <article className="dashboard-card">
    <h2>{audit ? 'Đối soát Token' : 'Lịch sử Token'}</h2>
    <details className="credit-advanced"><summary>Nâng cao · Tra mã tham chiếu</summary><form className="account-form__grid" onSubmit={e => { e.preventDefault(); setFilter(code.trim()) }}>
      <label className="form-field">Mã tham chiếu<input value={code} onChange={e => setCode(e.target.value)} /></label>
      <button className="button button--outline">Tra cứu</button>
    </form></details>
    {(!audit || filter) && <Entries key={filter} path={path + encodeURIComponent(filter)} />}
  </article>
}

function Entries({ path }) {
  const [page,turn]=useState(1)
  const { data, error, reload } = useResource(path+'&page='+page)
  if (error) return <button onClick={reload}>{error} · Thử lại</button>
  if (!data) return <p>Đang tải…</p>
  return <>
    {!data.items.length && <p>Chưa có giao dịch phù hợp.</p>}
    {data.items.length > 0 && <table className="credit-history"><thead><tr><th>Thời gian</th><th>Loại</th><th>Số Token</th><th>Trạng thái</th></tr></thead>
      <tbody>{data.items.map(item => <tr key={item._id}>
        <td><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString('vi-VN')}<br />{new Date(item.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</time></td>
        <td>{events[item.type] || 'Giao dịch'}</td><td>{item.type === 'purchase' ? 2 : 1}</td><td>{item.status === 'posted' ? 'Đã ghi sổ' : 'Chưa có trạng thái'}</td>
      </tr>)}</tbody></table>}
    {page>1 && <button onClick={()=>turn(page-1)}>Trang trước</button>}{data.more && <button onClick={()=>turn(page+1)}>Trang sau</button>}
    <button className="text-link" onClick={reload}>Làm mới</button>
  </>
}

function Package() {
  const { mutate } = useAuth()
  const { data, error, reload } = useResource('/api/tokens/package')
  const [searchParams] = useSearchParams()
  const [code, setCode] = useState(() => searchParams.get('payment') || '')
  const [issue, setIssue] = useState('')
  const [busy, setBusy] = useState(false)
  const requestId = useRef(null)
  const lock = useRef(false)

  async function buy() {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setIssue('')
    requestId.current ??= crypto.randomUUID()
    try {
      const result = await mutate('/api/tokens/orders', { requestId: requestId.current, pricingVersion: data.version })
      setCode(result.code)
      requestId.current = null
      reload()
    } catch (err) { if (err.status === 409) requestId.current = null; setIssue(err.message); reload() }
    finally { lock.current = false; setBusy(false) }
  }

  if (error) return <div className="dashboard-card credit-result">{error}<button className="button button--outline" onClick={reload}>Thử lại</button></div>
  if (!data) return <p>Đang tải gói…</p>
  const selected = code || data.latest
  return <article className="dashboard-card credit-panel">
    <div className="credit-row">
      <div>
        <h2>Gói {data.quantity} Token – {data.amount.toLocaleString('vi-VN')}đ</h2>
        {data.provider === 'free' && <p role="status">Gói miễn phí · Token được cộng ngay khi nhận gói.</p>}
        {data.provider === 'payos' && <p>Chuyển khoản qua PayOS. Token tự động được cộng khi giao dịch được xác nhận.</p>}
        {data.sandbox && <p role="status">Sandbox cũ đang bật. Admin có thể đặt giá Token về 0đ để thử gói miễn phí.</p>}
        {data.missing?.length > 0 && <ul className="credit-requirements">{data.missing.map(item => <li key={item.code}>{item.label} <Link className="text-link" to={item.href}>Xem điều kiện</Link></li>)}</ul>}
        <button className="button button--primary credit-buy" onClick={buy} disabled={busy || !data.enabled || !data.eligible}>
          {busy ? 'Đang tạo đơn…' : data.amount === 0 ? 'Nhận gói miễn phí' : 'Mua gói Token'}
        </button>
      </div>
      <details className="credit-advanced"><summary>Nâng cao · Kiểm tra đơn</summary><form className="account-lookup" onSubmit={e => { e.preventDefault(); setCode(e.currentTarget.elements.code.value.trim()) }}>
        <label className="form-field">Mã giao dịch mua gói<input name="code" placeholder="Nhập mã giao dịch" required pattern=".*\S.*" maxLength="100" /></label>
        <button className="button button--outline">Kiểm tra đơn</button>
      </form></details>
    </div>
    {issue && <p role="alert">{issue}</p>}
    {selected && <Order key={selected} code={selected} />}
    {code && data.latest && code !== data.latest &&
      <button className="text-link" onClick={() => setCode('')}>Xem đơn gần nhất</button>}
  </article>
}

function Order({ code }) {
  const path = '/api/tokens/orders/' + encodeURIComponent(code)
  const { data, error, reload } = useResource(path)
  const notified = useRef(false)
  const status = data?.order?.status
  const labels = { pending: 'Chờ thanh toán', reconciling: 'Chờ đối soát', review: 'Cần kiểm tra', paid: 'Đã ghi có',
    cancelled: 'Đã hủy', expired: 'Đã hết hạn', failed: 'Thanh toán thất bại' }
  useEffect(() => {
    if (!['pending', 'reconciling', 'review'].includes(status) || data?.order?.provider !== 'payos') return
    const timer = setInterval(() => { if (!document.hidden) reload() }, 5000)
    return () => clearInterval(timer)
  }, [status, data?.order?.provider, reload])
  useEffect(() => {
    if (status !== 'paid' || notified.current) return
    notified.current = true
    window.dispatchEvent(new Event('edu:tokens-updated'))
  }, [status])

  if (error) return <div className="credit-result" role="alert">{error}
    <button className="button button--outline button--small" onClick={reload}>Thử lại</button>
  </div>
  if (!data) return <p role="status">Đang tải đơn…</p>
  const { order } = data
  const { receiver } = order
  return <section className="credit-order">
    <div className="dashboard-card__heading">
      <h3>Đơn {code}</h3>
      <span role="status" className="neutral-status">{labels[status] || status}</span>
    </div>
    {order.sandbox && <p role="status">Giao dịch giả lập · Không chuyển tiền vào QR này.</p>}
    {order.qr && <div className="credit-payment">
      <img width="208" height="208" src={order.qr} alt="VietQR chuyển khoản mua Token" />
      <div>
        <dl>
          <dt>Ngân hàng</dt><dd>{receiver.bankName}</dd>
          <dt>Tài khoản</dt><dd>{receiver.bankNumber} · {receiver.accountName}</dd>
          <dt>Số tiền</dt><dd>{order.amount.toLocaleString('vi-VN')} đồng</dd>
          <dt>Nội dung</dt><dd>{order.description || code}</dd>
        </dl>
        <p>{order.provider === 'payos' ? 'Quét QR bằng ứng dụng ngân hàng, giữ nguyên số tiền và nội dung. Hệ thống tự cập nhật sau khi PayOS xác nhận.'
          : order.sandbox ? 'Đơn giả lập cũ. Để thử miễn phí, đặt giá Token về 0đ trong trang quản trị rồi tạo đơn mới.'
            : 'Kiểm tra người nhận và giữ nguyên mã đơn. Admin sẽ đối chiếu sao kê trước khi cộng Token.'}</p>
      </div>
    </div>}
    {status === 'pending' && order.checkoutUrl && <a className="button button--primary" href={order.checkoutUrl}
      target="_blank" rel="noopener noreferrer">Thanh toán qua PayOS</a>}
    {status === 'pending' && !order.qr && !order.checkoutUrl && <p>Đơn chưa có QR khả dụng. Liên hệ hỗ trợ trước khi chuyển tiền.</p>}
    {status === 'reconciling' && <p>Giao dịch đang được đối soát. Vui lòng chờ, không chuyển thêm tiền.</p>}
    {status === 'review' && <p>Giao dịch cần kiểm tra thêm. Vui lòng liên hệ hỗ trợ kèm mã đơn.</p>}
    {status === 'paid' && <p>Đã cộng {order.quantity} Token vào ví.</p>}
    {status === 'paid' && order.provider === 'free' && <p>Gói miễn phí 0đ · Không phát sinh chuyển khoản ngân hàng.</p>}
    {['cancelled', 'expired', 'failed'].includes(status) && <p>Đơn đã đóng, chưa cộng Token. Bạn có thể tạo đơn mới để tiếp tục.</p>}
    {status === 'paid' && <p>Quay lại Tin nhắn và đồng ý trao đổi để giữ 1 Token, mở chat theo điều kiện kết nối.</p>}
    {order.sandbox && !order.canConfirmSandbox && status !== 'paid' && <p>Đây là đơn sandbox cũ. Để tiếp tục kiểm thử, đặt giá Token về 0đ trong trang quản trị rồi tạo đơn mới.</p>}
  </section>
}

export default function TutorCreditsPage() {
  const { user } = useAuth()
  return <section className="account-page onboarding-page"><div className="container account-page__inner">
    <div className="account-page__heading"><h1>Token của tôi</h1></div>
    <Balances />
    {user.tutorLocked ? <p>Vai trò gia sư bị khóa. Bạn vẫn có thể tra cứu sổ giao dịch.</p> : <Package />}
    <Ledger />
  </div></section>
}
