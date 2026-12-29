import { useEffect, useMemo, useState } from 'react'
import { parseRoute, pathOf, type Route } from './routes'

/** The page in the address bar, and a way to go to another one without reloading. */
export function useRoute(): [Route, (to: Route) => void] {
  const [path, setPath] = useState(() => window.location.pathname)
  const route = useMemo(() => parseRoute(path), [path])

  useEffect(() => {
    const onBackOrForward = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onBackOrForward)
    return () => window.removeEventListener('popstate', onBackOrForward)
  }, [])

  // Tidy addresses that were typed by hand, such as "/someone" or a page that doesn't exist.
  useEffect(() => {
    if (window.location.pathname !== pathOf(route)) {
      window.history.replaceState(null, '', pathOf(route))
    }
  }, [route])

  function navigate(to: Route) {
    const next = pathOf(to)
    if (next !== window.location.pathname) window.history.pushState(null, '', next)
    setPath(next)
    window.scrollTo(0, 0)
  }

  return [route, navigate]
}
