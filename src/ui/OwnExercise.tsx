import { useEffect, useState } from 'react'
import { moveName } from '../chess/game'
import type { GameSummary } from '../chesscom/games'
import { EngineError, type Engine } from '../engine/engine'
import type { Drill } from '../openings/practice'
import {
  aboutBook,
  betterMoves,
  drillFor,
  lookBack,
  theirMove,
  type BetterMove,
  type Lookback,
  type Spot,
} from '../practice/ownGames'
import { Link } from './Link'
import { dateFormat } from './OwnOpening'
import { PracticeBoard } from './PracticeBoard'
import { PracticeStory } from './PracticeStory'
import type { Route } from './routes'
import { usePractice } from './usePractice'

interface Props {
  username: string
  slug: string
  /** The name of the opening. */
  name: string
  spot: Spot
  mix: boolean
  engine: Engine
  onPracticed: (id: string) => void
  onNext: (() => void) | null
  onMix: () => void
  onReview: (game: GameSummary) => void
  onNavigate: (to: Route) => void
}

/** One position from someone's games, played out against Stockfish. */
export function OwnExercise(props: Props) {
  const { username, slug, name, spot, mix, engine, onNext, onMix, onNavigate } = props
  const [drill, setDrill] = useState<Drill>()
  const [lookback, setLookback] = useState<Lookback | null>(null)
  const [better, setBetter] = useState<readonly BetterMove[]>([])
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
      const steps = drill.line.steps.slice(0, drill.start + 1)
      const context = { engine, signal, priority: 'now' as const }
      setBetter([])
      const found = await lookBack(spot, steps, clean, context)
      signal.throwIfAborted()
      setLookback(found)
      await betterMoves(steps, context, (move) => setBetter((now) => [...now, move]))
    })
  }, [engine, spot, drill, over, clean])

  const { finds } = spot
  const { played } = finds[0]
  const position = `After ${moveName(theirMove(spot))}`
  const title = mix ? 'Mix' : position
  const about = (
    <>
      {better.length > 0 && (
        <div className="own-better">
          <h3>{better.length === 1 ? 'The best move here' : 'Good moves here, best first'}</h3>
          <ul>
            {better.map(({ move, score, line }) => (
              <li key={move.san}>
                <button
                  type="button"
                  className="what-if"
                  onClick={() => practice.showLine(`What happens after ${moveName(move)}`, line)}
                >
                  {moveName(move)} <small>Stockfish scores it {score}. Show me</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="own-game">
        <h3>In your {finds.length > 1 ? 'latest ' : ''}game</h3>
        {lookback ? (
          <>
            <p>{lookback.theirs}</p>
            <p>
              You played {moveName(played)}. {lookback.verdict}
            </p>
            <button
              type="button"
              className="what-if"
              onClick={() =>
                practice.showLine(`What happens after ${moveName(played)}`, lookback.line)
              }
            >
              What happens after {moveName(played)} <small>{lookback.line.outcome.text}</small>
            </button>
          </>
        ) : (
          !error && <p className="status">Asking Stockfish...</p>
        )}
        <ul className="own-links">
          {finds.map(({ own: { summary } }) => (
            <li key={summary.id}>
              <Link
                to={{ page: 'game', username, month: summary.month, id: summary.id }}
                onNavigate={() => props.onReview(summary)}
              >
                Review the game vs {summary.opponent}, {dateFormat.format(summary.endedAt)}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  )

  return (
    <article className="opening-page practice-page">
      <nav className="crumbs" aria-label="Back">
        <Link to={{ page: 'own-opening', username, slug }} onNavigate={onNavigate}>
          <span>
            ← Back<span className="wide-only"> to your games</span>
          </span>
        </Link>
        <h2 className="page-title">{name}</h2>
      </nav>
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
              ending={position}
              note={aboutBook(spot)}
              playedBefore={finds.map(({ played }) => played.san)}
              about={about}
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
        </div>
      </div>
    </article>
  )
}
