import { useSearchParams } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'
import { Result } from '../components/Resource.jsx'

const labels={portrait:'Ảnh chân dung',identity:'CCCD mặt trước',identityBack:'CCCD mặt sau',cv:'CV (PDF)',student:'Thẻ sinh viên',degree:'Bằng cấp',certificate:'Chứng chỉ'}
const required=Object.keys(labels).slice(0,4)
const groups={main:'Hồ sơ bắt buộc',...Object.fromEntries(Object.entries(labels).slice(4))}
const statuses={pending:'Chờ duyệt',processing:'Đang xử lý',verified:'Đã xác minh',supplement:'Cần bổ sung',rejected:'Từ chối'}
const path='/api/verification'

function Choice({name}){
  return <div className="account-form__grid"><label className="form-field">Kết quả<select name={name} required defaultValue="">
    <option value="">Chọn kết quả</option>{['verified','supplement','rejected'].map(k=><option key={k} value={k}>{statuses[k]}</option>)}
  </select></label><label className="form-field">Lý do nếu chưa đạt<input name={name+'-reason'} maxLength={1000}/></label></div>
}

function Decisions({record:r,run,busy,admin}){
  const {user,mutate}=useAuth()
  const docs=r.documents??[]
  const canReview=docs.length>0 && admin && r.assignee===user.id && r.status==='processing'
  const ref={version:r.version,group:r.group??'main'}
  function decide(e){
    e.preventDefault()
    const f=new FormData(e.currentTarget)
    const read=id=>({status:f.get(id),reason:f.get(id+'-reason')})
    const documents=docs.map(d=>({id:d.id,...read(d.id)}))
    run(()=>mutate(path+'/'+r._id+'/decision',{...ref,documents,...read('all'),portraitChecked:f.has('checked')}),'Đã ghi quyết định xét duyệt.')
  }
  return <form className="account-form" onSubmit={decide}>
    <h3>{r.name} · {statuses[r.status]}</h3>
    <p>{r._id} · v{r.version} · {new Date(r.submittedAt).toLocaleString('vi-VN')} · Đạt {docs.filter(d=>d.status==='verified').length}/{docs.length}</p>
    {!docs.length&&<p>Hồ sơ cũ thiếu danh sách tài liệu. Cần kiểm tra phiên bản trước khi xét.</p>}
    {r.reason && <p>{r.reason}</p>}
    {canReview && <p>{r.profile.location} · {r.profile.institution} · {r.profile.headline} · {r.profile.degree}</p>}
    {admin && docs.length>0 && r.status==='pending' && <button type="button" disabled={busy} className="button button--primary" onClick={()=>run(()=>mutate(path+'/'+r._id+'/claim',ref),'Đã nhận xử lý hồ sơ.')}>Nhận xử lý</button>}
    {docs.map(d=><div key={d.id??d.kind}>
      <strong>{labels[d.kind]}</strong> {statuses[d.status]} {d.reason}
      {(canReview||!admin) && <a className="text-link" href={path+'/files/'+d.id} download>Tải bản gốc</a>}
      {canReview && <Choice name={d.id}/>}
    </div>)}
    {canReview && <><h3>Kết luận toàn hồ sơ</h3><Choice name="all"/>
      {ref.group==='main' && <label><input name="checked" type="checkbox"/>Đã kiểm tra ảnh chân dung không chứa liên hệ</label>}
      <button className="button button--primary" disabled={busy}>Ghi quyết định</button></>}
  </form>
}

