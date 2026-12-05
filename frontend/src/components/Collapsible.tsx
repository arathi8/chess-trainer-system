import type { ReactNode } from 'react'
import { ChevronDown } from './icons'

interface CollapsibleProps {
  title: ReactNode
  // Shown beside the title (e.g. how many items are inside).
  count?: number
  open?: boolean
  className?: string
  children: ReactNode
}

// A part of a screen that opens and closes: the report's sections, a move's explanation, the profile's saved
// games. A native <details>, so the keyboard and screen readers handle it; it keeps its state while on screen.
export default function Collapsible({ title, count, open = false, className, children }: CollapsibleProps) {
  return (
    <details className={`collapsible${className ? ` ${className}` : ''}`} open={open}>
      <summary>
        <span>{title}</span>
        {count !== undefined && <small>{count}</small>}
        <ChevronDown />
      </summary>
      <div className="collapsible-body">{children}</div>
    </details>
  )
}
