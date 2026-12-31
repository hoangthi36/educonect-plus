import { useEffect, useId, useRef } from 'react'

export default function Drawer({ title, onClose, children, footer }) {
  const ref = useRef(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement
    dialog.showModal()
    return () => { dialog.close(); previous?.focus() }
  }, [])
  return <dialog ref={ref} className="side-drawer" aria-labelledby={id} onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === ref.current) { const rect = ref.current.getBoundingClientRect(); if (event.clientX < rect.left) onClose() } }}>
    <header className="side-drawer__header"><h2 id={id}>{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Đóng">×</button></header>
    <div className="side-drawer__body">{children}</div>
    {footer && <footer className="side-drawer__footer">{footer}</footer>}
  </dialog>
}
