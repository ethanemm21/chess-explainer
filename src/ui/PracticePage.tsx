import { useState, type ReactNode } from 'react'
import { sideName } from '../chess/words'
import type { Engine } from '../engine/engine'
import type { Opening } from '../openings/catalog'
import type { LineData } from '../openings/data'
import { crossroadsAt, type Crossroads } from '../openings/deviation'
import { following, type Drill } from '../openings/practice'
import type { describeLine } from './describeLine'
import { Link } from './Link'
import { PracticeBoard } from './PracticeBoard'
import { PracticeStory } from './PracticeStory'
import type { Route } from './routes'
import { usePractice } from './usePractice'
import { AskWhatIf, WhatIf } from './WhatIf'

interface Props {
  opening: Opening
  engine: Engine
  /** Every line that can be practiced. They get ready one after another. */
  lines: readonly LineData[]
  texts: ReadonlyMap<LineData, ReturnType<typeof describeLine>>
  drills: ReadonlyMap<LineData, Drill>
  /** The line someone chose to begin with. */
  first: LineData | null
  practiced: ReadonlySet<string>
  /** Why the lines can't be shown. */
  problem: ReactNode
  onPracticed: (id: string) => void
  onNavigate: (to: Route) => void
}

/** Plays an opening from memory: the app plays the other side, and says when a move goes wrong. */
export function PracticePage(props: Props) {
  const { opening, engine, lines, texts, drills, practiced, problem, onNavigate } = props
  const isDone = ({ moves }: LineData) => practiced.has(moves)
  const first = props.first ?? following(lines, undefined, isDone)
  const practice = usePractice({
    engine,
    first: first && drills.get(first),
    onPracticed: props.onPracticed,
  })
  const { round, over, looking } = practice
  /** Where the visitor wants to play something else for the other side. The round waits meanwhile. */
  const [asking, setAsking] = useState<Crossroads | null>(null)
  const canAsk = round && (over || practice.canMove)
  const crossroads =
    canAsk && !practice.why
      ? crossroadsAt(round.played, over ? looking : round.played.length - 1, opening.side)
      : null

  const current = lines.find(({ moves }) => moves === round?.drill.id)
  const next = following(lines, current, isDone)
  const start = (data: LineData | undefined) => {
    const drill = data && drills.get(data)
    if (drill) practice.start(drill)
  }
  const mix = {
    ready: lines.length > 0 && drills.size === lines.length,
    start: () => practice.startMix([...drills.values()]),
  }

  const list = (kind: LineData['kind'], title: string) => {
    const items = lines.filter((data) => data.kind === kind)
    if (items.length === 0) return null
    return (
      <>
        <h4>{title}</h4>
        <ul>
          {items.map((data) => (
            <li key={data.moves}>
              <button
                type="button"
                className="what-if"
                aria-pressed={!round?.mix && data === current}
                disabled={!drills.has(data)}
                onClick={() => start(data)}
              >
                {texts.get(data)!.title}{' '}
                {isDone(data) && <small className="practiced">✓ Practiced</small>}
              </button>
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <>
      {asking && (
        <WhatIf
          name={opening.name}
          side={opening.side}
          crossroads={asking}
          engine={engine}
          onLeave={() => setAsking(null)}
        />
      )}
      <article className="opening-page practice-page" hidden={asking !== null}>
        <nav className="crumbs" aria-label="Back">
          <Link to={{ page: 'opening', slug: opening.slug }} onNavigate={onNavigate}>
            <span>
              ← Back<span className="wide-only"> to the opening</span>
            </span>
          </Link>
          <h2 className="page-title">Practice: {opening.name}</h2>
        </nav>
        <div className="review watching">
          <PracticeBoard practice={practice} side={opening.side} />
          <div className="side-column">
            {problem}
            {!round && !problem && <p className="status">Loading the lines...</p>}
            {round && (
              <PracticeStory
                practice={practice}
                title={round.mix || !current ? 'Mix' : texts.get(current)!.title}
                ending={current ? texts.get(current)!.title : ''}
              >
                {!round.mix && next && next !== current && (
                  <button type="button" disabled={!drills.has(next)} onClick={() => start(next)}>
                    Next line
                  </button>
                )}
                <button type="button" disabled={!mix.ready} onClick={mix.start}>
                  {round.mix ? 'Another one' : 'Mix'}
                </button>
              </PracticeStory>
            )}
            {crossroads && (
              <AskWhatIf usual={crossroads.usual} onAsk={() => setAsking(crossroads)} />
            )}
            {lines.length > 0 && (
              <section className="card idea" aria-label="Lines to practice">
                <h3>Lines to practice</h3>
                <p className="status">
                  A line is practiced once you play it without a mistake or a hint.
                </p>
                <button
                  type="button"
                  className="what-if"
                  aria-pressed={!!round?.mix}
                  disabled={!mix.ready}
                  onClick={mix.start}
                >
                  Mix
                  <small>{sideName(opening.side === 'w' ? 'b' : 'w')} picks a line at random</small>
                </button>
                {list('main', 'Main lines')}
                {list('trap', 'Traps you can set')}
              </section>
            )}
          </div>
        </div>
      </article>
    </>
  )
}
