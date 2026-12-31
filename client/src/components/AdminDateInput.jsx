import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'

export default function AdminDateInput({ value = '', onChange, ...props }) {
  const display = value => /^(\d{4})-(\d{2})-(\d{2})$/.test(value) ? value.split('-').reverse().join('/') : value
  const [text, setText] = useState(display(value))
  const calendar = useRef(null)
  useEffect(() => { setText(display(value)) }, [value])
  function commit(event) {
    const node = event.currentTarget
    if (!text.trim()) { node.setCustomValidity(''); onChange({ target: { value: '' } }); return }
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text)
    const iso = match ? `${match[3]}-${match[2]}-${match[1]}` : ''
    const date = new Date(iso + 'T00:00:00Z')
    if (!match || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) { node.setCustomValidity('Nhập ngày hợp lệ theo dd/mm/yyyy.'); node.reportValidity(); return }
    node.setCustomValidity(''); onChange({ target: { value: iso } })
  }
  return <span className="admin-date-control"><input {...props} type="text" inputMode="numeric" placeholder="dd/mm/yyyy" maxLength={10} value={text} onChange={event => { event.target.setCustomValidity(''); setText(event.target.value) }} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commit(event) } }} />
    <button type="button" aria-label="Chọn ngày" disabled={props.disabled} onClick={() => calendar.current?.showPicker?.()}><Icon name="calendar" size={16} /></button>
    <input ref={calendar} className="admin-date-proxy" type="date" aria-hidden="true" tabIndex={-1} value={value} onChange={event => { setText(display(event.target.value)); onChange({ target: { value: event.target.value } }) }} />
  </span>
}
