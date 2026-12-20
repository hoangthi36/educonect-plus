import { MyCases } from '../features/Reports.jsx'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Resource, { Result } from '../components/Resource.jsx'
import { useResource } from '../features/auth/useResource.js'
import { useAuth } from '../features/auth/AuthContext.jsx'

function Tickets() {
  const list = useResource('/api/support')
  const { mutate } = useAuth()
  const [message,set] = useState('')
  const [busy,lock] = useState(false)
  const [key,renew] = useState(crypto.randomUUID())
  async function submit(e) {
    e.preventDefault()
    const form=e.currentTarget
    lock(true)
    try {
      const result=await mutate('/api/support',{body:form.elements.body.value,requestId:key})
      set('Đã gửi yêu cầu '+result.code)
      form.reset()
      renew(crypto.randomUUID())
      list.reload()
    } catch(e) { set(e.message) } finally { lock(false) }
  }
  return <>
    <form className="account-form" onSubmit={submit}>
      <label className="form-field">Nội dung hỗ trợ<textarea required name="body" maxLength={1000} onChange={()=>renew(crypto.randomUUID())}/></label>
      <button disabled={busy} className="button button--primary">{busy?'Đang gửi…':'Gửi yêu cầu'}</button>
      <p role="status">{message}</p>
    </form>
    <Result resource={list} empty="Bạn chưa gửi yêu cầu hỗ trợ.">{({items})=>items.map(t=>
      <article className="dashboard-card" key={t._id}><strong>{t.code} · {t.status}</strong><p>{t.body}</p>
        {t.replies?.map((r,i)=><p key={i}>{r}</p>)}</article>)}</Result>
  </>
}
export default function SupportPage() {
  const {user}=useAuth()
  const [q,search]=useState('')
  return <section className="account-page"><div className="container account-page__inner">
    <h1>Trung tâm hỗ trợ</h1>
    <label className="form-field">Tìm câu hỏi thường gặp<input type="search" value={q} onChange={e=>search(e.target.value)}/></label>
    <Resource path="/api/faq" empty="Chưa có hướng dẫn được công bố.">{({items})=>{
      const rows=items.filter(f=>f.question.toLowerCase().includes(q.toLowerCase()))
      return rows.length ? rows.map(f=><details key={f._id}><summary>{f.question}</summary><p>{f.answer}</p></details>) : 'Không có kết quả.'
    }}</Resource>
    <p>Chưa cấu hình điện thoại, email và chat hỗ trợ trực tuyến.</p>
    {user ? <><Tickets/><MyCases/></> : <Link to="/login?next=/support">Đăng nhập để gửi yêu cầu</Link>}
  </div></section>
}
