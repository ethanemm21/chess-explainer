import { useEffect, useMemo, useState } from 'react'
import { loadGame } from '../chess/game'
import { sideName } from '../chess/words'
import { EngineError, type Engine } from '../engine/engine'
import type { Opening } from '../openings/catalog'
import type { LineData } from '../openings/data'
import { openLine, replay } from '../openings/lines'
import { loadOpening } from '../openings/load'
import type { Line } from '../review/line'
import { opposite } from '../chess/material'
import { BoardColumn } from './BoardColumn'
import { describeLine, movesOf } from './describeLine'
import { Link } from './Link'
import type { OpenLine } from './MomentPanel'
import { Risk } from './OpeningList'
import type { Route } from './routes'
import { Story } from './Story'
import { useExplorer } from './useExplorer'

interface Props {
  opening: Opening
  engine: Engine
  onNavigate: (to: Route) => void
  /** The game being reviewed, to go back to. */
  game: Route | null
}

export function OpeningPage({ opening, engine, onNavigate, game }: Props) {
  const start = useMemo(() => loadGame(opening.moves), [opening])
  const explorer = useExplorer({
    game: start,
    engine,
    side: opening.side,
    startPly: start.moves.length,
  })
  const [lines, setLines] = useState<LineData[] | null>(null)
  const [ready, setReady] = useState<ReadonlyMap<LineData, Line>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const { view, watching } = explorer

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function prepare() {
      const { lines, searches } = await loadOpening(opening.slug)
      signal.throwIfAborted()
      engine.learn(searches)
      setLines(lines)
      for (const data of lines) {
        const line = await openLine(opening, data, { engine, signal, priority: 'soon' })
        signal.throwIfAborted()
        setReady((now) => new Map(now).set(data, line))
      }
    }
    prepare().catch((problem: unknown) => {
      if (signal.aborted) return
      setError(
        problem instanceof EngineError
          ? problem.message
          : "The lines couldn't be loaded. The site may have just been updated, or you may be offline. Reload the page to try again.",
      )
    })
    return () => controller.abort()
  }, [opening, engine])

  const texts = useMemo(() => new Map(lines?.map((line) => [line, describeLine(line)])), [lines])
  const of = (kind: LineData['kind']) => lines?.filter((line) => line.kind === kind) ?? []
  const mover = (data: LineData) => (data.moves.split(' ').length % 2 === 1 ? 'w' : 'b')
  const list = (items: LineData[]) => (
    <LineList
      opening={opening}
      texts={texts}
      items={items}
      ready={ready}
      current={view?.question ?? null}
      onShow={explorer.showLine}
    />
  )
  const main = of('main')
  const other = of('other')
  const theirs = of('trap').filter((data) => mover(data) !== opening.side)
  const ours = of('trap').filter((data) => mover(data) === opening.side)

  return (
    <article className="opening-page">
      <nav className="crumbs" aria-label="Back">
        {game && (
          <Link to={game} onNavigate={onNavigate}>
            ← Back to your game
          </Link>
        )}
        <Link to={{ page: 'openings' }} onNavigate={onNavigate}>
          {game ? 'All openings' : '← All openings'}
        </Link>
      </nav>
      <header className="opening-header">
        <h2 className="page-title">{opening.name}</h2>
        <p className="opening-tags">
          <span>For {sideName(opening.side)}</span>
          <span>{opening.style}</span>
          <Risk level={opening.risk} />
        </p>
        <p className="opening-goal">{opening.goal}</p>
        <p className="status">Starts with {movesOf(start.moves)}</p>
      </header>
      <div className={watching ? 'review watching' : 'review'}>
        <BoardColumn explorer={explorer} />
        <div className="side-column">
          <Story explorer={explorer} origin="opening" />
          <section className="card about">
            <h3>Your plan</h3>
            <ul>
              {opening.plans.map((plan) => (
                <li key={plan}>{plan}</li>
              ))}
            </ul>
            <h3>Be careful</h3>
            <p>{opening.careful}</p>
            <h3>Good for</h3>
            <p>{opening.suits}</p>
          </section>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!lines && !error && <p className="status">Loading the lines...</p>}
          {main.length > 0 && (
            <section className="card idea">
              <h3>Main lines</h3>
              <p className="status">What strong players play most.</p>
              {list(main)}
            </section>
          )}
          {other.length > 0 && (
            <section className="card idea">
              <h3>Less common lines</h3>
              <p className="status">Other moves you will meet in beginner games.</p>
              {list(other)}
            </section>
          )}
          {theirs.length > 0 && (
            <section className="card idea">
              <h3>Traps you can set</h3>
              <p className="status">
                Mistakes {sideName(opposite(opening.side))} often makes, and how to use them.
              </p>
              {list(theirs)}
            </section>
          )}
          {ours.length > 0 && (
            <section className="card idea">
              <h3>Watch out for these</h3>
              <p className="status">
                Moves that look natural for {sideName(opening.side)}, but lose something.
              </p>
              {list(ours)}
            </section>
          )}
          {lines && theirs.length + ours.length === 0 && (
            <p className="status">
              No common traps found here. Either few beginners play this opening, or their usual
              mistakes don't lose anything straight away.
            </p>
          )}
          <p className="status source">
            How often moves are played comes from Lichess games of November 2026. "Beginners" are
            players rated under 1400 there. Stockfish checked every trap.
          </p>
        </div>
      </div>
    </article>
  )
}

interface LineListProps {
  opening: Opening
  texts: ReadonlyMap<LineData, ReturnType<typeof describeLine>>
  items: LineData[]
  ready: ReadonlyMap<LineData, Line>
  current: string | null
  onShow: (open: OpenLine) => void
}

function LineList({ opening, texts, items, ready, current, onShow }: LineListProps) {
  return (
    <ul>
      {items.map((data) => {
        const line = ready.get(data)
        const { title, detail } = texts.get(data)!
        const prize = data.kind === 'trap' && line?.outcome.prize
        return (
          <li key={data.moves}>
            <button
              type="button"
              className="what-if"
              aria-pressed={current === title}
              disabled={!line}
              onClick={() => line && onShow({ idea: ideaOf(opening, data), question: title, line })}
            >
              {title}
              <small>
                {detail}
                {prize && `. ${prize}.`}
              </small>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function ideaOf(opening: Opening, data: LineData): OpenLine['idea'] {
  const last = replay(data.moves).at(-1)!
  const isTrap = data.kind === 'trap'
  return {
    id: isTrap ? 'trap' : 'opening',
    title: '',
    side: isTrap ? opposite(last.color) : opening.side,
    start: last.before,
    lead: [],
    replies: [],
  }
}
