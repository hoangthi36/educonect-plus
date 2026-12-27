import { useEffect, useRef, useState } from 'react'

export default function FilePicker({ name = 'file', accept = '.pdf,.jpg,.jpeg,.png', disabled = false, onChange }) {
  const input = useRef(null)
  const [filename, setFilename] = useState('')
  useEffect(() => {
    const form = input.current?.form
    const reset = () => setFilename('')
    form?.addEventListener('reset', reset)
    return () => form?.removeEventListener('reset', reset)
  }, [])
  return <span className="uc10-file-picker"><input ref={input} type="file" name={name} accept={accept} hidden disabled={disabled}
    onChange={e => { setFilename(e.target.files[0]?.name || ''); onChange?.(e) }} />
    <button type="button" className="button button--outline" disabled={disabled} onClick={() => input.current.click()}>Chọn tệp</button>
    <span>{filename || 'Chưa chọn tệp'}</span></span>
}
