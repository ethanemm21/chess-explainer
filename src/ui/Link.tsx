import type { MouseEvent, ReactNode } from 'react'
import { pathOf, type Route } from './routes'

interface Props {
  to: Route
  onNavigate: (to: Route) => void
  className?: string
  children: ReactNode
}

/** A real link, so it can be copied or opened in a new tab, that doesn't reload the page. */
export function Link({ to, onNavigate, className, children }: Props) {
  function follow(event: MouseEvent) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onNavigate(to)
  }
  return (
    <a href={pathOf(to)} className={className} onClick={follow}>
      {children}
    </a>
  )
}
