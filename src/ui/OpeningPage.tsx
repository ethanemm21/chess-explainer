import { useEffect, useMemo, useState } from 'react'
import { loadGame } from '../chess/game'
import { sideName } from '../chess/words'
import { EngineError, type Engine } from '../engine/engine'
import type { Opening } from '../openings/catalog'
import type { LineData } from '../openings/data'
import type { Crossroads } from '../openings/deviation'
import { openLine, replay } from '../openings/lines'
import { rememberedLevel, rememberLevel, type Replies } from '../openings/levels'
import { loadOffSearches, loadOpening } from '../openings/load'
import { linesToPractice, makeDrill } from '../openings/practice'
import { markPracticed, practicedAmong } from '../openings/progress'
import type { Line } from '../review/line'
import { opposite } from '../chess/material'
import { BoardColumn } from './BoardColumn'
import { describeLine, movesOf } from './describeLine'
import { LevelChoice } from './LevelChoice'
import { Link } from './Link'
import type { OpenLine } from './MomentPanel'
import { byMainLine, OffGroups } from './OffGroups'
import { Risk } from './OpeningList'
import { PracticePage } from './PracticePage'
import type { Route } from './routes'
import { Story } from './Story'
import { useExplorer } from './useExplorer'
import { rememberedUsername } from './username'
import { WhatIf } from './WhatIf'

interface Props {
  opening: Opening
  /** Playing it from memory, instead of reading about it. */
  practicing: boolean
  engine: Engine
  onNavigate: (to: Route) => void
  /** The game being reviewed, to go back to. */
  game: Route | null
}

