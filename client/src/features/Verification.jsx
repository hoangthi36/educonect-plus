import { useEffect, useRef, useState } from 'react'
import '../styles/verification.css'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'

const labels = { portrait: 'Ảnh chân dung', identity: 'CCCD', cv: 'CV', student: 'Thẻ sinh viên', degree: 'Bằng cấp', certificate: 'Chứng chỉ' }
const requiredKinds = ['portrait', 'identity', 'cv']
const statuses = { pending: 'Chờ duyệt', verified: 'Đã xác minh', supplement: 'Cần bổ sung', rejected: 'Từ chối' }
const path = '/api/verification'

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

function DocumentPicker({ kind, entry, busy, onChange }) {
  const label = labels[kind]
  const portrait = kind === 'portrait'
  const accept = portrait ? 'image/jpeg,image/png' : kind === 'cv' ? 'application/pdf' : 'image/jpeg,image/png,application/pdf'
  const [error, setError] = useState('')
  const [preview, setPreview] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  useEffect(() => {
    if (!portrait || !entry) return
    const controller = new AbortController()
    const reader = new FileReader()
    async function show() {
      const image = entry.file || await fetch(path + '/files/' + entry.id, { signal: controller.signal })
        .then(response => {
          if (!response.ok) throw new Error()
          return response.blob()
        })
      if (controller.signal.aborted) return
      reader.onload = () => setPreview(reader.result)
      reader.readAsDataURL(image)
    }
    show().catch(() => {
      if (!controller.signal.aborted) setError('Không tải được ảnh xem trước.')
    })
    return () => {
      controller.abort()
      reader.abort()
    }
  }, [entry, portrait])

  function choose(file) {
    if (!file) return
    setCameraOpen(false)
    if (!file.size || file.size > 3 * 1024 * 1024) return setError(file.size ? 'Tệp vượt quá 3 MB.' : 'Tệp trống.')
    if (!accept.split(',').includes(file.type)) return setError(portrait ? 'Chỉ nhận JPG hoặc PNG.' : kind === 'cv' ? 'Chỉ nhận PDF.' : 'Chỉ nhận JPG, PNG hoặc PDF.')
    setError('')
    setPreview('')
    onChange({ file })
  }

  const text = entry ? 'Đổi tệp' : 'Chọn tệp'
  return <div className="verification-file">
    {portrait && entry && preview && <img src={preview} alt="Xem trước ảnh chân dung" />}
    <div className="verification-file__info">
      <strong>{label}</strong>
      {requiredKinds.includes(kind) && <span className="verification-required">Bắt buộc</span>}
      {entry?.file && <small title={entry.file.name}>{entry.file.name}</small>}
      {entry?.id && <a className="text-link" href={path + '/files/' + entry.id} download>Tải tệp đã lưu</a>}
      {error && <small role="alert">{error}{entry && ' Giữ tệp trước.'}</small>}
    </div>
    <div className="verification-buttons">
      {portrait && !cameraOpen && <button type="button" className="button button--outline button--small"
        disabled={busy} onClick={() => setCameraOpen(true)}>{entry ? 'Chụp lại' : 'Chụp ảnh'}</button>}
      <label className="button button--outline button--small verification-picker">
        {text}
        <input type="file" name={kind} disabled={busy} aria-label={text + ' ' + label} accept={accept}
          onChange={event => { choose(event.target.files[0]); event.target.value = '' }} />
      </label>
      {entry && <button type="button" className="button button--ghost button--small"
        aria-label={'Bỏ tệp ' + label} disabled={busy} onClick={() => { setError(''); setPreview(''); onChange(null) }}>Bỏ</button>}
    </div>
    {cameraOpen && !busy && <PortraitCamera onCapture={choose} onClose={() => setCameraOpen(false)} />}
  </div>
}

