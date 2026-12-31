import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'

export default function Uc10Modal({ title, children, footer, onClose, busy = false, wide = false }) {
  const ref = useRef(null)
  const titleId = useId()
  useEffect(() => {
    const previous = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => { document.body.style.overflow = overflow; previous?.focus() }
  }, [])
  return createPortal(<div className="uc10-backdrop" onMouseDown={e => {
    if (e.target === e.currentTarget && !busy) onClose()
  }}>
    <section className={'uc10-modal' + (wide ? ' uc10-modal--wide' : '')} role="dialog" aria-modal="true"
      aria-labelledby={titleId} ref={ref} tabIndex={-1} onKeyDown={e => {
        if (e.key === 'Escape' && !busy) { e.stopPropagation(); onClose() }
        if (e.key !== 'Tab') return
        const nodes = [...ref.current.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href]')].filter(el => el.getClientRects().length)
        const first = nodes[0], last = nodes.at(-1)
        if (!first) { e.preventDefault(); return }
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }}>
      <header className="uc10-modal__head"><h2 id={titleId}>{title}</h2>
        <button type="button" className="button button--ghost" disabled={busy} onClick={onClose}>Đóng</button></header>
      <div className="uc10-modal__body">{children}</div>
      {footer && <footer className="uc10-modal__foot">{footer}</footer>}
    </section>
  </div>, document.querySelector('dialog.side-drawer[open]') || document.body)
}
