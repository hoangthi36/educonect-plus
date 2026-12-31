import { useId, useLayoutEffect, useRef, useState } from 'react'

export default function ExpandableText({ children, lines = 3, className = '' }) {
  const id = useId()
  const ref = useRef(null)
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return undefined
    const measure = () => { if (!expanded) setOverflows(node.scrollHeight > node.clientHeight + 1) }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    measure()
    return () => observer.disconnect()
  }, [children, expanded])
  if (!children) return null
  return <div className={`expandable-text ${className}`}>
    <p id={id} ref={ref} className={expanded ? '' : 'expandable-text__clamp'} style={{ '--text-lines': lines }}>{children}</p>
    {(overflows || expanded) && <button type="button" className="text-link" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>{expanded ? 'Thu gọn' : 'Xem thêm'}</button>}
  </div>
}
