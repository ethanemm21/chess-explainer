import { useEffect, useState, type MouseEvent } from 'react'
import { loadGame, playerName, type Game } from '../chess/game'
import type { GameSummary } from '../chesscom/games'
import type { Engine } from '../engine/engine'
import { startBrowserEngine } from '../engine/worker'
import { OPENINGS, type Opening } from '../openings/catalog'
import { GameLoader, keepPasted } from './GameLoader'
import { GamePicker } from './GamePicker'
import { Link } from './Link'
import { OpeningList } from './OpeningList'
import { OpeningPage } from './OpeningPage'
import { OwnGames } from './OwnGames'
import { Review } from './Review'
import { isOwn, pathOf, type GameRoute, type OwnRoute, type Route } from './routes'
import { useRoute } from './useRoute'

interface Props {
  /** Tests pass a stand-in here. */
  startEngine?: () => Engine
}

interface Opened {
  /** The page the game belongs to. */
  route: GameRoute
  game: Game
  side: 'w' | 'b'
  /** Where the game was opened, when that wasn't the list of games. */
  back: Back | null
}

interface Back {
  label: string
  to: Route
}

export function App({ startEngine = startBrowserEngine }: Props) {
  const [route, navigate] = useRoute()
  const [opened, setOpened] = useState<Opened | null>(null)
  // Started with the first game, then kept, so its answers are remembered.
  const [engine, setEngine] = useState<Engine | null>(null)
  const [visit, setVisit] = useState(0)
  /** Kept behind other pages, so Back finds the same exercise. */
  const [lastOwn, setLastOwn] = useState<OwnRoute | null>(null)

  const gameRoute = route.page === 'game' || route.page === 'pasted' ? route : null
  const slug = route.page === 'opening' || route.page === 'practice' ? route.slug : null
  const atOpenings = route.page === 'openings' || slug !== null
  const opening = OPENINGS.find((opening) => opening.slug === slug)
  // The review stays open behind the openings, so Back returns to the same place in it.
  const isOpen = opened && (atOpenings || (gameRoute && pathOf(opened.route) === pathOf(gameRoute)))
  const review = isOpen ? opened : null
  const atOwn = isOwn(route)
  const own = atOwn ? route : lastOwn
  const title = pageTitle(route, review?.game, opening)

  useEffect(() => {
    if ((opening || atOwn) && !engine) setEngine(startEngine())
  }, [opening, atOwn, engine])

  useEffect(() => {
    if (isOwn(route)) setLastOwn(route)
  }, [route])

  useEffect(() => {
    document.title = title
  }, [title])

  /** Throws PgnError when the text isn't a usable game. */
  function show(to: GameRoute, pgn: string, side: 'w' | 'b', back: Back | null = null) {
    setOpened({ route: to, game: loadGame(pgn), side, back })
    if (!engine) setEngine(startEngine())
  }

  function openPasted(pgn: string) {
    const to: GameRoute = { page: 'pasted' }
    show(to, pgn, 'w')
    keepPasted(pgn)
    navigate(to)
  }

  function openFound(username: string, { month, id, pgn, color }: GameSummary, back?: Back) {
    const to: GameRoute = { page: 'game', username, month, id }
    show(to, pgn, color, back)
    navigate(to)
  }

  function startOver(event: MouseEvent) {
    // Leave "open in a new tab" to the browser.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    setVisit(visit + 1)
    setLastOwn(null)
    navigate({ page: 'home' })
  }

  return (
    <>
      <header className="site-header">
        <h1>
          <a href={pathOf({ page: 'home' })} onClick={startOver}>
            <span aria-hidden="true">♞</span> <span className="site-name">Chess Explainer</span>
          </a>
        </h1>
        <nav className="site-nav" aria-label="Site">
          {!atOpenings && (
            <Link to={{ page: 'openings' }} onNavigate={navigate} className="button-link">
              Openings
            </Link>
          )}
          {atOpenings && !review && (
            <Link to={{ page: 'home' }} onNavigate={navigate} className="button-link">
              Review a game
            </Link>
          )}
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
        </nav>
      </header>
      <main>
        {/* Kept mounted so the game list is still there when you come back. */}
        <div hidden={gameRoute !== null || atOpenings || atOwn}>
          <GamePicker
            key={visit}
            username={route.page === 'games' ? route.username : null}
            onSearch={(username) => navigate({ page: 'games', username })}
            onOpen={openFound}
            onPaste={openPasted}
            onNavigate={navigate}
          />
        </div>
        {own && (
          <div hidden={!atOwn}>
            <OwnGames
              key={own.username}
              route={own}
              active={atOwn}
              engine={engine}
              onReview={(game, back) => openFound(own.username, game, back)}
              onNavigate={navigate}
            />
          </div>
        )}
        {gameRoute && review?.back && (
          <nav className="crumbs" aria-label="Back">
            <Link to={review.back.to} onNavigate={navigate}>
              ← {review.back.label}
            </Link>
          </nav>
        )}
        {gameRoute && !review && (
          <GameLoader
            key={pathOf(gameRoute)}
            route={gameRoute}
            onFound={(pgn, side) => show(gameRoute, pgn, side)}
          />
        )}
        {review && engine && (
          <Review
            key={pathOf(review.route)}
            game={review.game}
            side={review.side}
            engine={engine}
            active={gameRoute !== null}
            onNavigate={navigate}
          />
        )}
        {atOpenings && !opening && <OpeningList onNavigate={navigate} />}
        {opening && engine && (
          <OpeningPage
            key={opening.slug}
            opening={opening}
            practicing={route.page === 'practice'}
            engine={engine}
            onNavigate={navigate}
            game={review?.route ?? null}
          />
        )}
      </main>
      <footer className="site-footer">
        Uses <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js</a>, licensed under{' '}
        <a href={`${import.meta.env.BASE_URL}engine/STOCKFISH-LICENSE.txt`}>GPL-3.0</a>. Opening
        names and statistics come from the{' '}
        <a href="https://database.lichess.org">Lichess open database</a>. Not affiliated with
        chess.com or Lichess.
      </footer>
    </>
  )
}

function pageTitle(route: Route, game: Game | undefined, opening: Opening | undefined): string {
  const name = 'Chess Explainer'
  if (opening) {
    return `${route.page === 'practice' ? 'Practice: ' : ''}${opening.name} - ${name}`
  }
  if (route.page === 'openings' || route.page === 'opening' || route.page === 'practice')
    return `Openings - ${name}`
  if (isOwn(route)) return `${route.username}'s openings - ${name}`
  if (route.page === 'games') return `${route.username}'s games - ${name}`
  if (game) return `${playerName(game, 'w')} vs ${playerName(game, 'b')} - ${name}`
  return name
}