function TutorDocuments({ current, draft, reload }) {
  const { mutate, upload } = useAuth()
  const [entries, setEntries] = useState(() => Object.fromEntries(
    (draft?.documents ?? current?.documents ?? []).map(doc => [doc.kind, doc])))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const uploaded = useRef(new WeakMap())

  async function save(draftOnly) {
    if (busy) return
    const missing = requiredKinds.filter(kind => !entries[kind])
    if (!draftOnly && missing.length) return setMessage('Cần bổ sung ' + missing.map(k => labels[k]).join(', ') + '.')
    setBusy(true)
    setMessage('')
    let active = ''
    try {
      const files = []
      for (const [kind, entry] of Object.entries(entries)) {
        if (!entry) continue
        active = labels[kind]
        if (entry.file && !uploaded.current.has(entry.file)) {
          uploaded.current.set(entry.file, await upload(path + '/files/' + kind, entry.file))
        }
        files.push(entry.id ?? uploaded.current.get(entry.file))
      }
      active = ''
      await mutate(draftOnly ? path + '/draft' : path, {
        version: current?.version ?? 0, draftRevision: draft?.revision ?? 0, files,
      })
      reload()
    } catch (err) {
      setMessage((active ? active + ' · ' : '') + (Object.values(err.fields ?? {}).join(' ') || err.message))
      setBusy(false)
    }
  }

  return <form onSubmit={e => { e.preventDefault(); save(false) }}>
    <p>Ảnh chân dung JPG hoặc PNG, CV dạng PDF. CCCD và giấy tờ bổ sung nhận JPG, PNG hoặc PDF. Tối đa 3 MB mỗi tệp.</p>
    <div className="verification-files">
      {Object.keys(labels).map(kind => <DocumentPicker key={kind} kind={kind} entry={entries[kind]} busy={busy}
        onChange={entry => { setEntries(old => ({ ...old, [kind]: entry })); setMessage('Có thay đổi chưa lưu.') }} />)}
    </div>
    <div className="verification-footer">
      <small>Hoàn thiện bảng giá và khu vực trước khi nộp. Chỉ bạn xem được bản nháp.</small>
      <div className="verification-buttons">
        <button type="button" disabled={busy} className="button button--outline" onClick={() => save(true)}>Lưu nháp</button>
        <button disabled={busy} className="button button--primary">{busy ? 'Đang lưu…' : 'Nộp duyệt'}</button>
      </div>
    </div>
    <p role="status">{message || (draft ? 'Đã lưu bản nháp.' : '')}</p>
  </form>
}

function Decisions({ record, admin, submit, busy }) {
  return <form className="account-form" onSubmit={e => submit(e, record)}>
    <h3>{record.name} · {statuses[record.status]}</h3>
    {record.reason && <p>{record.reason}</p>}
    {admin && <p>{record.profile.location} · {record.profile.institution} · {record.profile.headline}</p>}
    {record.documents.map(doc => <div key={doc.id}>
      <a className="text-link" href={path + '/files/' + doc.id} download>{labels[doc.kind]} · Tải bản gốc</a>
      {admin ? <Choice name={doc.id} /> : <p>{statuses[doc.status]} {doc.reason}</p>}
    </div>)}
    {admin && <><h3>Kết luận toàn hồ sơ</h3><Choice name="all" />
      <button className="button button--primary" disabled={busy}>Ghi quyết định</button></>}
  </form>
}

function Choice({ name }) {
  return <div className="account-form__grid">
    <label className="form-field">Kết quả<select name={name} required defaultValue="">
      <option value="">Chọn kết quả</option>
      {['verified', 'supplement', 'rejected'].map(k => <option key={k} value={k}>{statuses[k]}</option>)}
    </select></label>
    <label className="form-field">Lý do nếu chưa đạt<input name={name + '-reason'} maxLength={1000} /></label>
  </div>
}

export default function Verification({ admin = false }) {
  const { mutate } = useAuth()
  const { data, error, reload } = useResource(path + (admin ? '/queue' : ''))
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e, record) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setMessage('')
    try {
      const choice = id => ({ status: form.get(id), reason: form.get(id + '-reason') })
      const documents = record.documents.map(d => ({ id: d.id, ...choice(d.id) }))
      await mutate(path + '/' + record._id + '/decision', { version: record.version, documents, ...choice('all') })
      reload()
      setMessage('Đã lưu.')
    } catch (err) { setMessage(Object.values(err.fields ?? {}).join(' ') || err.message) }
    finally { setBusy(false) }
  }
  return <article className={admin ? 'dashboard-card' : 'dashboard-card tutor-verification'}>
    <h2>{admin ? 'Hàng chờ xác minh' : 'Xác minh gia sư'}</h2>
    {message && <p role="status">{message}</p>}
    {error ? <button onClick={reload}>{error} · Thử lại</button> : !data ? <p>Đang tải…</p> : <>
      {admin && !data.items.length && <p>Chưa có hồ sơ chờ duyệt.</p>}
      {(admin ? data.items : [data.current].filter(Boolean)).map(r =>
        <Decisions key={r._id + r.version} record={r} admin={admin} submit={submit} busy={busy} />)}
      {!admin && !['verified', 'pending'].includes(data.current?.status) &&
        <TutorDocuments key={data.draft?.revision ?? 0} current={data.current} draft={data.draft} reload={reload} />}
    </>}
  </article>
}
