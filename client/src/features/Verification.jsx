import { useState } from 'react'
import { useAuth } from './auth/AuthContext.jsx'
import { useResource } from './auth/useResource.js'

const labels = { identity: 'CCCD', student: 'Thẻ sinh viên', degree: 'Bằng cấp', certificate: 'Chứng chỉ' }
const statuses = { pending: 'Chờ duyệt', verified: 'Đã xác minh', supplement: 'Cần bổ sung', rejected: 'Từ chối' }
const path = '/api/verification'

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
  const { mutate, upload } = useAuth()
  const { data, error, reload } = useResource(path + (admin ? '/queue' : ''))
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e, record) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setMessage('')
    try {
      if (admin) {
        const choice = id => ({ status: form.get(id), reason: form.get(id + '-reason') })
        const documents = record.documents.map(d => ({ id: d.id, ...choice(d.id) }))
        await mutate(path + '/' + record._id + '/decision', { version: record.version, documents, ...choice('all') })
      } else {
        const files = []
        for (const [kind, file] of form) {
          if (file.size) files.push(await upload(path + '/files/' + kind, file))
        }
        await mutate(path, { version: data.current?.version ?? 0, files })
      }
      reload()
      setMessage('Đã lưu.')
    } catch (err) { setMessage(Object.values(err.fields ?? {}).join(' ') || err.message) }
    finally { setBusy(false) }
  }
  return <article className="dashboard-card">
    <h2>{admin ? 'Hàng chờ xác minh' : 'Xác minh gia sư'}</h2>
    {message && <p role="status">{message}</p>}
    {error ? <button onClick={reload}>{error} · Thử lại</button> : !data ? <p>Đang tải…</p> : <>
      {admin && !data.items.length && <p>Chưa có hồ sơ chờ duyệt.</p>}
      {(admin ? data.items : [data.current].filter(Boolean)).map(r =>
        <Decisions key={r._id + r.version} record={r} admin={admin} submit={submit} busy={busy} />)}
      {!admin && !['verified', 'pending'].includes(data.current?.status) &&
        <form className="account-form" onSubmit={submit}>
          <p>Hoàn thiện bảng giá và khu vực trước khi nộp. JPG, PNG hoặc PDF, tối đa 3 MB mỗi tệp. Chỉ chủ hồ sơ và người xét duyệt được mở.</p>
          {Object.entries(labels).map(([key, label]) => <label key={key} className="form-field">{label}{key === 'identity' ? ' *' : ''}
            <input type="file" name={key} required={key === 'identity'} accept="image/jpeg,image/png,application/pdf" /></label>)}
          <button disabled={busy} className="button button--primary">{busy ? 'Đang gửi…' : 'Nộp duyệt'}</button>
        </form>}
    </>}
  </article>
}
