import { useRef,useState } from 'react'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'
import Resource,{ Result } from '../components/Resource.jsx'
import { shortCode } from '../utils/uc10.js'
import FilePicker from '../components/FilePicker.jsx'
import { useSearchParams } from 'react-router-dom'

export function Report({record,selected,onClear}){
  const {mutate,upload}=useAuth()
  const [busy,lock]=useState(false)
  const [message,set]=useState('')
  const evidence=useRef({})
  const [count,resize]=useState(1)
  async function submit(e){
    e.preventDefault()
    const form=e.currentTarget
    const data=Object.fromEntries(new FormData(form))
    const path='/api/reports/'+record._id
    lock(true)
    try{
      const items=[]
      for(let i=0;i<count;i++){
        const source=data['message'+i]?selected._id:'file'
        if(evidence.current[i]?.source!==source){
          const id=data['message'+i]?(await mutate(path+'/message',{messageId:selected._id})).id:
            await upload(path+'/evidence',data['file'+i])
          evidence.current[i]={source,id}
        }
        items.push({reasonCode:data['reasonCode'+i],description:data['description'+i],occurredAt:new Date(data['occurredAt'+i]).toISOString(),evidenceId:evidence.current[i].id})
      }
      const result=await mutate(path,{items,refund:Boolean(data.refund)})
      set('Đã tiếp nhận '+result.id+' · Xem trong Hỗ trợ.')
      form.reset()
      evidence.current={};resize(1);onClear?.()
    }catch(e){set(e.message)}finally{lock(false)}
  }
  return <details open={selected||message?true:undefined}><summary>Phản ánh và khiếu nại</summary>
    <form className="account-form" onSubmit={submit}>
      {Array.from({length:count},(_,i)=><fieldset key={i}><legend>{i?'Lý do phụ '+i:'Lý do chính'}</legend>
      <Resource path="/api/report-reasons">{({items})=><label className="form-field">Lý do và chứng cứ cần có
        <select name={"reasonCode"+i} required>{items.map(p=><option value={p.code} key={p.code}>{p.label} · {p.evidence}</option>)}</select></label>}</Resource>
      <label className="form-field">Thời điểm<input type="datetime-local" name={"occurredAt"+i} required/></label>
      <label className="form-field">Mô tả<textarea name={"description"+i} required/></label>
      <EvidenceInput key={selected?._id??'file'} i={i} selected={selected} reset={()=>{delete evidence.current[i]}}/>
      </fieldset>)}
      {count<8&&<button type="button" onClick={()=>resize(count+1)}>Thêm lý do</button>}
      {count>1&&<button type="button" onClick={()=>{delete evidence.current[count-1];resize(count-1)}}>Bỏ mục cuối</button>}
      {record.status==='confirmed'&&<label><input type="checkbox" name="refund"/>Tôi xác nhận đề nghị bồi hoàn Token</label>}
      <button className="button button--outline" disabled={busy}>Gửi phản ánh</button>
      <p role="status">{message}</p>
    </form>
  </details>
}

function EvidenceInput({i,selected,reset}){
  const [chat,setChat]=useState(Boolean(selected))
  return <>
    {selected&&<label><input type="checkbox" name={'message'+i} checked={chat} onChange={e=>{reset();setChat(e.target.checked)}}/>
      Chia sẻ tin nhắn này với người xét duyệt · {selected.text}</label>}
    {!chat&&<label className="form-field">Chứng cứ riêng đã che dữ liệu thừa<input type="file" name={'file'+i} required accept="image/png,image/jpeg,application/pdf" onChange={reset}/></label>}
  </>
}

const states={open:'Mới tiếp nhận',processing:'Đang xét',supplement:'Chờ bổ sung',done:'Đã kết luận',appealed:'Đang khiếu nại',reversed:'Đã đảo quyết định',
  proposed:'Đề xuất',draft:'Bản nháp',published:'Đã công bố',stopped:'Đã ngừng'}
