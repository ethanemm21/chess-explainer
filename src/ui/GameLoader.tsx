import { useEffect, useState } from 'react'
import { PgnError } from '../chess/game'
import { findGame, LookupError } from '../chesscom/client'
import type { GameRoute } from './routes'

const PASTED = 'chess-explainer.pasted'
const NOT_HERE =
  "Pasted games are only kept in the tab they were pasted in, so this link can't open one. Paste the PGN again."

/** Remembers a pasted game until the tab is closed, so the page can be refreshed. */
export function keepPasted(pgn: string) {
  try {
    sessionStorage.setItem(PASTED, pgn)
  } catch {
    // Storage can be switched off. Then a refresh just asks for the game again.
  }
}

function pasted(): string | null {
  try {
    return sessionStorage.getItem(PASTED)
  } catch {
    return null
  }
}

interface Props {
  route: GameRoute
  /** Throws PgnError when the text isn't a usable game. */
  onFound: (pgn: string, side: 'w' | 'b') => void
}

/** Gets the game an address points to, after a refresh or when a link is opened. */
export function GameLoader({ route, onFound }: Props) {
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        const found =
          route.page === 'game'
            ? await findGame(route.username, route.month, route.id, signal)
            : await Promise.resolve({ pgn: pasted(), color: 'w' as const })
        if (signal.aborted) return
        if (found.pgn === null) setError(NOT_HERE)
        else onFound(found.pgn, found.color)
      } catch (problem) {
        if (signal.aborted) return
        if (!(problem instanceof LookupError || problem instanceof PgnError)) throw problem
        setError(problem.message)
      }
    }
    void load()
    return () => controller.abort()
    // onFound changes on every render, but the game only depends on the address.
  }, [route])

  return error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : (
    <p className="status" role="status">
      Getting the game...
    </p>
  )
}
