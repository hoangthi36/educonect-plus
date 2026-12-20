import { Report } from '../features/Reports.jsx'
import { useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { useResource } from '../features/auth/useResource.js'
import Resource, { Result } from '../components/Resource.jsx'

export function Connect({targetId,role,post,reload}){
  const {user,mutate}=useAuth()
  const [busy,lock]=useState(false)
  const [error,set]=useState('')
  const key=useRef(crypto.randomUUID())
  const navigate=useNavigate()
  if(!user)return <Link className="button button--outline" to="/login">Đăng nhập để kết nối</Link>
  if(user.tutorLocked||user.role===role||user.id===targetId)return null
  async function send(){
    lock(true)
    try{
      const result=await mutate('/api/connections',{targetId,postId:post?.id,postVersion:post?.version,requestId:key.current})
      navigate('/connections?id='+result._id)
    }catch(e){set(e.message);reload?.()}finally{lock(false)}
  }
  return <><button className="button button--primary" disabled={busy} onClick={send}>Gửi yêu cầu trao đổi</button>
    {error && <p role="alert">{error}</p>}</>
}

const labels={title:'Tiêu đề',description:'Mục tiêu và nội dung',subject:'Môn',level:'Lớp / trình độ',area:'Khu vực',schedule:'Thời gian',budget:'VNĐ/buổi'}
export function PostForm({post,save,cancel,admin=false}){
  const [preview,show]=useState(null)
  const [busy,lock]=useState(false)
  const [error,set]=useState('')
  async function submit(e){
    e.preventDefault()
    const input=Object.fromEntries(new FormData(e.currentTarget))
    input.budget=Number(input.budget)
    if(!preview)return show(input)
    lock(true)
    try{await save(input)}catch(e){set(Object.values(e.fields??{}).join(' ')||e.message)}finally{lock(false)}
  }
  return <form className="account-form" onSubmit={submit} onChange={()=>show(null)}>
    <h2>{post?'Sửa bài':'Đăng bài'}</h2>
    {admin&&!post&&<><label className="form-field">Mã tác giả<input name="owner" required/></label>
      <label className="form-field">Vai trò<select name="role"><option value="parent">Phụ huynh</option><option value="tutor">Gia sư</option></select></label></>}
    <div className="account-form__grid">{Object.entries(labels).map(([k,v])=><label className="form-field" key={k}>{v}
      <input name={k} required defaultValue={post?.[k]} type={k==='budget'?'number':'text'} min="1" maxLength={k==='description'?2000:160}/></label>)}</div>
    {admin&&<label className="form-field">Lý do<input required name="reason"/></label>}
    <p>Chỉ nhận văn bản. Không đăng liên hệ hoặc dữ liệu riêng tư.</p>
    {preview&&<article className="post-card"><h3>{preview.title}</h3><p>{preview.description}</p><p>{preview.subject} · {preview.level} · {preview.area} · {preview.schedule} · {preview.budget} đ</p></article>}
    {error&&<p role="alert">{error}</p>}
    <button className="button button--primary" disabled={busy}>{preview?'Lưu bài':'Xem trước'}</button>
    <button type="button" disabled={busy} onClick={cancel}>Hủy</button>
  </form>
}

export default function PostsPage(){
  const {user,mutate}=useAuth()
  const tutor=user?.role==='tutor'
  const [q,query]=useSearchParams()
  const mine=Boolean(user&&!user.tutorLocked&&q.has('mine'))
  const filters=new URLSearchParams(q)
  if(tutor&&!mine)filters.set('role','parent')
  const list=useResource('/api/posts'+(mine?'/mine':'')+'?'+filters)
  const [editing,edit]=useState(null)
  const [message,set]=useState('')
  function filter(k,v){
    const next=new URLSearchParams(q)
    if(k!=='page') next.delete('page')
    if(v)next.set(k,v);else next.delete(k)
    query(next,{replace:true})
  }
  async function save(input){
    await mutate('/api/posts'+(editing.id?'/'+editing.id:''),{...input,version:editing.version},editing.id?'PATCH':'POST')
    edit(null);set('Đã lưu bài.');query({mine:'1'});list.reload()
  }
  async function close(p){
    try{await mutate('/api/posts/'+p.id,{action:'close',version:p.version},'PATCH');set('Đã đóng bài.')}
    catch(e){set(e.message)}finally{list.reload()}
  }
  return <section className="posts-page"><div className="container">
    <div className="posts-page__heading"><h1>{mine?'Bài của tôi':tutor?'Nhu cầu học':'Bảng tin'}</h1>
      {user?.tutorLocked?<Link to="/support">Vai trò gia sư bị khóa · Hỗ trợ</Link>:user?<Link className="text-link" to={mine?'/posts':'/posts?mine=1'}>{mine?'Xem bảng tin':'Bài của tôi'}</Link>:<Link to="/login">Đăng nhập để đăng bài</Link>}
      {user?.tutorLocked?null:tutor?<Resource path="/api/verification">{({current})=>current?.status==='verified' && user.profile.location && user.profile.offers.length?
        <button className="button button--primary" onClick={()=>edit({})}>Đăng giới thiệu</button>:
        <Link to="/tutor/dashboard">Hoàn thiện và xem tiến độ hồ sơ</Link>}</Resource>:
        user&&<button className="button button--primary" onClick={()=>edit({})}>Đăng nhu cầu</button>}
    </div>
    {message&&<p role="status">{message}</p>}
    {editing&&<PostForm post={editing.id?editing:null} save={save} cancel={()=>edit(null)}/>}
    <div className="account-form__grid">
      {['subject','level','area','minPrice','maxPrice'].map(k=><label className="form-field" key={k}>{labels[k]??(k==='minPrice'?'Tối thiểu':'Tối đa')}
        <input type={k.endsWith('Price')?'number':'search'} min="1" value={q.get(k)??''} onChange={e=>filter(k,e.target.value)}/></label>)}
      {!tutor&&!mine&&<label className="form-field">Loại bài<select value={q.get('role')??''} onChange={e=>filter('role',e.target.value)}>
        <option value="">Tất cả</option><option value="parent">Nhu cầu</option><option value="tutor">Giới thiệu</option></select></label>}
      <button className="button button--outline" onClick={()=>query(mine?{mine:'1'}:{})}>Bỏ lọc</button>
    </div>
    <Result resource={list} empty="Chưa có bài phù hợp. Hãy thử bỏ lọc.">{({items,page,total})=><>
      <div className="post-grid">{items.map(p=><article className="post-card" key={p.id}>
        <div className="post-card__topline"><span className="post-type">{p.type}</span><small>{p.status}</small></div>
        <h2>{p.title}</h2>
        {p.role==='tutor'?<Link className="text-link" to={'/tutors/'+p.owner}>{p.author} · {p.ratingCount?p.ratingAvg.toFixed(1)+' ★':'Chưa có đánh giá'}</Link>:<p>{p.author}</p>}
        <p>{p.description}</p>
        <dl className="post-details">{['subject','level','area','schedule','budget'].map(k=><div key={k}><dt>{labels[k]}</dt><dd>{p[k]}</dd></div>)}</dl>
        {user && !user.tutorLocked && user.role!==p.role && user.id!==p.owner && <Report record={{_id:'post:'+p.id}}/>}
        {mine?['pending','open'].includes(p.status)&&<><button className="button button--outline" onClick={()=>edit(p)}>Sửa bài</button>
          <button className="button button--outline" onClick={()=>close(p)}>Đóng bài</button></>:
          <Connect targetId={p.owner} role={p.role} post={p} reload={list.reload}/>}
      </article>)}</div>
      {page>1&&<button onClick={()=>filter('page',page-1)}>Trang trước</button>}
      {page*20<total&&<button onClick={()=>filter('page',page+1)}>Trang sau</button>}
    </>}</Result>
  </div></section>
}