const refunds={requested:'Chờ xét bồi hoàn',executing:'Chờ thực thi',done:'Đã bồi hoàn',denied:'Đã bác bồi hoàn'}
export function MyCases(){
  const [params] = useSearchParams()
  const list=useResource('/api/reports')
  const {mutate,user,upload}=useAuth()
  const [error,set]=useState('')
  const [busy,lock]=useState(false)
  async function respond(row,action,description,file){
    lock(true)
    try{
      const path='/api/reports/'+row._id
      const evidenceId=file?await upload(path+'/supplement',file):undefined
      await mutate(path+'/respond',{action,version:row.version,description,evidenceId})
      set('Đã ghi nhận.');list.reload()
    }catch(e){set(e.message)}finally{lock(false)}
  }
  return <article className="dashboard-card"><h2>Vụ việc của tôi</h2>
    <p role="status">{error}</p><button type="button" onClick={list.reload}>Cập nhật vụ việc</button>
    <Result resource={list} empty="Chưa có vụ việc.">{({items})=>items.map(r=><details key={r._id} open={params.get('case') === r._id ? true : undefined}>
      <summary>{r.reasonCode} · {states[r.status]} · {shortCode(r._id)}</summary>
      {r.items?.map((d,i)=><p key={i}>{d.reasonCode} · {d.description} · {workflow[r.verdicts?.[i]]}</p>)}<p>{r.request} {r.decision}</p><p>{r.parentResponse} {r.tutorResponse}</p>
      {r.refundStatus&&<p>Bồi hoàn · {refunds[r.refundStatus]} · {r.refundReason}</p>}
      {!user.tutorLocked&&r.refundStatus==='requested'&&!r[user.role+'Confirmed']&&<button disabled={busy} onClick={()=>respond(r,'confirm')}>Xác nhận yêu cầu bồi hoàn</button>}
      {['open','processing','supplement','done'].includes(r.status)&&<form onSubmit={e=>{
        e.preventDefault();respond(r,r.status==='done'?'appeal':r.status==='supplement'?'supplement':'respond',e.currentTarget.elements.description.value,e.currentTarget.elements.attachment.files[0])
      }}>
        <label className="form-field">Nội dung<textarea name="description" required/></label>
        <div className="form-field">Chứng cứ bổ sung, tối đa 3 MB<FilePicker name="attachment" /></div>
        <button disabled={busy}>{r.status==='done'?'Khiếu nại quyết định':'Bổ sung và giải trình'}</button>
      </form>}
    </details>)}</Result>
  </article>
}

const workflow={individual:'Kết luận từng mục',claim:'Nhận xử lý',supplement:'Yêu cầu bổ sung',uphold:'Có căn cứ',reject:'Bác',insufficient:'Thiếu căn cứ',duplicate:'Gộp trùng',
  reverse:'Đảo quyết định',approve:'Duyệt bồi hoàn',deny:'Bác bồi hoàn',execute:'Thực thi / thử lại',draft:'Lưu nháp',publish:'Công bố',stop:'Ngừng áp dụng'}
