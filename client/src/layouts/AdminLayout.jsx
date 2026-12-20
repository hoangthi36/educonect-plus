import { Cases } from '../features/Reports.jsx'
import { useRef, useState } from 'react'
import { Link, Navigate, NavLink, useParams, useSearchParams } from 'react-router-dom'
import Brand from '../components/Brand.jsx'
import { Result } from '../components/Resource.jsx'
import { useResource } from '../features/auth/useResource.js'
import { useAuth } from '../features/auth/AuthContext.jsx'
import Verification from '../features/Verification.jsx'
import { PostForm } from '../pages/PostsPage.jsx'
import ForbiddenPage from '../pages/ForbiddenPage.jsx'

const menu={
  dashboard:['Tổng quan','dashboard'],clients:['Tất cả tài khoản','accounts'],parents:['Phụ huynh','accounts'],tutors:['Gia sư','accounts'],
  verifications:['Duyệt hồ sơ','verification'],posts:['Bài đăng','posts'],connections:['Kết nối','connections'],
  teaching:['Lớp học','connections'],payments:['Thanh toán','tokens'],ledger:['Sổ Token','tokens'],
  cases:['Tố cáo và khiếu nại','cases'],refunds:['Bồi hoàn','refunds'],'report-policies':['Cấu hình tố cáo','policies'],
  ranking:['Đánh giá và uy tín','ranking'],support:['Hỗ trợ','support'],faq:['Hỏi đáp','support'],audit:['Nhật ký','audit']
}
const route=key=>key==='dashboard'?'/admin':'/admin/'+key
const metrics={unique:'Tài khoản riêng biệt',parentsDisabled:'Phụ huynh khóa',tutorsDisabled:'Gia sư khóa',confirmed:'Xác nhận trong kỳ',
  active:'Đang dạy',ended:'Đã nghỉ trong kỳ',upheld:'Có căn cứ',refunded:'Token đã hoàn'}
function metricPath(k,d){
  const period='&from='+d.from+'&to='+d.to
  const paths={unique:'clients',parentsDisabled:'parents?status=disabled',tutorsDisabled:'tutors?status=disabled',active:'teaching?status=active',
    ended:'teaching?status=ended'+period,confirmed:'teaching?'+period,refunded:'ledger?type=refund'+period,upheld:'cases?upheld=1'+period,
    posts:'posts?status=pending',payments:'payments?queue=1',support:'support?status=open',refunds:'refunds?refundStatus=executing',cases:'cases?queue=1'}
  return '/admin/'+(paths[k]??k)
}
function Dashboard({data:d}){
  const revenue=d.revenue
  const max=Math.max(1,...(revenue??[]).map(r=>r.amount))
  return <>
    <p>Trạng thái lúc {new Date(d.asOf).toLocaleString('vi-VN')} · Kỳ {d.from} – {d.to}</p>
    <div className="metrics">{Object.entries(d.stats).map(([k,v])=><Link key={k} className="dashboard-card" to={metricPath(k,d)}>
      {metrics[k]??menu[k]?.[0]}<h2>{v}</h2></Link>)}</div>
    {revenue&&<article className="dashboard-card"><h2>Doanh thu bán Token</h2>
      <p>{revenue.reduce((a,r)=>a+r.amount,0).toLocaleString('vi-VN')} VNĐ · {revenue.reduce((a,r)=>a+r.count,0)} đơn đã đối soát</p>
      <p>Chưa có tích hợp ngân hàng và nguồn đảo tiền.</p>
      <div className="chart">{revenue.map(r=><Link key={r._id} to={'/admin/payments?status=paid&from='+r._id+'&to='+r._id} title={r.amount+' VNĐ · '+r.count+' đơn'}>
        <svg width="32" height="126"><rect x="2" y={124-120*r.amount/max} width="28" height={120*r.amount/max} fill="#008C95"/></svg>
        <small>{r._id}</small></Link>)}</div>
      <details><summary>Bảng doanh thu</summary><table><thead><tr><th>Tháng</th><th>Đơn</th><th>VNĐ</th></tr></thead>
        <tbody>{revenue.map(r=><tr key={r._id}><td>{r._id}</td><td>{r.count}</td><td>{r.amount.toLocaleString('vi-VN')}</td></tr>)}</tbody></table></details>
    </article>}
    <h2>Việc cần xử lý</h2>
    {!d.waiting.length&&<p>Không có mục đang chờ trong phạm vi quyền.</p>}
    {d.waiting.map(w=><Link key={w.area+w._id} className="dashboard-card" to={route(w.area)+'?q='+encodeURIComponent(w._id)+(w.group?'&group='+encodeURIComponent(w.group):'')}>
      {menu[w.area][0]} · {w._id} · {w.refundStatus??w.status} · {w.assignee??'Chưa nhận'} · {new Date(w.submittedAt??w.createdAt).toLocaleString('vi-VN')}</Link>)}
  </>
}

