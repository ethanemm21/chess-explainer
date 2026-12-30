import { useEffect, useState, type ReactNode } from 'react'
import { moveName } from '../chess/game'
import type { GameSummary } from '../chesscom/games'
import { EngineError, type Engine } from '../engine/engine'
import { draw, following, type Drill } from '../openings/practice'
import { loadOpening } from '../openings/load'
import { markPosition, practicedPositions } from '../openings/progress'
import {
  byOpening,
  drillFor,
  lookBack,
  nameOf,
  theirMove,
  type Lookback,
  type Spot,
} from '../practice/ownGames'
import { Link } from './Link'
import { PracticeBoard } from './PracticeBoard'
import { PracticeStory } from './PracticeStory'
import type { Route } from './routes'
import { useOwnGames } from './useOwnGames'
import { usePractice } from './usePractice'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
/** More than this makes the list hard to read. The rest is one click away. */
const FIRST_SHOWN = 12

interface Props {
  username: string
  engine: Engine | null
  /** Off while another page is in front. */
  active: boolean
  onReview: (game: GameSummary) => void
  onNavigate: (to: Route) => void
}

interface Chosen {
  spot: Spot
  mix: boolean
  /** Makes every exercise a new one, also when a mix draws the same position again. */
  turn: number
}

/** Practice from someone's own games: positions where their own move gave a lot away. */
export function OwnGamesPage({ username, engine, active, onReview, onNavigate }: Props) {
  const search = useOwnGames(username, engine, active)
  const { spots } = search
  const [practiced, setPracticed] = useState(practicedPositions)
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const [showAll, setShowAll] = useState(false)

  const isDone = ({ id }: Spot) => practiced.has(id)
  const start = (spot: Spot | undefined, mix = false) => {
    if (!spot) return
    setChosen({ spot, mix, turn: (chosen?.turn ?? 0) + 1 })
  }
  const mix = () => start(draw(spots, chosen?.spot.id ?? null), true)
  // Positions are grouped again when more games come in, so go by the position.
  const current = spots.find(({ id }) => id === chosen?.spot.id)
  const next = following(spots, current, isDone)

  function remember(id: string) {
    markPosition(id)
    setPracticed((now) => new Set(now).add(id))
  }

  const shown = showAll ? spots : spots.slice(0, FIRST_SHOWN)
  const list = (
    <section className="card idea" aria-label="Positions to practice">
      <h3>Positions from your games</h3>
      <p className="status" role="status">
        {describeSearch(search)}
      </p>
      {search.error && (
        <>
          <p className="error" role="alert">
            {search.error}
          </p>
          <button type="button" onClick={search.tryAgain}>
            Try again
          </button>
        </>
      )}
      {spots.length > 0 && (
        <button type="button" className="what-if" aria-pressed={!!chosen?.mix} onClick={mix}>
          Mix
          <small>A position at random</small>
        </button>
      )}
      {byOpening(shown).map(({ title, spots }) => (
        <div key={title} className="own-group">
          <h4>{title}</h4>
          <ul>
            {spots.map((spot) => (
              <li key={spot.id}>
                <button
                  type="button"
                  className="what-if"
                  aria-pressed={!chosen?.mix && spot === current}
                  onClick={() => start(spot)}
                >
                  {titleOf(spot)} <small>{describeGames(spot)}</small>{' '}
                  {isDone(spot) && <small className="practiced">✓ Practiced</small>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {shown.length < spots.length && (
        <button type="button" onClick={() => setShowAll(true)}>
          Show all {spots.length}
        </button>
      )}
      {search.older && !search.busy && !search.error && (
        <button type="button" onClick={search.lookFurther}>
          Look at older games
        </button>
      )}
    </section>
  )

  return (
    <article className="opening-page practice-page">
      <nav className="crumbs" aria-label="Back">
        <Link to={{ page: 'games', username }} onNavigate={onNavigate}>
          <span>
            ← Back<span className="wide-only"> to the games</span>
          </span>
        </Link>
        <h2 className="page-title">Practice from your games</h2>
      </nav>
      {chosen && engine ? (
        <Exercise
          key={chosen.turn}
          username={username}
          spot={chosen.spot}
          mix={chosen.mix}
          engine={engine}
          onPracticed={remember}
          onNext={next && next !== current ? () => start(next) : null}
          onMix={mix}
          onReview={onReview}
          onNavigate={onNavigate}
        >
          {list}
        </Exercise>
      ) : (
        <>
          <p className="own-intro">
            These are moments from the first 12 moves of your games where you had a much better
            move. Pick one and try to find it.
          </p>
          {list}
        </>
      )}
    </article>
  )
}

const count = (number: number, thing: string) => `${number} ${thing}${number === 1 ? '' : 's'}`

function describeSearch(search: ReturnType<typeof useOwnGames>): string {
  const { spots, checked, games, bullet, busy, error } = search
  if (busy && games === 0) return 'Getting games from chess.com...'
  if (busy) return `Stockfish is checking your games: ${checked} of ${games} done.`
  if (error) return ''
  if (games === 0) {
    return bullet > 0
      ? 'Only bullet games found. They are left out, because mistakes there are mostly about time.'
      : 'No games found to look at.'
  }
  const left = bullet > 0 ? ' Bullet games are left out.' : ''
  if (spots.length === 0) {
    return `No big mistakes in the first 12 moves of ${count(games, 'game')}. Well played!${left}`
  }
  return `Found in ${count(games, 'game')}. A position is practiced once you play it without a mistake or a hint.${left}`
}

const titleOf = (spot: Spot) => `After ${moveName(theirMove(spot))}`

function describeGames({ finds }: Spot): string {
  const date = dateFormat.format(finds[0].summary.endedAt)
  return finds.length === 1 ? date : `In ${finds.length} of your games, last on ${date}`
}

interface ExerciseProps {
  username: string
  spot: Spot
  mix: boolean
  engine: Engine
  onPracticed: (id: string) => void
  onNext: (() => void) | null
  onMix: () => void
  onReview: (game: GameSummary) => void
  onNavigate: (to: Route) => void
  /** The list, shown below. */
  children: ReactNode
}

/** One position from someone's games, played out against Stockfish. */
function Exercise(props: ExerciseProps) {
  const { username, spot, mix, engine, onNext, onMix, onNavigate, children } = props
  const [drill, setDrill] = useState<Drill>()
  const [lookback, setLookback] = useState<Lookback | null>(null)
  const [error, setError] = useState<string | null>(null)
  const practice = usePractice({ engine, first: drill, onPracticed: props.onPracticed })
  const { round, over } = practice
  const clean = round?.slips.size === 0

  /** Runs until the exercise is left. */
  function ask(work: (signal: AbortSignal) => Promise<void>) {
    const controller = new AbortController()
    work(controller.signal).catch((problem: unknown) => {
      if (controller.signal.aborted) return
      if (!(problem instanceof EngineError)) throw problem
      setError(problem.message)
    })
    return () => controller.abort()
  }

  useEffect(
    () =>
      ask(async (signal) => {
        const drill = await drillFor(spot, { engine, signal, priority: 'now' })
        signal.throwIfAborted()
        setDrill(drill)
      }),
    [engine, spot],
  )

  useEffect(() => {
    if (!over || !drill) return
    return ask(async (signal) => {
      const { opening } = spot.finds[0]
      // Without the file, only the sentence about leaving our lines is missing.
      const lines = opening
        ? await loadOpening(opening.slug).then(
            ({ lines }) => lines,
            () => [],
          )
        : []
      const steps = drill.line.steps.slice(0, drill.start + 1)
      const context = { engine, signal, priority: 'now' as const }
      const found = await lookBack(spot, steps, lines, clean, context)
      signal.throwIfAborted()
      setLookback(found)
    })
  }, [engine, spot, drill, over, clean])

  const { opening, played } = spot.finds[0]
  const title = mix ? 'Mix' : titleOf(spot)
  return (
    <div className="review watching">
      <PracticeBoard practice={practice} side={spot.side} before={theirMove(spot).before} />
      <div className="side-column">
        {!round && !error && (
          <section className="card story" aria-label="Practice">
            <h2>{title}</h2>
            <p className="status">Getting the position ready...</p>
          </section>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {round && (
          <PracticeStory
            practice={practice}
            title={title}
            ending={titleOf(spot)}
            playedBefore={spot.finds.map(({ played }) => played.san)}
            about={
              <div className="card own-game">
                <h3>In your {spot.finds.length > 1 ? 'latest ' : ''}game</h3>
                {lookback ? (
                  <>
                    <p>{lookback.theirs}</p>
                    <p>
                      You played {moveName(played)}. {lookback.verdict}
                    </p>
                    <p>With best play after that: {lookback.line.outcome.text}</p>
                  </>
                ) : (
                  !error && <p className="status">Asking Stockfish...</p>
                )}
                <ul className="own-links">
                  {spot.finds.map(({ summary }) => (
                    <li key={summary.id}>
                      <Link
                        to={{ page: 'game', username, month: summary.month, id: summary.id }}
                        onNavigate={() => props.onReview(summary)}
                      >
                        Review the game vs {summary.opponent}, {dateFormat.format(summary.endedAt)}
                      </Link>
                    </li>
                  ))}
                  {opening && (
                    <li>
                      <Link to={{ page: 'opening', slug: opening.slug }} onNavigate={onNavigate}>
                        Learn the {nameOf(spot)}
                      </Link>
                    </li>
                  )}
                </ul>
              </div>
            }
          >
            {!mix && onNext && (
              <button type="button" onClick={onNext}>
                Next position
              </button>
            )}
            <button type="button" onClick={onMix}>
              {mix ? 'Another one' : 'Mix'}
            </button>
          </PracticeStory>
        )}
        {children}
      </div>
    </div>
  )
}
