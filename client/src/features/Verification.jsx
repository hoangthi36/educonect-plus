import '../styles/verification.css'
import { useSearchParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'
import { Result } from '../components/Resource.jsx'

const labels={portrait:'Ảnh chân dung',identity:'CCCD mặt trước',identityBack:'CCCD mặt sau',cv:'CV (PDF)',student:'Thẻ sinh viên',degree:'Bằng cấp',certificate:'Chứng chỉ'}
const required=Object.keys(labels).slice(0,4)
const groups={main:'Hồ sơ bắt buộc',...Object.fromEntries(Object.entries(labels).slice(4))}
const statuses={pending:'Chờ duyệt',processing:'Đang xử lý',verified:'Đã xác minh',supplement:'Cần bổ sung',rejected:'Từ chối'}
const path='/api/verification'

function PortraitCamera({ onCapture, onClose }) {
  const video = useRef(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let stopped = false
    let stream
    async function start() {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      if (stopped) stream.getTracks().forEach(track => track.stop())
      else video.current.srcObject = stream
    }
    start().catch(() => { if (!stopped) setFailed(true) })
    return () => {
      stopped = true
      stream?.getTracks().forEach(track => track.stop())
    }
  }, [])

  function capture() {
    const source = video.current
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1440 / Math.max(source.videoHeight, source.videoWidth))
    canvas.width = source.videoWidth * scale
    canvas.height = source.videoHeight * scale
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(blob => {
      if (!video.current) return
      if (!blob) return setFailed(true)
      onCapture(new File([blob], 'chan-dung.jpg', { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.9)
  }

  return <div className="verification-camera">
    {failed && <p role="alert">Không mở được camera. Bạn có thể chọn ảnh có sẵn.</p>}
    <video hidden={failed} ref={video} autoPlay muted playsInline onCanPlay={() => setReady(true)} />
    <div className="verification-buttons">
      {!failed && <button type="button" className="button button--primary button--small" disabled={!ready} onClick={capture}>Chụp</button>}
      <button type="button" className="button button--outline button--small" onClick={onClose}>Đóng camera</button>
    </div>
  </div>
}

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

function LegacyVerification({admin=false}){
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
  const [camera,showCamera]=useState(false)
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
            {k==='portrait' && (camera ? <PortraitCamera onClose={()=>showCamera(false)}
              onCapture={file=>{showCamera(false);choose(k,file)}}/> :
              <button type="button" disabled={busy} className="text-link" onClick={()=>showCamera(true)}>Mở camera</button>)}
            {data.draft[k] && (required.includes(k)&&k!=='cv'?<img alt={labels[k]} width="140" src={path+'/files/'+data.draft[k]}/>:<a download href={path+'/files/'+data.draft[k]}>Kiểm tra tệp đã lưu</a>)}
          </div>)}
          <button className="button button--primary" disabled={busy||!files.every(Boolean)} onClick={()=>run(()=>mutate(path,{group,files,version:current?.version??0}),'Đã nộp duyệt.')}>Nộp duyệt</button>
        </div>}
      </>
    }}</Result>
  </article>
}

function UploadSlot({ kind, id, name, mime, busy, error, onChoose, onRemove }) {
  const input = useRef(null)
  const [camera, setCamera] = useState(false)
  return <div className="verification-upload" onDragOver={event => event.preventDefault()} onDrop={event => {
    event.preventDefault(); if (!busy && event.dataTransfer.files[0]) onChoose(event.dataTransfer.files[0])
  }}>
    <strong>{labels[kind]}</strong>
    {id ? <>
      {!required.includes(kind) && !name ? <a className="verification-preview verification-saved-link" href={path + '/files/' + id} target="_blank" rel="noreferrer">Xem tài liệu đã lưu</a>
        : kind === 'cv' || mime === 'application/pdf' ? <iframe className="verification-preview" title={'Xem ' + labels[kind]} src={path + '/files/' + id} />
        : <img className="verification-preview" src={path + '/files/' + id} alt={labels[kind]} />}
      <span className="verification-filename" title={name}>{name || 'Tài liệu đã lưu'}</span>
    </> : <div className="verification-drop-hint">Kéo thả {kind === 'cv' ? 'PDF' : 'ảnh JPG/PNG'} vào đây</div>}
    <input ref={input} type="file" hidden accept={kind === 'cv' ? 'application/pdf' : required.includes(kind) ? 'image/jpeg,image/png' : 'image/jpeg,image/png,application/pdf'}
      aria-label={labels[kind]} disabled={busy} onChange={event => { onChoose(event.target.files[0]); event.target.value = '' }} />
    <div className="verification-buttons">
      <button type="button" className="button button--outline button--small" disabled={busy} onClick={() => input.current.click()}>{id ? 'Thay' : 'Chọn tệp'}</button>
      {id && <button type="button" className="text-link" disabled={busy} onClick={onRemove}>Xóa</button>}
      {kind === 'portrait' && <button type="button" className="text-link" disabled={busy} onClick={() => setCamera(value => !value)}>{camera ? 'Đóng camera' : 'Camera'}</button>}
    </div>
    {camera && <PortraitCamera onClose={() => setCamera(false)} onCapture={file => { setCamera(false); onChoose(file) }} />}
    {error && <small className="field-error" role="alert">{error}</small>}
  </div>
}