const actions={create:'Thêm',edit:'Sửa',delete:'Xóa mềm',restore:'Khôi phục',disable:'Khóa tài khoản',enable:'Mở khóa',
  claim:'Nhận xử lý',reply:'Trả lời',finish:'Hoàn thành',hide:'Ẩn',approve:'Duyệt',publish:'Công bố'}
const fields={name:'Họ tên',email:'Email',password:'Mật khẩu ban đầu',reply:'Phản hồi',question:'Câu hỏi',answer:'Trả lời',reason:'Lý do'}
const names={parents:'Phụ huynh',tutors:'Gia sư'}
function Manage({area,row={},reload}){
  const {mutate,user}=useAuth()
  const [action,pick]=useState('')
  const [error,set]=useState('')
  const [busy,lock]=useState(false)
  const account=names[area]
  const create=!row._id
  const requestId=useRef(null)
  const options=create?['create']:account?row.status==='deleted'?['restore']:['edit',row.status==='disabled'?'enable':'disable','delete']:
    area==='posts'?row.status==='deleted'?['restore']:row.status==='hidden'?['restore','delete']:row.status==='closed'?['delete']:['edit',...(row.status==='pending'?['approve']:[]),'hide','delete']:
    area==='support'?row.status==='done'?[]:row.assignee?row.assignee===user.id?['reply','finish']:[]:['claim']:
    area==='faq'?['edit',row.status==='published'?'hide':'publish']:[]
  const inputs=account?create?['name','email','password']:action==='edit'?['name']:[]:
    area==='faq'&&['create','edit'].includes(action)?['question','answer']:action==='reply'?['reply']:[]
  async function save(input){
    if(busy)return
    lock(true);set('')
    try{
      const payload={...input,action,version:row.version}
      if(create&&(area==='faq'||area==='posts'))payload.requestId=requestId.current??=crypto.randomUUID()
      await mutate('/api/admin/'+area+'/'+(row._id??'new')+'/manage',payload)
      requestId.current=null
      pick('');reload();set('Đã lưu.')
    }catch(e){set(Object.values(e.fields??{}).join(' ')||e.message)}finally{lock(false)}
  }
  return <>
    {options.map(k=><button key={k} disabled={busy} onClick={()=>{requestId.current=null;pick(k);set('')}}>{actions[k]}</button>)}
    {action&&<div className="admin-dialog" role="dialog" aria-modal="true"><div className="dashboard-card">
      <h2>{actions[action]} · {menu[area][0]}</h2><p>{row._id}</p>
      {account && <p>Khóa áp dụng toàn tài khoản. Xóa mềm chỉ áp dụng cho vai trò này. Thao tác sẽ thu hồi phiên. Chưa có dịch vụ gửi lời mời.</p>}
      {area==='posts'&&['create','edit'].includes(action)?<PostForm post={create?null:row} save={save} cancel={()=>pick('')} admin/>:
      <form className="account-form" onSubmit={e=>{e.preventDefault();save(Object.fromEntries(new FormData(e.currentTarget)))}}>
        {[...inputs,'reason'].map(k=><label key={k} className="form-field">{fields[k]}<input required name={k} type={['email','password'].includes(k)?k:'text'} defaultValue={row[k]??''}/></label>)}
        <button className="button button--primary" disabled={busy}>Xác nhận</button>
        <button type="button" disabled={busy} onClick={()=>pick('')}>Hủy</button>
      </form>}
      {error&&<p role="alert">{error}</p>}
    </div></div>}
    {!action&&error&&<span role="status">{error}</span>}
  </>
}