function Impact({result}){
  const {before,after,changes}=result
  return <div className="dashboard-card" role="status">
    <strong>Xem trước theo chính sách của từng mục</strong>
    {changes.map(d=><p key={d.id}>{d.id} · {d.oldPoints} → {d.points} điểm · {d.expiresAt?'Hết hạn '+new Date(d.expiresAt).toLocaleString('vi-VN'):'Không có hạn phạt'}</p>)}
    {'D' in after?<p>Số vụ {before.count} → {after.count} · K {before.K} → {after.K} · D {before.D} → {after.D} · {after.locked?'Khóa vai trò gia sư':'Dưới ngưỡng khóa 4 vụ'}</p>:
      <p>Chỉ số tuân thủ dự kiến C {before.C} → {after.C}</p>}
    <p>K, D và C chỉ để đối chiếu. Quyết định này không đổi sao công khai hay hoàn Token.</p>
  </div>
}
function CaseForm({area,row:r,reload}){
  const {user,mutate}=useAuth()
  const [error,set]=useState('')
  const [busy,lock]=useState(false)
  const [choice,choose]=useState('')
  const [preview,show]=useState(null)
  const requestId=useRef(null)
  const review=['individual','uphold','reject','insufficient','duplicate','reverse'].includes(choice)
  const policy=area==='report-policies',refund=area==='refunds'
  const mine=r.assignee===user.id
  const actions=policy?(r.status==='published'?['stop']:r.status==='draft'?['draft','publish']:r.status==='stopped'?[]:['draft']):
    refund?(r.refundStatus==='requested'?['approve','deny']:r.refundStatus==='executing'?['execute']:[]):
    ['open','appealed'].includes(r.status)?['claim']:!mine?[]:r.status==='processing'?['supplement','individual','uphold','reject','insufficient','duplicate',...(r.decidedAt?['reverse']:[])]:r.status==='done'?['reverse']:[]
  async function submit(e){
    e.preventDefault()
    if(busy)return
    const values=Object.fromEntries(new FormData(e.currentTarget))
    lock(true)
    try{
      const individual=choice==='individual'
      const payload={...values,action:choice,version:r.version,points:Number(values.points),evidenceVerified:Boolean(values.checked)}
      if(individual){
        payload.codes=r.items?.map((_,i)=>values['code'+i])
        payload.verdicts=r.items?.map((_,i)=>values['verdict'+i])
        payload.links=r.items?.map((_,i)=>values['distinct'+i]?'separate':values['incident'+i]?.trim()||null)
        payload.stopped=r.items?.map((_,i)=>Boolean(values['stopped'+i]))
      }
      const url='/api/admin/'+area+'/'+(r._id??'new')
      if(review&&!preview){
        show(await mutate(url+'/preview',payload))
        set('')
        return
      }
      if(policy&&!r._id)payload.requestId=requestId.current??=crypto.randomUUID()
      await mutate(url+'/manage',payload)
      requestId.current=null
      set('Đã ghi nhận.');show(null);choose('');reload()
    }catch(e){set(e.message)}finally{lock(false)}
  }
  return <details className="dashboard-card">
    <summary>{r.code??r.reasonCode} · {r.label??r._id} · {refund?refunds[r.refundStatus]:states[r.status]}</summary>
    {policy?<p>{r.subjectRole} · {r.evidence} · {r.points} điểm / {r.days} ngày · {r.effectiveAt??'Chưa có hiệu lực'}</p>:<>
      <p>Đối tượng {r.subjectRole} · {r.subjectAccountId} · Nguồn {r.contextId??r.connectionId}</p>
      <p>{r.occurredAt} · {r.description}</p><p>Người xử lý {r.assignee??'Chưa nhận'}</p>
      <p>Giải trình · {r.parentResponse} {r.tutorResponse} {r.appeal}</p>
      <p>{r.policyId?'Mức dự kiến '+r.points+' điểm trong '+r.days+' ngày':'Chưa có chính sách hiệu lực. Không tính phạt.'}</p>
      {refund&&<p>Bút toán sử dụng gốc · {r.consumed?._id??'Chưa đối chiếu được'} · {r.refundReason}</p>}
      {refund&&r.refundStatus==='requested'&&(!r.tutorConfirmed||!r.parentConfirmed)&&<p>Cần cả hai bên xác nhận trước khi duyệt.</p>}
      {refund&&<p>Xác nhận phụ huynh {r.parentConfirmed?'Có':'Chưa'} · gia sư {r.tutorConfirmed?'Có':'Chưa'} · {r.ledgerId}</p>}
      {(r.items??[r]).map((d,i)=><p key={i}>{d.reasonCode} · {d.occurredAt} · {d.description} · {d.points} điểm · {workflow[r.verdicts?.[i]]} {d.incidentId&&' · Vụ '+d.incidentId}
        {(mine||refund)&&<a download className="text-link" href={'/api/admin/'+area+'/'+r._id+'/evidence?item='+i}>Tải bằng chứng</a>}</p>)}
      {r.responses?.map(h=><p key={h._id}>{h.createdAt} · {h.role==='parent'?'Phụ huynh':'Gia sư'} · {h.action==='confirm'?'Xác nhận bồi hoàn':h.description}
        {h.hasFile&&(mine||refund)&&<a download className="text-link" href={'/api/admin/'+area+'/'+r._id+'/evidence?response='+encodeURIComponent(h._id)}>Tải bổ sung</a>}</p>)}
      {r.history.map(h=><p key={h._id}>{h.createdAt} · {h.actor} · {workflow[h.action]} {h.codes?.join(", ")} · {h.reason} {h.internalNote}</p>)}
    </>}
    <p role="status">{error}</p>{error&&<button type="button" onClick={reload}>Tải lại</button>}
    {actions.map(k=><button disabled={busy||(k==='approve'&&(!r.tutorConfirmed||!r.parentConfirmed||!r.consumed))} key={k} onClick={()=>{requestId.current=null;choose(k);show(null);set('')}}>{workflow[k]}</button>)}
    {choice&&<form key={choice} className="account-form" onSubmit={submit} onChange={()=>show(null)}>
      <h3>{workflow[choice]}</h3>
      {choice==='draft'&&<>
        <select name="subjectRole" defaultValue={r.subjectRole}><option value="tutor">Gia sư</option><option value="parent">Phụ huynh</option></select>
        {['code','label','evidence'].map((k,i)=><label key={k} className="form-field">{['Mã','Nhóm và hành vi','Chứng cứ tối thiểu'][i]}<input name={k} defaultValue={r[k]} required/></label>)}
        <select name="points" defaultValue={r.points}>{[5,10,20].map(n=><option key={n}>{n}</option>)}</select>
      </>}
      {choice==='publish'&&<label className="form-field">Hiệu lực từ (ISO kèm múi giờ)<input required name="effectiveAt"/></label>}
      {choice==='individual'&&r.items?.map((d,i)=><div className="form-field" key={i}>{d.reasonCode} · {d.description}
        {(d.originalCode??d.reasonCode)==='OTHER'&&<input name={'code'+i} placeholder="Mã phân loại Khác" defaultValue={d.reasonCode}/>}
        <select name={'verdict'+i} defaultValue="" required><option value="">Kết luận</option>{['uphold','reject','insufficient','duplicate'].map(k=><option key={k} value={k}>{workflow[k]}</option>)}</select>
        <label>Vụ việc<input name={'incident'+i} placeholder="Mã vụ gốc nếu gộp" defaultValue={d.incidentId&&d.incidentId!==r._id?d.incidentId:''}/></label>
        <small>Để trống để giữ nhóm hiện tại. Nhập mã vụ gốc để gộp.</small>
        <label><input type="checkbox" name={'distinct'+i}/>Xét như sự việc độc lập</label>
        {r.subjectRole==='tutor'&&['T02','OTHER'].includes(d.originalCode??d.reasonCode)&&<label><input type="checkbox" name={'stopped'+i}/>T02 có căn cứ dừng dạy trái thỏa thuận</label>}
      </div>)}
      {choice==='approve'&&<label><input type="checkbox" required name="checked"/>Đã kiểm tra chứng cứ</label>}
      {choice==='duplicate'&&<label className="form-field">Mã vụ gốc<input name="original" required/></label>}
      <label className="form-field">Lý do / kết luận<input name="reason" required/></label>
      {!policy&&<label className="form-field">Ghi chú nội bộ<input name="note"/></label>}
      {preview&&<Impact result={preview}/>}
      <button disabled={busy}>{busy?'Đang xử lý…':review&&!preview?'Xem trước tác động':'Xác nhận'}</button>
    </form>}
  </details>
}
export function Cases({area,list,turn}){
  return <>
    {area==='report-policies'&&<CaseForm row={{label:'Thêm mã'}} area={area} reload={list.reload}/>}
    <Result resource={list} empty="Chưa có kết quả.">{({items,page,total,summary})=><>
      {summary?.map(d=><p key={d._id}>{d._id} · {d.reports} vụ · {d.waiting} chờ bổ sung · {d.confirmed} có căn cứ</p>)}
      {items.map(r=><CaseForm key={(r._id??r.code)+r.version} area={area} row={r} reload={list.reload}/>)}
      {page>1&&<button onClick={()=>turn(page-1)}>Trang trước</button>}
      {page*20<total&&<button onClick={()=>turn(page+1)}>Trang sau</button>}
    </>}</Result>
  </>
}
