import { useRef, useState } from 'react'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import '../styles/credits.css'

const events = { purchase: 'Mua gói', hold: 'Tạm giữ', release: 'Trả khoản giữ', consume: 'Sử dụng', refund: 'Bồi hoàn' }
const totals = { available: 'Khả dụng', held: 'Đang giữ', used: 'Đã sử dụng', refunded: 'Đã bồi hoàn' }

export function Ledger({ audit = false }) {
  const [code, setCode] = useState('')
  const [filter, setFilter] = useState('')
  const path = audit ? '/api/tokens/audit?code=' : '/api/tokens?reference='
  const { data, error, reload } = useResource(audit && !filter ? null : path + encodeURIComponent(filter))
  function search(event) {
    event.preventDefault()
    if (filter === code.trim()) reload()
    else setFilter(code.trim())
  }
  return <article className="dashboard-card credit-panel">
    <div className="dashboard-card__heading">
      <h2>{audit ? 'Đối soát Token' : 'Số dư Token'}</h2>
      {error && <button className="button button--outline button--small" onClick={reload}>Thử lại</button>}
    </div>
    {data?.wallet && <dl className="credit-balances">{Object.entries(totals).map(([k, label]) =>
      <div key={k}><dt>{label}</dt><dd>{data.wallet[k]}</dd></div>)}</dl>}
    <div className="credit-row">
      <h3>Lịch sử giao dịch</h3>
      <form className="account-lookup" onSubmit={search}>
        <label className="form-field">Mã tham chiếu
          <input type="search" maxLength={128} placeholder="Nhập mã tham chiếu" value={code} onChange={e => setCode(e.target.value)} />
        </label>
        <button className="button button--outline">Tra cứu</button>
      </form>
    </div>
    {filter && <div className="credit-result">Đang lọc theo mã {filter}
      <button className="button button--ghost button--small" onClick={() => { setCode(''); setFilter('') }}>Xóa bộ lọc</button>
    </div>}
    {error ? <p role="alert">{error}</p> : !data && (!audit || filter) ? <p role="status">Đang tải…</p> : null}
    {data?.items.length === 0 && <p className="credit-empty" role="status">{filter ? 'Không tìm thấy giao dịch theo mã này.' : 'Chưa có giao dịch nào.'}</p>}
    {data?.items.map(item => <details key={item._id}>
      <summary>{new Date(item.createdAt).toLocaleString('vi-VN')} · {events[item.type]} · {item.type === 'purchase' ? 2 : 1} Token · Đã ghi sổ</summary>
      <p>Mã {item.reference} {item.caseId && '· Vụ ' + item.caseId}</p>
      {item.parentId && <p>Phụ huynh {item.parentId} · Gia sư {item.tutorId}</p>}
    </details>)}
  </article>
}

function Package() {
  const { mutate } = useAuth()
  const { data, error, reload } = useResource('/api/tokens/package')
  const [code, setCode] = useState('')
  const [issue, setIssue] = useState('')
  const [busy, setBusy] = useState(false)
  const requestId = useRef(null)

  async function buy() {
    if (busy) return
    setBusy(true)
    setIssue('')
    requestId.current ??= crypto.randomUUID()
    try {
      const result = await mutate('/api/tokens/orders', { requestId: requestId.current })
      setCode(result.code)
      requestId.current = null
      reload()
    } catch (err) { setIssue(err.message) }
    finally { setBusy(false) }
  }

  if (error) return <div className="dashboard-card credit-result">{error}<button className="button button--outline" onClick={reload}>Thử lại</button></div>
  if (!data) return <p>Đang tải gói…</p>
  const selected = code || data.latest
  return <article className="dashboard-card credit-panel">
    <div className="credit-row">
      <div>
        <h2>{data.quantity} Token · {data.amount.toLocaleString('vi-VN')} đồng</h2>
        {!data.enabled ? <p>Chưa mở thanh toán VietQR. Bạn vẫn có thể tra cứu đơn cũ.</p>
          : !data.eligible ? <p>Hoàn tất xác minh gia sư để mua Token.</p>
          : <button className="button button--primary credit-buy" onClick={buy} disabled={busy}>
            {busy ? 'Đang tạo đơn…' : 'Tạo đơn mua Token'}
          </button>}
      </div>
      <form className="account-lookup" onSubmit={e => { e.preventDefault(); setCode(e.currentTarget.elements.code.value.trim()) }}>
        <label className="form-field">Mã giao dịch mua gói<input name="code" placeholder="Nhập mã giao dịch" required pattern=".*\S.*" maxLength="100" /></label>
        <button className="button button--outline">Kiểm tra đơn</button>
      </form>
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
  const labels = { pending: 'Chờ thanh toán', reconciling: 'Chờ đối soát', review: 'Cần kiểm tra', paid: 'Đã ghi có' }

  async function report() {
    setBusy(true)
    setIssue('')
    try {
      await mutate(path + '/report', {})
      reload()
    } catch (err) { setIssue(err.message) }
    finally { setBusy(false) }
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
    {order.qr && <div className="credit-payment">
      <img width="208" height="208" src={order.qr} alt="VietQR chuyển khoản mua Token" />
      <div>
        <dl>
          <dt>Ngân hàng</dt><dd>{receiver.bankName}</dd>
          <dt>Tài khoản</dt><dd>{receiver.bankNumber} · {receiver.accountName}</dd>
          <dt>Số tiền</dt><dd>{order.amount.toLocaleString('vi-VN')} đồng</dd>
          <dt>Nội dung</dt><dd>{code}</dd>
        </dl>
        <p>Kiểm tra người nhận và giữ nguyên mã đơn. Admin sẽ đối chiếu sao kê trước khi cộng Token.</p>
        <button className="button button--outline" disabled={busy} onClick={report}>Tôi đã chuyển khoản</button>
      </div>
    </div>}
    {status === 'pending' && !order.qr && <p>Đơn chưa có QR khả dụng. Liên hệ hỗ trợ trước khi chuyển tiền.</p>}
    {status === 'reconciling' && <p>Đã nhận thông báo của bạn. Vui lòng chờ Admin kiểm tra, không chuyển thêm tiền.</p>}
    {status === 'review' && <p>Giao dịch cần kiểm tra thêm. Vui lòng liên hệ hỗ trợ kèm mã đơn.</p>}
    {status === 'paid' && <p>Đã cộng {order.quantity} Token vào ví.</p>}
    {issue && <p role="alert">{issue}</p>}
  </section>
}

export default function TutorCreditsPage() {
  return <section className="account-page"><div className="container account-page__inner">
    <div className="account-page__heading"><h1>Token của tôi</h1></div>
    <Package />
    <Ledger />
  </div></section>
}