export function OpeningPage({ opening, practicing, engine, onNavigate, game }: Props) {
  /** Where someone wants to play something else for the other side. */
  const [asking, setAsking] = useState<Crossroads | null>(null)
  const start = useMemo(() => loadGame(opening.moves), [opening])
  const explorer = useExplorer({
    game: start,
    engine,
    side: opening.side,
    startPly: start.moves.length,
    active: !practicing && !asking,
  })
  const [lines, setLines] = useState<LineData[] | null>(null)
  const [replies, setReplies] = useState<Replies>({})
  const [level, setLevel] = useState(rememberedLevel)
  /** Someone looked at the moves that leave the main lines. */
  const [offOpened, setOffOpened] = useState(false)
  const [ready, setReady] = useState<ReadonlyMap<LineData, Line>>(new Map())
  const [error, setError] = useState<string | null>(null)
  /** The line to practice first, when someone chose one here. */
  const [chosen, setChosen] = useState<LineData | null>(null)
  const [practiced, setPracticed] = useState<ReadonlySet<string>>(new Set())
  const { view, watching } = explorer

  /** Gets lines ready one after another, until the page is left. */
  function prepare(find: () => Promise<LineData[]>) {
    const controller = new AbortController()
    const { signal } = controller
    async function work() {
      const found = await find()
      signal.throwIfAborted()
      for (const data of found) {
        const line = await openLine(opening, data, { engine, signal, priority: 'soon' })
        signal.throwIfAborted()
        setReady((now) => new Map(now).set(data, line))
      }
    }
    work().catch((problem: unknown) => {
      if (signal.aborted) return
      setError(
        problem instanceof EngineError
          ? problem.message
          : "The lines couldn't be loaded. The site may have just been updated, or you may be offline. Reload the page to try again.",
      )
    })
    return () => controller.abort()
  }

  useEffect(
    () =>
      prepare(async () => {
        const { lines, replies, searches } = await loadOpening(opening.slug)
        engine.learn(searches)
        setLines(lines)
        setReplies(replies)
        setPracticed(practicedAmong(opening.slug, idsOf(linesToPractice(opening, lines))))
        return lines.filter(({ kind }) => kind !== 'off')
      }),
    [opening, engine],
  )

  // There are many of these, so they wait until someone wants them.
  const wantsOff = lines !== null && (practicing || offOpened)
  useEffect(() => {
    if (!wantsOff) return
    return prepare(async () => {
      engine.learn(await loadOffSearches(opening.slug))
      return lines.filter(({ kind }) => kind === 'off')
    })
  }, [opening, engine, wantsOff])

  const texts = useMemo(
    () => new Map(lines?.map((line) => [line, describeLine(line, level)])),
    [lines, level],
  )
  const toPractice = useMemo(() => linesToPractice(opening, lines ?? []), [opening, lines])
  const drills = useMemo(
    () =>
      new Map(
        toPractice.flatMap((data) => {
          const line = ready.get(data)
          return line ? [[data, makeDrill(opening, data, line)] as const] : []
        }),
      ),
    [opening, toPractice, ready],
  )
  const shown = toPractice.find((data) => view && ready.get(data) === view.line)

  function chooseLevel(level: number) {
    setLevel(level)
    rememberLevel(level)
  }

  function practice(data: LineData | null) {
    setChosen(data)
    onNavigate({ page: 'practice', slug: opening.slug })
  }

  function remember(id: string) {
    markPracticed(opening.slug, id, idsOf(toPractice))
    // Not read back, so the ticks also work for this visit when storage is switched off.
    setPracticed((now) => new Set(now).add(id))
  }

  const of = (kind: LineData['kind']) => lines?.filter((line) => line.kind === kind) ?? []
  const mover = (data: LineData) => (data.moves.split(' ').length % 2 === 1 ? 'w' : 'b')
  const list = (items: LineData[]) => (
    <LineList
      opening={opening}
      texts={texts}
      items={items}
      ready={ready}
      current={view?.line ?? null}
      onShow={explorer.showLine}
    />
  )
  const main = of('main')
  const other = of('other')
  const off = of('off')
  const them = sideName(opposite(opening.side))
  const theirs = of('trap').filter((data) => mover(data) !== opening.side)
  const ours = of('trap').filter((data) => mover(data) === opening.side)

  const username = rememberedUsername()
  const problem = error && (
    <p className="error" role="alert">
      {error}
    </p>
  )

  return (
    <>
      {practicing && (
        <PracticePage
          opening={opening}
          engine={engine}
          lines={toPractice}
          texts={texts}
          drills={drills}
          first={chosen}
          practiced={practiced}
          problem={problem}
          replies={replies}
          level={level}
          onLevel={chooseLevel}
          onPracticed={remember}
          onNavigate={onNavigate}
        />
      )}
      {asking && !practicing && (
        <WhatIf
          name={opening.name}
          side={opening.side}
          crossroads={asking}
          replies={replies}
          level={level}
          engine={engine}
          onLeave={() => setAsking(null)}
        />
      )}
      <article className="opening-page" hidden={practicing || asking !== null}>
        <nav className="crumbs" aria-label="Back">
          {game && (
            <Link to={game} onNavigate={onNavigate}>
              ← Back to your game
            </Link>
          )}
          <Link to={{ page: 'openings' }} onNavigate={onNavigate}>
            {game ? 'All openings' : '← All openings'}
          </Link>
          {username && (
            <Link
              to={{ page: 'own-opening', username, slug: opening.slug }}
              onNavigate={onNavigate}
            >
              Your games with it
            </Link>
          )}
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
          <p className="practice-link">
            <button type="button" className="show-better" onClick={() => practice(null)}>
              Practice this opening
            </button>
            {practiced.size > 0 && (
              <span className="practiced">
                {practiced.size} of {toPractice.length} practiced
              </span>
            )}
          </p>
        </header>
        <div className={watching ? 'review watching' : 'review'}>
          <BoardColumn explorer={explorer} />
          <div className="side-column">
            <Story
              explorer={explorer}
              origin="opening"
              onPractice={shown && (() => practice(shown))}
              onWhatIf={setAsking}
            />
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
            {problem}
            {!lines && !error && <p className="status">Loading the lines...</p>}
            {lines && (
              <LevelChoice
                before="Show what players rated"
                after="play."
                level={level}
                onChange={chooseLevel}
              />
            )}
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
                <p className="status">Other good moves you can play yourself.</p>
                {list(other)}
              </section>
            )}
            {off.length > 0 && (
              <section className="card idea">
                <h3>When they go off script</h3>
                <p className="status">
                  Other moves {them} often plays. Many are just as good, so what counts is a good
                  answer.
                </p>
                <OffGroups
                  groups={byMainLine(lines!, level)}
                  texts={texts}
                  onOpen={() => setOffOpened(true)}
                >
                  {list}
                </OffGroups>
              </section>
            )}
            {theirs.length > 0 && (
              <section className="card idea">
                <h3>Traps you can set</h3>
                <p className="status">Mistakes {them} often makes, and how to use them.</p>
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
              How often moves are played comes from Lichess games of November 2026, by the average
              rating of both players. Stockfish checked every trap.
            </p>
          </div>
        </div>
      </article>
    </>
  )
}

interface LineListProps {
  opening: Opening
  texts: ReadonlyMap<LineData, ReturnType<typeof describeLine>>
  items: LineData[]
  ready: ReadonlyMap<LineData, Line>
  current: Line | null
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
              aria-pressed={line !== undefined && current === line}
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

const idsOf = (lines: readonly LineData[]) => lines.map(({ moves }) => moves)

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