const labels={refundStatus:'Trạng thái bồi hoàn',anyReason:'Mã chính hoặc phụ',subjectRole:'Vai trò bị phản ánh',reasonCode:'Mã lý do',subjectAccountId:'Tài khoản bị phản ánh',name:'Họ tên',emailNormalized:'Email',accountStatus:'Tài khoản',createdAt:'Ngày tạo',version:'Phiên bản',incidents:'Số vụ',
  verification:'Xét duyệt',eligible:'Đủ quyền kết nối',balance:'Token khả dụng',stars:'Sao',count:'Kết nối',title:'Tiêu đề',description:'Nội dung',
  role:'Vai trò',subject:'Môn',level:'Lớp',schedule:'Lịch',area:'Nhóm / khu vực',budget:'Mức phí',owner:'Chủ sở hữu',tutorId:'Gia sư',
  parentId:'Phụ huynh',postId:'Bài đăng',type:'Loại',reference:'Tham chiếu',amount:'Số tiền',actorId:'Người thao tác',action:'Thao tác',
  reason:'Lý do',before:'Trước',after:'Sau',body:'Nội dung',replies:'Phản hồi',question:'Câu hỏi',answer:'Trả lời',assignee:'Người nhận',
  updatedAt:'Cập nhật',confirmedAt:'Xác nhận',endedAt:'Kết thúc',connectionId:'Kết nối',events:'Bút toán',delta:'Biến động',history:'Lịch sử',
  priorityScore:'Điểm ưu tiên P',ratingAvg:'Sao R',G:'Đánh giá tốt G',N:'Số cặp có điểm N',penaltyPoints:'Điểm phạt D',policyVersion:'Chính sách',
  H:'Phụ huynh đã xác nhận H',S:'Tổng điểm S',M:'Tháng hoạt động M',Q:'Chất lượng Q',T:'Token mua T',tier:'Nhóm',
  computedAt:'Lần tính gần nhất',nextRecalcAt:'Mốc tính lại',sourceVersion:'Phiên bản nguồn',locked:'Khóa do vi phạm'}
const deltaNames={available:'Khả dụng',held:'Đang giữ',used:'Đã dùng',refunded:'Bồi hoàn',purchased:'Đã mua'}
const eventNames={hold:'Giữ',consume:'Sử dụng',refund:'Bồi hoàn',release:'Trả giữ',purchase:'Mua gói'}
const localTime=value=>new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})
function DetailValue({field,value}){
  if(value==null)return 'Chưa có'
  if(typeof value==='boolean')return value?'Có':'Không'
  if(field.endsWith('At')&&Number.isFinite(Date.parse(value)))return localTime(value)
  if(field==='delta')return Object.entries(value).map(([name,n])=><p key={name}>{deltaNames[name]??name} {n>0?'+':''}{n}</p>)
  if(Array.isArray(value)){
    if(!value.length)return 'Chưa có'
    return <ol>{value.map((v,i)=><li key={i}>
      {field==='history'?<>{localTime(v.changedAt)} · {v.trigger} · {v.oldScore??'Chưa có'} → {v.newScore??'Chưa có'} · Chính sách {v.policyVersion}</>:
        field==='events'?<>{localTime(v.createdAt)} · {eventNames[v.type]??v.type} · {v._id}<DetailValue field="delta" value={v.delta}/></>:String(v)}
    </li>)}</ol>
  }
  if(typeof value==='object')return Object.entries(value).map(([k,v])=><p key={k}>{labels[k]??k} · {String(v)}</p>)
  if(['budget','amount'].includes(field)&&typeof value==='number')return value.toLocaleString('vi-VN')+' VNĐ'
  if(field==='type')return eventNames[value]??String(value)
  return typeof value==='number'?value.toLocaleString('vi-VN',{maximumFractionDigits:2}):String(value)
}

