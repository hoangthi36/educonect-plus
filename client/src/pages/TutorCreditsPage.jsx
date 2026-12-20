import { useAuth } from '../features/auth/AuthContext.jsx'
import { useState } from 'react'
import { useResource } from '../features/auth/useResource.js'

const events = { purchase: 'Mua gói', hold: 'Tạm giữ', release: 'Trả khoản giữ', consume: 'Sử dụng', refund: 'Bồi hoàn' }
const totals = { available: 'Khả dụng', held: 'Đang giữ', used: 'Đã sử dụng', refunded: 'Đã bồi hoàn' }

export function Ledger({ audit = false }) {
  const [code, setCode] = useState('')
  const [filter, setFilter] = useState('')
  const path = audit ? '/api/tokens/audit?code=' : '/api/tokens?reference='
  return <article className="dashboard-card">
    <h2>{audit ? 'Đối soát Token' : 'Số dư và lịch sử Token'}</h2>
    <form className="account-form__grid" onSubmit={e => { e.preventDefault(); setFilter(code.trim()) }}>
      <label className="form-field">Mã tham chiếu<input value={code} onChange={e => setCode(e.target.value)} /></label>
      <button className="button button--outline">Tra cứu</button>
    </form>
    {(!audit || filter) && <Entries key={filter} path={path + encodeURIComponent(filter)} />}
  </article>
}

function Entries({ path }) {
  const [page,turn]=useState(1)
  const { data, error, reload } = useResource(path+'&page='+page)
  if (error) return <button onClick={reload}>{error} · Thử lại</button>
  if (!data) return <p>Đang tải…</p>
  return <>
    {data.wallet && <dl className="need-summary">{Object.entries(totals).map(([k, label]) =>
      <div key={k}><dt>{label}</dt><dd>{data.wallet[k]}</dd></div>)}</dl>}
    {!data.items.length && <p>Chưa có giao dịch phù hợp.</p>}
    {data.items.map(item => <details key={item._id} style={{ overflowWrap: 'anywhere' }}>
      <summary>{new Date(item.createdAt).toLocaleString('vi-VN')} · {events[item.type]} · {item.type === 'purchase' ? 2 : 1} Token · Đã ghi sổ</summary>
      <p>Mã {item.reference} {item.caseId && '· Vụ ' + item.caseId}</p>
      {item.parentId && <p>Phụ huynh {item.parentId} · Gia sư {item.tutorId}</p>}
    </details>)}
    {page>1 && <button onClick={()=>turn(page-1)}>Trang trước</button>}{data.more && <button onClick={()=>turn(page+1)}>Trang sau</button>}
    <button className="text-link" onClick={reload}>Làm mới</button>
  </>
}

function Package() {
  const { data, error, reload } = useResource('/api/tokens/package')
  const [code, setCode] = useState('')
  if (error) return <button onClick={reload}>{error} · Thử lại</button>
  if (!data) return <p>Đang tải gói…</p>
  return <article className="dashboard-card">
    <h2>{data.quantity} Token · {data.amount.toLocaleString('vi-VN')} đồng</h2>
    <p>Chưa mở thanh toán. Hệ thống đang chờ cấu hình đối soát VietQR.</p>
    <form className="account-form__grid" onSubmit={e => { e.preventDefault(); setCode(e.currentTarget.elements.code.value.trim()) }}>
      <label className="form-field">Mã giao dịch mua gói<input name="code" required maxLength="100" /></label>
      <button className="button button--outline">Kiểm tra đơn</button>
    </form>
    {code && <Order code={code} />}
  </article>
}

function Order({ code }) {
  const { data, error, reload } = useResource('/api/tokens/orders/' + encodeURIComponent(code))
  const labels = { pending: 'Chờ thanh toán', reconciling: 'Chờ đối soát', review: 'Cần kiểm tra', paid: 'Đã ghi có' }
  return <p role="status">{error || labels[data?.order.status] || 'Đang tải…'} <button className="text-link" onClick={reload}>Làm mới</button></p>
}

export default function TutorCreditsPage() {
  const { user } = useAuth()
  return <section className="account-page"><div className="container account-page__inner">
    <div className="account-page__heading"><h1>Token của tôi</h1></div>
    {user.tutorLocked ? <p>Vai trò gia sư bị khóa. Bạn vẫn có thể tra cứu sổ giao dịch.</p> : <Package />}
    <Ledger />
  </div></section>
}
