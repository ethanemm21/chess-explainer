import type { ReactNode } from 'react'
import { moveName } from '../chess/game'
import { describeLead, PIECE_NAMES, sideName } from '../chess/words'
import type { Engine } from '../engine/engine'
import type { Opening } from '../openings/catalog'
import type { LineData } from '../openings/data'
import { following, isPunishing, isSettled, otherSide, type Drill } from '../openings/practice'
import { ARROWS } from './BoardColumn'
import { Board } from './Board'
import type { describeLine } from './describeLine'
import { movesOf } from './describeLine'
import { LineMoves } from './LineMoves'
import { Link } from './Link'
import type { Route } from './routes'
import { usePractice, type Practice } from './usePractice'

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
  const { round, tried, question } = practice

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
    <article className="opening-page practice-page">
      <nav className="crumbs" aria-label="Back">
        <Link to={{ page: 'opening', slug: opening.slug }} onNavigate={onNavigate}>
          <span>
            ← Back<span className="wide-only"> to the opening</span>
          </span>
        </Link>
        <h2 className="page-title">Practice: {opening.name}</h2>
      </nav>
      <div className="review watching">
        <section className="board-column" aria-label="Board" ref={practice.boardColumn}>
          <Board
            fen={practice.fen ?? START}
            flipped={opening.side === 'b'}
            last={practice.last}
            arrows={
              tried?.feedback && !practice.why
                ? [{ startSquare: tried.move.from, endSquare: tried.move.to, color: ARROWS.played }]
                : []
            }
            exploring={practice.why !== null}
            locked={!practice.canMove}
            hint={practice.hinted && question ? question.move.from : null}
            onPick={() => {}}
            onMove={practice.play}
          />
          <div className="controls">
            <button type="button" disabled={!practice.canMove} onClick={practice.hint}>
              {practice.hinted ? 'Show the move' : 'Hint'}
            </button>
            <button type="button" disabled={!round} onClick={practice.again}>
              Start again
            </button>
          </div>
        </section>
        <div className="side-column">
          {problem}
          {!round && !problem && <p className="status">Loading the lines...</p>}
          {round && (
            <section className="card story" aria-label="Practice">
              {practice.why ? (
                <Why practice={practice} />
              ) : practice.over ? (
                <Finished practice={practice} title={current ? texts.get(current)!.title : ''}>
                  {!round.mix && next && next !== current && (
                    <button type="button" disabled={!drills.has(next)} onClick={() => start(next)}>
                      Next line
                    </button>
                  )}
                  <button type="button" disabled={!mix.ready} onClick={mix.start}>
                    {round.mix ? 'Another one' : 'Mix'}
                  </button>
                </Finished>
              ) : (
                <Question
                  practice={practice}
                  title={round.mix || !current ? 'Mix' : texts.get(current)!.title}
                />
              )}
            </section>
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
  )
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

function Question({ practice, title }: { practice: Practice; title: string }) {
  const { tried, error, hinted, question, judging } = practice
  const { played } = practice.round!
  const mistake = tried?.feedback && tried.feedback.kind !== 'good'
  return (
    <>
      <h2>{title}</h2>
      <div className="telling" aria-live="polite">
        <p className="sentence">{judging ? `You played ${tried!.move.san}.` : prompt(practice)}</p>
        {judging && <p className="status">Asking Stockfish...</p>}
        {tried?.feedback && (
          <p className={`verdict ${tried.feedback.kind}`}>{tried.feedback.text}</p>
        )}
        {hinted && question && (
          <p className="verdict good">
            Look at the {PIECE_NAMES[question.move.piece]} on {question.move.from}.
          </p>
        )}
        {/* What just happened: your move and the answer to it. */}
        {!judging && played.slice(-2).map(({ move, text }) => <p key={move.after}>{text}</p>)}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {mistake && !error && (
        <button
          type="button"
          className="show-better"
          disabled={!tried.why}
          onClick={practice.showWhy}
        >
          Show me why
        </button>
      )}
      {played.length > 0 && <p className="status">{movesOf(played.map(({ move }) => move))}</p>}
    </>
  )
}

function prompt({ round, turn }: Practice): string {
  const { drill, played } = round!
  const them = sideName(otherSide(drill))
  if (isSettled(round!)) return 'That punishes it. Watch how it goes on.'
  if (turn!.by === 'app') return `${them} to move...`
  if (isPunishing(round!) && round!.at === drill.start + 1) {
    return `${them} just made a mistake. How do you punish it?`
  }
  if (played.length < 2) return `You play ${sideName(drill.side)}. What's your first move?`
  return 'What do you play?'
}

/** Stockfish's answer to a mistake. */
function Why({ practice }: { practice: Practice }) {
  const { why, watching, tried } = practice
  const { steps, opening, outcome } = why!
  const { text, whiteLead } = steps[watching!]!
  return (
    <>
      <h2>What happens after {moveName(tried!.move)}</h2>
      <div className="telling" aria-live="polite">
        <p className="sentence">{text}</p>
        <p className="material">{describeLead(whiteLead)}.</p>
      </div>
      <LineMoves
        steps={steps.slice(opening)}
        step={watching! - opening}
        onGo={(step) => practice.watch(step + opening)}
      />
      <p className="outcome-text">{outcome.text}</p>
      <button type="button" className="show-better" onClick={practice.leaveWhy}>
        ← Back to the question
      </button>
    </>
  )
}

interface FinishedProps {
  practice: Practice
  title: string
  /** What to do next. */
  children: ReactNode
}

function Finished({ practice, title, children }: FinishedProps) {
  const { round, looking } = practice
  const { drill, played, slips } = round!
  const { outcome } = drill.line
  const again = [...slips].map((index) => moveName(played[index]!.move))
  return (
    <>
      <h2>{title}</h2>
      <div aria-live="polite">
        {again.length === 0 ? (
          <p className="verdict good">✓ Practiced. You found every move.</p>
        ) : (
          <p className="verdict weaker">Look at {again.join(', ')} again.</p>
        )}
        <div className={`outcome-card ends-${outcome.kind}`}>
          <h3>{drill.kind === 'main' ? 'Where this leads' : 'How it ends'}</h3>
          <p className="outcome-text">{outcome.text}</p>
        </div>
      </div>
      <div className="controls">
        <button type="button" onClick={practice.again}>
          Again
        </button>
        {children}
      </div>
      <LineMoves steps={played} step={looking} onGo={practice.look} />
      <p>{played[looking]!.text}</p>
    </>
  )
}
