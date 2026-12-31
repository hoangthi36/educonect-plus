import { Children, cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon, { iconForAction } from './Icon.jsx'

function flatten(children) {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement(child)) return []
    if (child.type === 'div' || typeof child.type === 'symbol') return flatten(child.props.children)
    return [child]
  })
}

/** Generic actions only. Callers own permissions, mutations and confirmation dialogs. */
export default function ActionMenu({ actions, children, label = 'Thao tác', trigger, align = 'end', disabled = false }) {
  const id = useId()
  const anchor = useRef(null)
  const menu = useRef(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0 })
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const items = actions ? actions.filter(item => item && item.visible !== false) : null
  const nodes = children ? flatten(children) : []
  const close = (restore = true) => { setOpen(false); if (restore) anchor.current?.focus() }
  useEffect(() => {
    const other = event => { if (event.detail !== id) setOpen(false) }
    window.addEventListener('edu:action-menu', other)
    return () => window.removeEventListener('edu:action-menu', other)
  }, [id])
  useLayoutEffect(() => {
    if (!open) return undefined
    const place = () => {
      const rect = anchor.current.getBoundingClientRect()
      const box = menu.current.getBoundingClientRect()
      const left = align === 'start' ? rect.left : rect.right - box.width
      const top = rect.bottom + box.height + 8 > window.innerHeight ? Math.max(8, rect.top - box.height - 4) : rect.bottom + 4
      setPosition({ top, left: Math.max(8, Math.min(left, window.innerWidth - box.width - 8)) })
    }
    place()
    menu.current.querySelector('[role="menuitem"]:not(:disabled)')?.focus()
    const outside = event => { if (!anchor.current.contains(event.target) && !menu.current?.contains(event.target)) close() }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open, align])
  if (!(items?.length || nodes.length)) return null
  async function select(event, callback) {
    event.stopPropagation()
    close()
    setError(''); setRunning(true)
    try { await callback?.(event) } catch (issue) { setError(issue.message || 'Không thể thực hiện. Vui lòng thử lại.') }
    finally { setRunning(false) }
  }
  function keyboard(event) {
    if (event.key === 'Escape') { event.preventDefault(); close(); return }
    if (event.key === 'Tab') { close(false); return }
    const list = [...menu.current.querySelectorAll('[role="menuitem"]:not(:disabled)')]
    const index = list.indexOf(document.activeElement)
    const next = event.key === 'ArrowDown' ? (index + 1) % list.length : event.key === 'ArrowUp' ? (index - 1 + list.length) % list.length : event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : -1
    if (next >= 0) { event.preventDefault(); list[next]?.focus() }
  }
  return <span className="action-menu" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <button ref={anchor} type="button" className={trigger ? 'account-menu-trigger' : 'action-menu__trigger'} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled || running}
      onKeyDown={event => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); window.dispatchEvent(new CustomEvent('edu:action-menu', { detail: id })); setOpen(true) } }}
      onClick={() => { window.dispatchEvent(new CustomEvent('edu:action-menu', { detail: id })); setOpen(!open) }}>{running ? <span role="status">…</span> : trigger || <span aria-hidden="true">•••</span>}</button>
    {open && createPortal(<div ref={menu} id={id} role="menu" aria-label={label} className="action-menu__popup" style={position} onClick={event => event.stopPropagation()} onKeyDown={keyboard}>
      {items ? items.map((item, index) => <button key={item.key || item.label || index} type="button" role="menuitem" className={`action-menu__item${item.danger ? ' is-danger' : ''}${item.divider ? ' has-divider' : ''}`} disabled={item.disabled || item.loading} onClick={event => select(event, item.onClick)}>
        <span className="action-menu__icon" aria-hidden="true">{item.icon || <Icon name={iconForAction(item.label)} size={16} />}</span>{item.label}</button>)
        : nodes.map((node, index) => cloneElement(node, { key: node.key || index, role: 'menuitem', className: 'action-menu__item' + (/danger/.test(node.props.className || '') ? ' is-danger has-divider' : ''), onClick: event => select(event, node.props.onClick) }, <><span className="action-menu__icon" aria-hidden="true"><Icon name={iconForAction(typeof node.props.children === 'string' ? node.props.children : '')} size={16} /></span>{node.props.children}</>))}
    </div>, anchor.current?.closest('dialog[open]') || document.body)}
    {error && <span role="alert" className="field-error">{error}</span>}
  </span>
}
