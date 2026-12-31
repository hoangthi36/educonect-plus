import { useEffect, useId, useRef, useState } from 'react'
import { apiRequest } from '../features/auth/api.js'
import { useAuth } from '../features/auth/AuthContext.jsx'
import { errorText, parseVnDate, vnDate } from '../utils/uc10.js'
import Uc10Modal from './Uc10Modal.jsx'

const newItem = () => ({ reasonCode: '', description: '', evidenceRef: '', evidenceFiles: [], messageIds: [] })
const steps = ['Lý do', 'Bằng chứng', 'Xem lại']

export default function ReportModal({ contextType, contextId, targetName = '', selectedMessages = [], onClose, onSubmitted }) {
  const { user, mutate, upload } = useAuth()
  const requestId = useRef(crypto.randomUUID())
  const [policy, setPolicy] = useState({ loading: true, reasons: [] })
  const [retry, setRetry] = useState(0)
  const [step, setStep] = useState(0)
  const [occurredAt, setOccurredAt] = useState('')
  const [items, setItems] = useState(() => [{ ...newItem(), messageIds: selectedMessages.map(m => m._id) }])
  const [messages, setMessages] = useState(selectedMessages)
  const [messageState, setMessageState] = useState({})
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(-1)
  const [errors, setErrors] = useState({})
  const [issue, setIssue] = useState('')
  const formId = useId()
  const form = useRef(null)
  const policyDate = parseVnDate(occurredAt) || ''
  useEffect(() => {
    const body = form.current?.closest('.uc10-modal__body')
    if (body) body.scrollTop = 0
  }, [step])
  useEffect(() => {
    if (!Object.keys(errors).length) return
    const field = form.current?.querySelector('[aria-invalid="true"]')
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'center' })
  }, [errors, step])
  useEffect(() => {
    const control = new AbortController()
    setPolicy(current => ({ ...current, loading: true, error: null }))
    const query = policyDate ? '?occurredAt=' + encodeURIComponent(policyDate) : ''
    apiRequest('/api/reports/policy' + query, { signal: control.signal, headers: { 'x-active-role': user.role } })
      .then(data => {
        if (control.signal.aborted) return
        const reasons = data.reasons || []
        setPolicy({ ...data, loading: false, reasons })
        setItems(current => current.map(item => reasons.some(reason => reason.code === item.reasonCode)
          ? item : { ...item, reasonCode: '' }))
      })
      .catch(e => { if (!control.signal.aborted) setPolicy({ loading: false, reasons: [], error: errorText(e) }) })
    return () => control.abort()
  }, [user.role, retry, policyDate])
  useEffect(() => {
    if (contextType !== 'connection') return
    const control = new AbortController()
    apiRequest('/api/connections/' + encodeURIComponent(contextId) + '/messages', {
      signal: control.signal, headers: { 'x-active-role': user.role },
    }).then(data => {
      if (!control.signal.aborted) { setMessages([...new Map([...selectedMessages, ...(data.items || [])].map(m => [m._id, m])).values()]); setMessageState({ loaded: true }) }
    }).catch(e => { if (!control.signal.aborted) setMessageState({ error: errorText(e) }) })
    return () => control.abort()
  }, [contextId, contextType, user.role, retry]) // selectedMessages is the selection at opening.
  const patch = (idx, update) => { setItems(cur => cur.map((item, i) => i === idx ? { ...item, ...update } : item)); setErrors({}); setIssue('') }
  function validate(part) {
    const fields = {}
    if (!parseVnDate(occurredAt)) fields.occurredAt = 'Nhập ngày giờ theo dd/mm/yyyy hh:mm.'
    else if (+new Date(parseVnDate(occurredAt)) > Date.now()) fields.occurredAt = 'Thời điểm xảy ra không thể ở tương lai.'
    items.forEach((item, idx) => {
      if (!item.reasonCode) fields[`items.${idx}.reasonCode`] = 'Vui lòng chọn lý do.'
      if (item.description.trim().length < 5) fields[`items.${idx}.description`] = 'Mô tả tối thiểu 5 ký tự.'
      if (part >= 1 && !item.evidenceFiles.length && !item.messageIds.length && !item.evidenceRef.trim()) fields[`items.${idx}.evidenceIds`] = 'Thêm tệp, chọn tin nhắn hoặc nhập tham chiếu bằng chứng.'
    })
    if (part > 0 && Object.keys(fields).some(key => key === 'occurredAt' || /\.(reasonCode|description)$/.test(key))) setStep(0)
    setErrors(fields)
    return !Object.keys(fields).length
  }
  async function addFiles(idx, files) {
    if (uploading !== -1 || busy) return
    const fileList = [...files]
    if (items[idx].evidenceFiles.length + fileList.length > 5) { setErrors({ [`items.${idx}.evidenceIds`]: 'Mỗi mục tối đa 5 tệp.' }); return }
    setUploading(idx); setErrors({})
    try {
      for (const file of fileList) {
        if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) throw new Error('Chỉ nhận ảnh JPG, PNG hoặc tệp PDF.')
        if (file.size > 3 * 1024 * 1024) throw new Error('Mỗi tệp tối đa 3 MB.')
        const id = await upload('/api/reports/evidence?filename=' + encodeURIComponent(file.name), file)
        setItems(cur => cur.map((item, i) => i === idx ? { ...item, evidenceFiles: [...item.evidenceFiles, { id, name: file.name }] } : item))
      }
    } catch (e) { setErrors({ [`items.${idx}.evidenceIds`]: errorText(e) }) }
    finally { setUploading(-1) }
  }
  async function submit(e) {
    e.preventDefault()
    if (busy || uploading !== -1 || policy.loading || policy.error || !validate(step)) return
    if (step < 2) { setStep(step + 1); return }
    setBusy(true); setIssue('')
    try {
      const result = await mutate('/api/reports', { requestId: requestId.current, contextType, contextId,
        occurredAt: parseVnDate(occurredAt), items: items.map(item => ({ reasonCode: item.reasonCode,
          description: item.description.trim(), evidenceRef: item.evidenceRef.trim(),
          evidenceIds: item.evidenceFiles.map(file => file.id), messageIds: item.messageIds })) })
      onSubmitted?.(result.report)
    } catch (e) {
      setErrors(e.fields || {}); setIssue(errorText(e))
      if (e.fields && Object.keys(e.fields).some(k => /evidence|message/.test(k))) setStep(1)
      else if (e.fields) setStep(0)
    } finally { setBusy(false) }
  }
  const fieldError = key => errors[key] && <span className="uc10-error" role="alert">{errors[key]}</span>
  const disabled = busy || uploading !== -1
  const firstError = Object.values(errors)[0]
  return <Uc10Modal title={(user.role === 'tutor' ? 'Phản ánh phụ huynh' : 'Phản ánh gia sư') + (targetName ? ' · ' + targetName : '')}
    onClose={onClose} busy={disabled} footer={<>
      {(firstError || issue) && <p className="uc10-report-feedback uc10-error" role="alert">
        Chưa thể {step === 2 ? 'gửi phản ánh' : 'tiếp tục'}: {issue || firstError}
      </p>}
      {step > 0 && <button type="button" className="button button--outline" disabled={disabled} onClick={() => { setErrors({}); setIssue(''); setStep(step - 1) }}>Quay lại</button>}
      <button className="button button--primary" type="submit" form={formId} disabled={disabled || policy.loading || !policy.reasons.length}>
        {busy ? 'Đang gửi…' : uploading !== -1 ? 'Đang tải tệp…' : step === 2 ? 'Gửi phản ánh' : 'Tiếp tục'}</button>
    </>}>
    <ol className="uc10-steps" aria-label="Các bước gửi phản ánh">{steps.map((label, i) => <li key={label} aria-current={i === step ? 'step' : undefined}>{i + 1}. {label}</li>)}</ol>
    {policy.loading && <p role="status">Đang tải danh mục lý do…</p>}
    {policy.error && <p role="alert">{policy.error} <button onClick={() => setRetry(n => n + 1)}>Thử lại</button></p>}
    {!policy.loading && !policy.error && !policy.reasons.length && <p>Chưa có lý do khả dụng. Vui lòng liên hệ hỗ trợ.</p>}
    {policy.reasons.length > 0 && <form id={formId} ref={form} className="admin-stack" onSubmit={submit} noValidate>
          {step === 0 && <>
            <label className="form-field">Thời điểm xảy ra *<input aria-label="Thời điểm xảy ra *" value={occurredAt} onChange={e => { setOccurredAt(e.target.value); setErrors({}) }} placeholder="dd/mm/yyyy hh:mm" inputMode="text" aria-invalid={!!errors.occurredAt} />{fieldError('occurredAt')}</label>
            {items.map((item, idx) => <fieldset key={idx} className="uc10-item"><legend>{idx ? 'Lý do phụ ' + idx : 'Lý do chính'}</legend>
              <label className="form-field">Hành vi *<select aria-label="Hành vi *" value={item.reasonCode} disabled={policy.loading} onChange={e => patch(idx, { reasonCode: e.target.value })} aria-invalid={!!errors[`items.${idx}.reasonCode`]}>
                <option value="">Chọn lý do</option>{policy.reasons.map(r => <option key={r.code} value={r.code}>{r.code === 'OTHER' ? 'Khác' : r.code + ' · ' + r.label}</option>)}</select>{fieldError(`items.${idx}.reasonCode`)}</label>
              <p className="muted">{policy.reasons.find(r => r.code === item.reasonCode)?.evidenceRules}</p>
              <label className="form-field">Mô tả sự việc *<textarea aria-label="Mô tả sự việc *" rows={3} maxLength={1000} value={item.description} onChange={e => patch(idx, { description: e.target.value })} aria-invalid={!!errors[`items.${idx}.description`]} />{fieldError(`items.${idx}.description`)}</label>
              {idx > 0 && <button type="button" className="text-link" onClick={() => setItems(cur => cur.filter((_, i) => i !== idx))}>Bỏ lý do phụ</button>}
            </fieldset>)}
            {items.length < 8 && <button type="button" className="button button--outline" onClick={() => setItems(cur => [...cur, newItem()])}>Thêm lý do phụ</button>}
          </>}
          {step === 1 && items.map((item, idx) => <fieldset key={idx} className="uc10-item"><legend>{item.reasonCode === 'OTHER' ? 'Khác' : item.reasonCode} · Bằng chứng</legend>
            <p>{policy.reasons.find(r => r.code === item.reasonCode)?.evidenceRules}</p>
            <div className="uc10-dropzone" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); addFiles(idx, e.dataTransfer.files) }}>
              <p>Kéo thả bằng chứng vào đây</p><button type="button" className="button button--outline" disabled={disabled} onClick={() => document.getElementById('uc10-report-file-' + idx).click()}>Chọn tệp</button>
              <input id={'uc10-report-file-' + idx} type="file" multiple hidden disabled={disabled} accept="image/png,image/jpeg,application/pdf" onChange={e => { addFiles(idx, e.target.files); e.target.value = '' }} />
              <p>Ảnh JPG, PNG hoặc PDF · tối đa 3 MB/tệp · che thông tin riêng không liên quan.</p>
            </div>
            {item.evidenceFiles.map(file => <p key={file.id}>{file.name} <button type="button" aria-label={'Bỏ tệp ' + file.name} disabled={disabled} onClick={() => patch(idx, { evidenceFiles: item.evidenceFiles.filter(f => f.id !== file.id) })}>Bỏ tệp</button></p>)}
            {uploading === idx && <p role="status">Đang tải bằng chứng…</p>}
            {contextType === 'connection' && <details open={item.messageIds.length > 0}><summary>Chọn tin nhắn trong cuộc trao đổi</summary>
              {messageState.error ? <p role="alert">{messageState.error} <button type="button" onClick={() => setRetry(n => n + 1)}>Thử lại</button></p>
                : !messageState.loaded ? <p role="status">Đang tải tin nhắn…</p> : !messages.length ? <p>Chưa có tin nhắn văn bản.</p>
                  : <div className="uc10-message-picker">{messages.filter(m => m.text).map(m => <label key={m._id}><input type="checkbox" checked={item.messageIds.includes(m._id)} onChange={e => patch(idx, { messageIds: e.target.checked ? [...item.messageIds, m._id] : item.messageIds.filter(id => id !== m._id) })} /><span>{m.text}<small>{vnDate(m.sentAt, true)}</small></span></label>)}</div>}
            </details>}
            <label className="form-field">Tham chiếu chứng cứ khác (nếu có)<textarea aria-label="Tham chiếu chứng cứ khác (nếu có)" rows={2} maxLength={300} value={item.evidenceRef}
              aria-invalid={!!(errors[`items.${idx}.evidenceIds`] || errors[`items.${idx}.messageIds`])}
              onChange={e => patch(idx, { evidenceRef: e.target.value })} placeholder="Mô tả nơi quản trị viên có thể đối chiếu chứng cứ" /></label>
            {fieldError(`items.${idx}.evidenceIds`)}{fieldError(`items.${idx}.messageIds`)}
          </fieldset>)}
          {step === 2 && <><p>Thời điểm xảy ra: <strong>{occurredAt}</strong></p>{items.map((item, idx) => <section key={idx} className="uc10-item"><h3>{item.reasonCode === 'OTHER' ? 'Khác' : item.reasonCode} · {policy.reasons.find(r => r.code === item.reasonCode)?.label}</h3><p>{item.description}</p>
            <p>{item.evidenceFiles.length} tệp · {item.messageIds.length} tin nhắn</p>{item.evidenceFiles.map(f => <p key={f.id}>{f.name}</p>)}<p>{item.evidenceRef}</p></section>)}
            <p>Chỉ quản trị viên được cấp quyền xét vụ mới xem chứng cứ riêng. Bạn có thể theo dõi phản ánh trong Hỗ trợ.</p></>}
          {issue && <p className="uc10-error" role="alert">{issue}</p>}
        </form>}
  </Uc10Modal>
}