export default function Verification({admin=false}){
  const {upload,mutate}=useAuth()
  const [params,change]=useSearchParams()
  const [localGroup,setGroup]=useState('main')
  const group=admin&&Object.hasOwn(groups,params.get('group'))?params.get('group'):localGroup
  const status=Object.hasOwn(statuses,params.get('status'))?params.get('status'):'pending'
  const page=Number(params.get('page')||1)
  function update(values){change({...Object.fromEntries(params),page:1,...values})}
  const turn=page=>update({page})
  const list=useResource(path+(admin?'/queue?group='+group+'&status='+status+'&page='+page+'&q='+encodeURIComponent(params.get('q')??''):''))
  const [busy,lock]=useState(false)
  const [message,set]=useState('')
  const kinds=group==='main'?required:[group]
  async function run(action,label='Đã lưu.'){
    if(busy)return
    lock(true);set('')
    try{await action();list.reload();set(label)}
    catch(e){set(Object.values(e.fields??{}).join(' ')||e.message)}
    finally{lock(false)}
  }
  function choose(kind,file){
    if(file)run(()=>upload(path+'/files/'+kind,file),labels[kind]+' · Đã lưu nháp.')
  }
  return <article className="dashboard-card">
    <h2>{admin?'Hàng chờ xác minh':'Xác minh gia sư'}</h2>
    {admin&&<label className="form-field">Mã hồ sơ<input disabled={busy} value={params.get('q')??''} onChange={e=>{update({q:e.target.value})}}/></label>}
    <label className="form-field">Bộ tài liệu<select disabled={busy} value={group} onChange={e=>{if(admin)update({group:e.target.value,q:''});else setGroup(e.target.value);set('')}}>
      {Object.entries(groups).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
    {admin && <label className="form-field">Trạng thái<select disabled={busy} value={status} onChange={e=>{update({status:e.target.value});set('')}}>
      {Object.entries(statuses).map(([k,l])=><option value={k} key={k}>{l}</option>)}</select></label>}
    <p role="status">{busy?'Đang xử lý…':message}</p>
    <Result resource={list} empty={null}>{data=>{
      const current=group==='main'?data.current:data.optional?.find(r=>r.group===group)
      const files=kinds.map(k=>data.draft?.[k])
      const rows=admin?data.items:[current].filter(Boolean)
      return <>
        {!rows.length && <p>{admin?'Chưa có hồ sơ phù hợp.':'Nháp · Chưa gửi duyệt'}</p>}
        {rows.map(r=><Decisions key={r._id+r.version} record={r} admin={admin} busy={busy} run={run}/>)}
        {page>1 && <button onClick={()=>turn(page-1)}>Trang trước</button>}
        {data.more && <button onClick={()=>turn(page+1)}>Trang sau</button>}
        {!admin && !['pending','processing'].includes(current?.status) && <div className="account-form">
          <p>Tệp tự lưu nháp, tối đa 3 MB mỗi tệp. Ảnh JPG/PNG, CV dạng PDF. Giấy tờ chỉ dành cho bạn và người xét. Ảnh chân dung được công khai sau khi duyệt.</p>
          {current?.status==='verified' && <p>Nộp lại sẽ đưa bộ tài liệu này về trạng thái chờ duyệt.</p>}
          {kinds.map(k=><div key={k}>
            <label className="form-field">{labels[k]}<input disabled={busy} type="file" name={k} accept={k==='cv'?'application/pdf':required.includes(k)?'image/jpeg,image/png':'image/jpeg,image/png,application/pdf'} onChange={e=>choose(k,e.target.files[0])}/></label>
            {k==='portrait' && <label className="form-field">Chụp hoặc chụp lại<input type="file" accept="image/*" capture="user" disabled={busy} onChange={e=>choose(k,e.target.files[0])}/></label>}
            {data.draft[k] && (required.includes(k)&&k!=='cv'?<img alt={labels[k]} width="140" src={path+'/files/'+data.draft[k]}/>:<a download href={path+'/files/'+data.draft[k]}>Kiểm tra tệp đã lưu</a>)}
          </div>)}
          <button className="button button--primary" disabled={busy||!files.every(Boolean)} onClick={()=>run(()=>mutate(path,{group,files,version:current?.version??0}),'Đã nộp duyệt.')}>Nộp duyệt</button>
        </div>}
      </>
    }}</Result>
  </article>
}