function TutorVerificationContent({ data, reload }) {
  const { upload, mutate } = useAuth()
  const [group, setGroup] = useState('main')
  const [files, setFiles] = useState(data.draft ?? {})
  const [names, setNames] = useState(() => Object.fromEntries(Object.entries(data.draftDetails ?? {}).map(([kind, value]) => [kind, value.name])))
  const [mimes, setMimes] = useState(() => Object.fromEntries(Object.entries(data.draftDetails ?? {}).map(([kind, value]) => [kind, value.mime])))
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const lock = useRef(false)
  const current = group === 'main' ? data.current : data.optional?.find(item => item.group === group)
  const kinds = group === 'main' ? required : [group]
  const waiting = ['pending', 'processing'].includes(current?.status)
  const approved = group === 'main' && current?.status === 'verified'
  const missing = kinds.filter(kind => !files[kind])
  const step = data.current?.status === 'verified' ? 2 : ['pending', 'processing'].includes(data.current?.status) ? 1 : 0
  async function choose(kind, file) {
    if (!file || lock.current) return
    const allowed = kind === 'cv' ? ['application/pdf'] : required.includes(kind) ? ['image/jpeg', 'image/png'] : ['image/jpeg', 'image/png', 'application/pdf']
    if (file.size > 3 * 1024 * 1024 || !allowed.includes(file.type)) {
      setErrors(values => ({ ...values, [kind]: 'Chọn đúng định dạng, tối đa 3 MB.' })); return
    }
    lock.current = true; setBusy(true); setMessage(''); setErrors(values => ({ ...values, [kind]: '' }))
    try {
      const id = await upload(path + '/files/' + kind + '?filename=' + encodeURIComponent(file.name), file)
      setFiles(values => ({ ...values, [kind]: id })); setNames(values => ({ ...values, [kind]: file.name })); setMimes(values => ({ ...values, [kind]: file.type })); reload()
    } catch (error) { setErrors(values => ({ ...values, [kind]: error.message })); if (error.status === 409) reload() }
    finally { lock.current = false; setBusy(false) }
  }
  async function remove(kind) {
    if (lock.current) return
    lock.current = true; setBusy(true); setErrors(values => ({ ...values, [kind]: '' }))
    try {
      await mutate(path + '/files/' + kind, {}, 'DELETE')
      setFiles(values => ({ ...values, [kind]: null })); setNames(values => ({ ...values, [kind]: '' })); reload()
    } catch (error) { setErrors(values => ({ ...values, [kind]: error.message })); reload() }
    finally { lock.current = false; setBusy(false) }
  }
  async function submit() {
    if (lock.current || missing.length) return
    lock.current = true; setBusy(true); setMessage('')
    try {
      await mutate(path, { group, files: kinds.map(kind => files[kind]), version: current?.version ?? 0 })
      setMessage('Đã nộp duyệt.'); reload()
    } catch (error) { setMessage(error.message); reload() }
    finally { lock.current = false; setBusy(false) }
  }
  return <>
    <ol className="verification-stepper" aria-label="Tiến độ xác minh">
      {['Nộp', 'Chờ duyệt', 'Đã xác minh'].map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} className={index <= step ? 'is-complete' : ''}><span>{index < step ? '✓' : index + 1}</span>{label}</li>)}
    </ol>
    <div className="dashboard-card__heading"><h2>Xác minh gia sư</h2>{data.current?.status && <span className="neutral-status">{statuses[data.current.status]}</span>}</div>
    <label className="form-field">Bộ tài liệu<select value={group} disabled={busy} onChange={event => { setGroup(event.target.value); setMessage('') }}>
      {Object.entries(groups).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    {current?.reason && <p className="form-message form-message--error">{current.reason}</p>}
    {approved || waiting ? <div className="verification-approved">
      <strong>{approved ? '✓ Đã xác minh' : statuses[current.status]}</strong>
      <p>{approved ? 'Bộ tài liệu bắt buộc đã được duyệt.' : 'Tài liệu đã nộp. Vui lòng chờ kết quả xét duyệt.'}</p>
      <ul>{(current.documents ?? []).map(document => <li key={document.id}><span>{labels[document.kind]} · {statuses[document.status] || 'Đã nộp'}</span>
        <a className="text-link" href={path + '/files/' + document.id} target="_blank" rel="noreferrer">Xem tài liệu</a>
        {document.reason && <p>{document.reason}</p>}
      </li>)}</ul>
    </div> : <>
      <p>Nháp · {kinds.length} tài liệu, tối đa 3 MB mỗi tệp. Ảnh JPG/PNG; CV dạng PDF.</p>
      <div className="verification-upload-grid">{kinds.map(kind => <UploadSlot key={kind} kind={kind} id={files[kind]} name={names[kind]} mime={mimes[kind]} busy={busy} error={errors[kind]}
        onChoose={file => choose(kind, file)} onRemove={() => remove(kind)} />)}</div>
      <div className="verification-submit"><p role="status">{missing.length ? 'Còn thiếu: ' + missing.map(kind => labels[kind]).join(', ') : 'Đã đủ tài liệu để nộp duyệt.'}</p>
        <button type="button" className="button button--primary" disabled={busy || missing.length > 0} onClick={submit}>{busy ? 'Đang xử lý…' : 'Nộp duyệt'}</button></div>
    </>}
    {message && <p role="status">{message}</p>}
  </>
}

export default function Verification({ admin = false }) {
  const resource = useResource(admin ? null : path)
  if (admin) return <LegacyVerification admin />
  return <article className="dashboard-card tutor-verification"><Result resource={resource} empty={null}>{data => <TutorVerificationContent data={data} reload={resource.reload} />}</Result></article>
}
