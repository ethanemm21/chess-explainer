import { useEffect, useState, type MouseEvent } from 'react'
import { loadGame, playerName, type Game } from '../chess/game'
import type { GameSummary } from '../chesscom/games'
import type { Engine } from '../engine/engine'
import { startBrowserEngine } from '../engine/worker'
import { GameLoader, keepPasted } from './GameLoader'
import { GamePicker } from './GamePicker'
import { Review } from './Review'
import { pathOf, type Route } from './routes'
import { useRoute } from './useRoute'

interface Props {
  /** Tests pass a stand-in here. */
  startEngine?: () => Engine
}

interface Opened {
  /** The address the game belongs to. */
  path: string
  game: Game
  side: 'w' | 'b'
}

export function App({ startEngine = startBrowserEngine }: Props) {
  const [route, navigate] = useRoute()
  const [opened, setOpened] = useState<Opened | null>(null)
  // Started with the first game, then kept, so its answers are remembered.
  const [engine, setEngine] = useState<Engine | null>(null)
  const [visit, setVisit] = useState(0)

  const gameRoute = route.page === 'game' || route.page === 'pasted' ? route : null
  const review = gameRoute && opened?.path === pathOf(gameRoute) ? opened : null
  const title = pageTitle(route, review?.game)

  useEffect(() => {
    document.title = title
  }, [title])

  /** Throws PgnError when the text isn't a usable game. */
  function show(to: Route, pgn: string, side: 'w' | 'b') {
    setOpened({ path: pathOf(to), game: loadGame(pgn), side })
    if (!engine) setEngine(startEngine())
  }

  function openPasted(pgn: string) {
    const to: Route = { page: 'pasted' }
    show(to, pgn, 'w')
    keepPasted(pgn)
    navigate(to)
  }

  function openFound(username: string, { month, id, pgn, color }: GameSummary) {
    const to: Route = { page: 'game', username, month, id }
    show(to, pgn, color)
    navigate(to)
  }

  function startOver(event: MouseEvent) {
    // Leave "open in a new tab" to the browser.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    setVisit(visit + 1)
    navigate({ page: 'home' })
  }

  return (
    <>
      <header className="site-header">
        <h1>
          <a href={pathOf({ page: 'home' })} onClick={startOver}>
            <span aria-hidden="true">♞</span> Chess Explainer
          </a>
        </h1>
        {gameRoute && (
          <button
            type="button"
            onClick={() =>
              navigate(
                gameRoute.page === 'game'
                  ? { page: 'games', username: gameRoute.username }
                  : { page: 'home' },
              )
            }
          >
            Pick a game
          </button>
        )}
      </header>
      <main>
        {/* Kept mounted so the game list is still there when you come back. */}
        <div hidden={gameRoute !== null}>
          <GamePicker
            key={visit}
            username={route.page === 'games' ? route.username : null}
            onSearch={(username) => navigate({ page: 'games', username })}
            onOpen={openFound}
            onPaste={openPasted}
          />
        </div>
        {gameRoute && !review && (
          <GameLoader
            key={pathOf(gameRoute)}
            route={gameRoute}
            onFound={(pgn, side) => show(gameRoute, pgn, side)}
          />
        )}
        {review && engine && (
          <Review key={review.path} game={review.game} side={review.side} engine={engine} />
        )}
      </main>
      <footer className="site-footer">
        Uses <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js</a>, licensed under{' '}
        <a href={`${import.meta.env.BASE_URL}engine/STOCKFISH-LICENSE.txt`}>GPL-3.0</a>. Not
        affiliated with chess.com.
      </footer>
    </>
  )
}

function pageTitle(route: Route, game: Game | undefined): string {
  const name = 'Chess Explainer'
  if (route.page === 'games') return `${route.username}'s games - ${name}`
  if (game) return `${playerName(game, 'w')} vs ${playerName(game, 'b')} - ${name}`
  return name
}
