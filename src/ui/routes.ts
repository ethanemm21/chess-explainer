/** The pages of the app, and the address of each one. */
export type Route =
  | { page: 'home' }
  | { page: 'games'; username: string }
  /** `month` is how chess.com files games ("2026/12"), so a link needs only one request. */
  | { page: 'game'; username: string; month: string; id: string }
  /** Practice from that player's own games. */
  | { page: 'own-games'; username: string }
  | { page: 'openings' }
  | { page: 'opening'; slug: string }
  /** Playing an opening from memory. */
  | { page: 'practice'; slug: string }
  /** The game itself is never put in the address. It stays in the tab it was pasted in. */
  | { page: 'pasted' }

export type GameRoute = Extract<Route, { page: 'game' | 'pasted' }>

export function pathOf(route: Route): string {
  switch (route.page) {
    case 'home':
      return '/'
    case 'pasted':
      return '/pasted-game'
    case 'openings':
      return '/openings'
    case 'opening':
      return `/openings/${route.slug}`
    case 'practice':
      return `/openings/${route.slug}/practice`
    case 'games':
      return `/${encodeURIComponent(route.username)}/games`
    case 'own-games':
      return `/${encodeURIComponent(route.username)}/games/practice`
    case 'game':
      return `/${encodeURIComponent(route.username)}/games/${route.month}/${route.id}`
  }
}

/** Anything that isn't one of our addresses leads to the first page. */
export function parseRoute(path: string): Route {
  if (/^\/pasted-game\/?$/.test(path)) return { page: 'pasted' }
  // A player called "openings" is still found at /openings/games.
  const opening = /^\/openings(?:\/([a-z-]+)(\/practice)?)?\/?$/.exec(path)
  if (opening && opening[1] !== 'games') {
    const [, slug, practice] = opening
    if (!slug) return { page: 'openings' }
    return { page: practice ? 'practice' : 'opening', slug }
  }
  const match = /^\/([^/]+)(?:\/games(?:\/(\d{4}\/\d{2})\/(\d+)|\/(practice))?)?\/?$/.exec(path)
  const username = match && decode(match[1]!)
  if (!username) return { page: 'home' }
  const [, , month, id, practice] = match
  if (practice) return { page: 'own-games', username }
  return month && id ? { page: 'game', username, month, id } : { page: 'games', username }
}

function decode(text: string): string | null {
  try {
    return decodeURIComponent(text).trim()
  } catch {
    return null
  }
}