function RankingStatus({row}){
  return <>
    {!row.hasResult&&<p>Chưa có kết quả tính điểm.</p>}
    {row.pending&&<p>Đang chờ tính lại. {row.hasResult?'Số liệu bên dưới thuộc lần tính trước.':''}</p>}
    {row.G!=null&&row.N>0&&<p>Tỷ lệ đánh giá tốt · {row.G}/{row.N} ({(100*row.G/row.N).toLocaleString('vi-VN',{maximumFractionDigits:1})}%)</p>}
    {row.history.length===30&&<p>Hiển thị 30 lần thay đổi gần nhất.</p>}
  </>
}
function List({area,list}){
  const [q,change]=useSearchParams()
  function turn(page){const next=new URLSearchParams(q);next.set('page',page);change(next)}
  if(['cases','refunds','report-policies'].includes(area))return <Cases area={area} list={list} turn={turn}/>
  return <>
    {area==='ranking'&&<p>Tra cứu theo ngày tạo tài khoản. Trạng thái khóa do vi phạm được kiểm tra riêng với điểm ưu tiên. Hệ thống chưa bật tác vụ tính điểm định kỳ.</p>}
    {['parents','tutors','posts','faq'].includes(area)&&<Manage area={area} reload={list.reload}/>}
    <Result resource={list} empty={null}>{({items,page,total})=><>
      {!items.length&&<p>Không có kết quả. Hãy thử bỏ bộ lọc.</p>}
      {items.map(row=><details className="dashboard-card" key={row._id}>
        <summary>{row.name||row.title||row.question||row.code||row.reference||row._id} · {area==='ranking'?(row.locked?'Khóa do vi phạm':row.pending?'Chờ tính':row.hasResult?'Đã có kết quả':'Chưa có kết quả'):row.status??row.accountStatus??row.action??row.type??menu[area][0]}</summary>
        <p>Mã {row._id}</p>
        {area==='ranking'&&<RankingStatus row={row}/>}
        <dl className="need-summary">{Object.entries(labels).filter(([k])=>k in row).map(([k,label])=>
          <div key={k}><dt>{label}</dt><dd><DetailValue field={k} value={row[k]}/></dd></div>)}</dl>
        <Manage area={area} row={row} reload={list.reload}/>
      </details>)}
      {page>1&&<button onClick={()=>turn(page-1)}>Trang trước</button>} {page} / {Math.max(1,Math.ceil(total/20))}
      {page*20<total&&<button onClick={()=>turn(page+1)}>Trang sau</button>}
    </>}</Result>
  </>
}
function Panel({area}){
  const [q,change]=useSearchParams()
  const {user}=useAuth()
  const list=useResource('/api/admin/'+area+'?'+q)
  const dash=area==='dashboard'
  const keys=dash?['from','to']:area==='report-policies'?['q','subjectRole','status']:['q','status',...(area==='refunds'?['refundStatus']:[]),...(area==='ledger'?['type']:[]),...(['cases','refunds'].includes(area)?['subjectRole','reasonCode','anyReason','assignee','connectionId','subjectAccountId']:[]),...(area==='posts'?['role','owner','subject','area']:[]),'from','to']
  return <>
    {['cases','posts'].includes(area)&&<div>
      {['parent','tutor'].map(role=><button key={role} onClick={()=>change({[area==='posts'?'role':'subjectRole']:role})}>{role==='tutor'?'Gia sư':'Phụ huynh'}</button>)}
    </div>}
    <form key={q.toString()} className="admin-filters" onSubmit={e=>{
      e.preventDefault()
      change(Object.fromEntries([...new FormData(e.currentTarget)].filter(([,v])=>v)))
    }}>
      {keys.map(k=><label className="form-field" key={k}>{({q:area==='ranking'?(user.permissions.includes('accounts')?'Tên hoặc mã gia sư':'Mã gia sư'):'Tìm tên, email, mã',status:'Trạng thái',from:'Từ tháng',to:'Đến tháng'})[k]??labels[k]}
        {area==='ranking'&&k==='status'?<select name="status" defaultValue={q.get('status')??''}>
          <option value="">Tất cả</option><option value="locked">Khóa do vi phạm</option><option value="unlocked">Không khóa do vi phạm</option>
        </select>:<input name={k} type={['from','to'].includes(k)?'month':'search'} defaultValue={q.get(k)??''}/>}</label>)}
      {!dash&&<select name="order" defaultValue={q.get('order')??'desc'}><option value="desc">Mới nhất</option><option value="asc">Cũ nhất</option></select>}
      <button className="button button--primary">Lọc</button><button type="button" onClick={()=>change({})}>Bỏ lọc</button>
    </form>
    {dash?<Result resource={list}>{data=><Dashboard data={data}/>}</Result>:<List list={list} area={area}/>}
  </>
}
export default function AdminLayout(){
  const area=useParams().area??'dashboard'
  const {user,logout}=useAuth()
  const [error,set]=useState('')
  const counts=useResource('/api/admin/counts')
  const allowed=Object.keys(menu).filter(k=>user.permissions.includes(menu[k][1]))
  if(area==='dashboard' && allowed.length && !allowed.includes(area))return <Navigate to={route(allowed[0])} replace/>
  return <div className="admin-shell">
    <aside><Brand/>{counts.error&&<button onClick={counts.reload}>Thử lại số chờ</button>}<details open={window.innerWidth>820}><summary>Quản trị</summary><nav>{allowed.map(k=><NavLink end key={k} to={route(k)}>{menu[k][0]} {counts.data?.counts[k]>0&&<small>({counts.data.counts[k]})</small>}</NavLink>)}</nav></details></aside>
    <main key={area}><header><div><small>Quản trị / {menu[area]?.[0]}</small><h1>{menu[area]?.[0]}</h1></div>
      {user.name} <button onClick={()=>logout().catch(e=>set(e.message))}>Đăng xuất</button></header>
      {error&&<p role="alert">{error}</p>}
      {!allowed.includes(area)?<ForbiddenPage/>:area==='verifications'?<Verification admin/>:<Panel area={area}/>}
    </main>
  </div>
}
