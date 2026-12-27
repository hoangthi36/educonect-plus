import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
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
  const [code, setCode] = useState('')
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
      const result = await mutate('/api/tokens/orders', { requestId: requestId.current })
      setCode(result.code)
      requestId.current = null
      reload()
    } catch (err) { setIssue(err.message); reload() }
    finally { lock.current = false; setBusy(false) }
  }

  if (error) return <div className="dashboard-card credit-result">{error}<button className="button button--outline" onClick={reload}>Thử lại</button></div>
  if (!data) return <p>Đang tải gói…</p>
  const selected = code || data.latest
  return <article className="dashboard-card credit-panel">
    <div className="credit-row">
      <div>
        <h2>Gói {data.quantity} Token – {data.amount.toLocaleString('vi-VN')}đ</h2>
        {data.sandbox && <p role="status">Sandbox thanh toán · Dùng QR mẫu để kiểm thử, không chuyển tiền thật.</p>}
        {data.missing?.length > 0 && <ul className="credit-requirements">{data.missing.map(item => <li key={item.code}>{item.label} <Link className="text-link" to={item.href}>Xem điều kiện</Link></li>)}</ul>}
        <button className="button button--primary credit-buy" onClick={buy} disabled={busy || !data.enabled || !data.eligible}>
          {busy ? 'Đang tạo đơn…' : 'Mua gói Token'}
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
  const { mutate } = useAuth()
  const path = '/api/tokens/orders/' + encodeURIComponent(code)
  const { data, error, reload } = useResource(path)
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState('')
  const [reported, setReported] = useState(false)
  const lock = useRef(false)
  const labels = { pending: 'Chờ thanh toán', reconciling: 'Chờ đối soát', review: 'Cần kiểm tra', paid: 'Đã ghi có' }

  async function report() {
    if (lock.current || reported) return
    lock.current = true
    setBusy(true)
    setIssue('')
    try {
      await mutate(path + (data.order.canConfirmSandbox ? '/sandbox-confirm' : '/report'), {})
      setReported(true)
      reload()
      window.dispatchEvent(new Event('edu:tokens-updated'))
    } catch (err) { setIssue(err.message) }
    finally { lock.current = false; setBusy(false) }
  }

  if (error) return <div className="credit-result" role="alert">{error}
    <button className="button button--outline button--small" onClick={reload}>Thử lại</button>
  </div>
  if (!data) return <p role="status">Đang tải đơn…</p>
  const { order } = data
  const { receiver, status } = order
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
          <dt>Nội dung</dt><dd>{code}</dd>
        </dl>
        <p>{order.sandbox ? 'Bấm Đã thanh toán để xác nhận giao dịch thử, cộng Token và thông báo cho Admin.'
          : 'Kiểm tra người nhận và giữ nguyên mã đơn. Admin sẽ đối chiếu sao kê trước khi cộng Token.'}</p>
        {(!order.sandbox || order.canConfirmSandbox) && <button className="button button--outline" disabled={busy || reported} onClick={report}>
          {busy ? 'Đang xử lý…' : reported ? 'Đã gửi xác nhận' : 'Đã thanh toán'}
        </button>}
      </div>
    </div>}
    {status === 'pending' && !order.qr && <p>Đơn chưa có QR khả dụng. Liên hệ hỗ trợ trước khi chuyển tiền.</p>}
    {status === 'reconciling' && <p>Đã nhận thông báo của bạn. Vui lòng chờ Admin kiểm tra, không chuyển thêm tiền.</p>}
    {status === 'review' && <p>Giao dịch cần kiểm tra thêm. Vui lòng liên hệ hỗ trợ kèm mã đơn.</p>}
    {status === 'paid' && <p>Đã cộng {order.quantity} Token vào ví.</p>}
    {status === 'paid' && <p>Quay lại Tin nhắn và đồng ý trao đổi để giữ 1 Token, mở chat theo điều kiện kết nối.</p>}
    {order.sandbox && !order.canConfirmSandbox && status !== 'paid' && <p>Sandbox đang tắt. Bật lại ở môi trường phát triển để tiếp tục đơn thử.</p>}
    {issue && <p role="alert">{issue}</p>}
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
