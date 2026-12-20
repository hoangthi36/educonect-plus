import { useState, useRef } from 'react'
import { Result } from '../components/Resource.jsx'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'

const criteria = { clarity:'Truyền đạt dễ hiểu', preparation:'Chuẩn bị bài học', commitment:'Giữ cam kết và giao tiếp', support:'Hỗ trợ học sinh', progress:'Tiến bộ của học sinh' }
function EndForm({record,reload}) {
  const {user,mutate}=useAuth()
  const dialog=useRef(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [none,setNone]=useState(false)
  const active=record.status==='active'
  const parent=user.role==='parent'
  const title=active?'Kết thúc dạy':'Gửi đánh giá cuối'
  if(!active && (!record.finalRequested || !parent)) return null
  async function submit(e){
    e.preventDefault()
    const data=Object.fromEntries(new FormData(e.currentTarget))
    const answers=Object.fromEntries(Object.keys(criteria).map(k=>[k,none||data[k]==='unknown'?null:Number(data[k])]))
    const review={formVersion:'criteria-v2', answers,noLesson:none,comment:data.comment,explanation:data.explanation,shareComment:Boolean(data.share)}
    setBusy(true)
    try{
      await mutate('/api/teaching/'+record._id+(active?'/end':'/final'),parent?(active?{review}:review):{reason:data.reason})
      dialog.current.close()
      reload()
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  return <><button className="button button--outline" onClick={()=>dialog.current.showModal()}>{title}</button>
    <dialog className="dashboard-card" ref={dialog}><form onSubmit={submit}>
      <h2>{title} · {record.proposal?.content}</h2>
      {parent ? <>
        <label><input type="checkbox" checked={none} onChange={e=>setNone(e.target.checked)}/>Chưa diễn ra buổi học</label>
        {Object.entries(criteria).map(([key,label])=><label key={key} className="form-field">{label}
          <select name={key} disabled={none} required defaultValue=""><option value="">Chọn mức</option>
            {[1,2,3,4,5].map(n=><option key={n} value={n}>{n} ★</option>)}<option value="unknown">Chưa đủ cơ sở đánh giá</option>
          </select></label>)}
        <label className="form-field">Nhận xét<textarea name="comment"/></label>
        <label><input type="checkbox" name="share"/>Cho phép chia sẻ nhận xét sau kiểm duyệt</label>
        <label className="form-field">Hoặc lý do chưa thể đánh giá (riêng tư)<textarea name="explanation"/></label>
      </> : <label className="form-field">Lý do kết thúc (riêng tư)<textarea required name="reason"/></label>}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="button button--primary">Xác nhận</button>
      <button type="button" onClick={()=>dialog.current.close()}>Quay lại</button>
    </form></dialog></>
}
export default function Classes(){
  const list=useResource('/api/teaching')
  return <article className="dashboard-card"><h2>Lớp của tôi</h2>
    <Result resource={list} empty="Chưa xác nhận lớp nào.">{({items})=>items.map(r=><section key={r._id}>
      <h3>{r.proposal?.content} · {r.status==='ended'?'Đã nghỉ':'Đang dạy'}</h3>
      <p>{r.proposal?.schedule} · {r._id}</p><EndForm record={r} reload={list.reload}/>
    </section>)}</Result>
  </article>
}
