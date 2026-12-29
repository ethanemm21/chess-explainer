import { useEffect, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { moveLabel, playerName, type Game } from '../chess/game'
import { EngineError, type Engine } from '../engine/engine'
import { evaluate, type Evaluation } from '../review/analyze'
import { playOut } from '../review/line'
import type { Moment } from '../review/moments'
import type { Reply } from '../review/replies'
import { QUICK_NODES } from '../review/thresholds'
import { EvalBar } from './EvalBar'
import { LineStory } from './LineStory'
import { MomentList } from './MomentList'
import { askWhatIf, MomentPanel, type OpenLine } from './MomentPanel'
import { MoveList } from './MoveList'
import { useAnalysis } from './useAnalysis'
import { useAutoplay } from './useAutoplay'
import { useBranches } from './useBranches'

const HIGHLIGHT = { backgroundColor: 'rgba(245, 200, 60, 0.5)' }
const ARROWS = { move: '#2f7fd1', threat: '#d1453b', better: '#2e9e5b', played: '#e08a1e' }

interface Props {
  game: Game
  /** Whose side of the board to start from. */
  side: 'w' | 'b'
  engine: Engine
}

interface View extends OpenLine {
  step: number
  /** The line this one branched off from. */
  parent: View | null
}

export function Review({ game, side, engine }: Props) {
  const { evaluations, moments, progress, error } = useAnalysis(game, engine)
  const [ply, setPly] = useState(0)
  const [flipped, setFlipped] = useState(side === 'b')
  const [moment, setMoment] = useState<Moment | null>(null)
  const [view, setView] = useState<View | null>(null)
  const [branching, setBranching] = useState(false)
  const [branchError, setBranchError] = useState<string | null>(null)
  const boardColumn = useRef<HTMLElement>(null)

  // The same controls step through the game, or through the open line.
  const position = view ? view.step : ply
  const last = view ? view.line.steps.length - 1 : game.moves.length
  const autoplay = useAutoplay(view && view.line.steps, position, () =>
    setView((now) => now && { ...now, step: Math.min(last, now.step + 1) }),
  )

  const prepared = useBranches(engine, view)

  /** Moving by hand takes over from autoplay. */
  function go(to: number) {
    autoplay.pause()
    const next = Math.min(last, Math.max(0, to))
    if (view) setView({ ...view, step: next })
    else setPly(next)
  }

  function togglePlay() {
    if (!view) return
    if (autoplay.playing) return autoplay.pause()
    if (position === last) setView({ ...view, step: view.line.opening })
    autoplay.play()
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if ((event.target as HTMLElement).closest('input, textarea, select')) return
      if (event.key === 'ArrowLeft') go(position - 1)
      else if (event.key === 'ArrowRight') go(position + 1)
      else if (event.key === 'Home') go(0)
      else if (event.key === 'End') go(last)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const step = view?.line.steps[view.step]
  const move = step?.move ?? (ply > 0 ? game.moves[ply - 1] : undefined)
  const fen = step?.move.after ?? game.fens[ply]!
  const lineEvaluation = useEvaluation(engine, view ? fen : null)
  const evaluation = view ? (view.step === last ? view.line.end : lineEvaluation) : evaluations[ply]

  function openMoment(next: Moment) {
    setMoment(next)
    setView(null)
    // For a slip, show the choice the player had. For a sacrifice, show the move.
    setPly(next.kind === 'sacrifice' ? next.index + 1 : next.index)
  }

  function closeMoment() {
    if (moment) setPly(moment.index + 1)
    setMoment(null)
    setView(null)
  }

  function showLine(open: OpenLine, parent: View | null = null) {
    setBranchError(null)
    setView({ ...open, step: open.line.opening, parent })
    autoplay.start()
    // On a phone the questions are below the board, so bring it back into view.
    const top = boardColumn.current?.getBoundingClientRect().top ?? 0
    if (top < 0) boardColumn.current?.scrollIntoView()
  }

  async function branch(from: View, reply: Reply, at: number) {
    autoplay.pause()
    setBranching(true)
    setBranchError(null)
    try {
      const { signal } = new AbortController()
      const shown = from.line.steps.slice(0, at + 1)
      const line = await playOut(from.idea, { engine, signal, priority: 'now' }, reply, shown)
      showLine({ idea: from.idea, question: askWhatIf(reply), line }, from)
    } catch (problem) {
      if (!(problem instanceof EngineError)) throw problem
      setBranchError(problem.message)
    } finally {
      setBranching(false)
    }
  }

  const choice = moment && !view && moment.kind !== 'sacrifice' && ply === moment.index
  const better = choice && moment.before.over === null ? moment.before.line.moves[0] : null
  const arrows = step
    ? [
        arrow(step.move.from, step.move.to, ARROWS.move),
        ...(step.threat ? [arrow(step.threat.from, step.threat.to, ARROWS.threat)] : []),
      ]
    : better && moment
      ? [
          arrow(moment.move.from, moment.move.to, ARROWS.played),
          arrow(better.from, better.to, ARROWS.better),
        ]
      : []

  const top = flipped ? 'w' : 'b'
  const bottom = flipped ? 'b' : 'w'
  const topView = view && rootOf(view)

  return (
    <div className={view ? 'review watching' : 'review'}>
      <section className="board-column" aria-label="Board" ref={boardColumn}>
        <p className="player">{playerName(game, top)}</p>
        <div className="board-row">
          <EvalBar evaluation={evaluation} flipped={flipped} />
          {/* Display only. Without inert, every piece is a tab stop and blocks scrolling on phones. */}
          <div className={view ? 'board exploring' : 'board'} inert>
            <Chessboard
              options={{
                id: 'review',
                position: fen,
                boardOrientation: flipped ? 'black' : 'white',
                allowDragging: false,
                allowDrawingArrows: false,
                animationDurationInMs: 200,
                squareStyles: move ? { [move.from]: HIGHLIGHT, [move.to]: HIGHLIGHT } : {},
                arrows,
              }}
            />
          </div>
        </div>
        <p className="player">{playerName(game, bottom)}</p>
        <div className="controls">
          {!view && (
            <button type="button" disabled={position === 0} onClick={() => go(0)}>
              Start
            </button>
          )}
          <button type="button" disabled={position === 0} onClick={() => go(position - 1)}>
            Back
          </button>
          {view && (
            <button type="button" className="play" onClick={togglePlay}>
              {autoplay.playing ? 'Pause' : position === last ? 'Watch again' : 'Play'}
            </button>
          )}
          <button type="button" disabled={position === last} onClick={() => go(position + 1)}>
            Next
          </button>
          {!view && (
            <button type="button" disabled={position === last} onClick={() => go(last)}>
              End
            </button>
          )}
          <button type="button" onClick={() => setFlipped(!flipped)}>
            Flip
          </button>
        </div>
        <p
          className={view ? 'position visually-hidden' : 'position'}
          role="status"
          aria-label="Current move"
        >
          {move ? `${moveLabel(move)} ${move.san}` : 'Starting position'}
        </p>
        {better && moment && (
          <p className="legend">
            <span className="key played" /> Played: {moment.move.san}
            <span className="key better" /> Better: {better.san}
          </p>
        )}
        {branchError && (
          <p className="error" role="alert">
            {branchError}
          </p>
        )}
      </section>

      <div className="side-column">
        {view && (
          <LineStory
            open={view}
            step={view.step}
            loading={branching}
            prepared={prepared}
            onGo={go}
            onBranch={(reply, at) => void branch(view, reply, at)}
            onLeaveBranch={
              view.parent &&
              (() => {
                autoplay.pause()
                setView(view.parent)
              })
            }
          />
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {progress && (
          <label className="progress">
            {progress.label}
            <progress value={progress.done} max={progress.total || 1} />
          </label>
        )}
        {moment ? (
          <MomentPanel
            key={moment.index}
            moment={moment}
            engine={engine}
            current={topView && `${topView.idea.id}:${topView.question}`}
            onShow={(open) => showLine(open)}
            onClose={closeMoment}
          />
        ) : (
          <>
            {!error && (
              <MomentList moments={moments} working={progress !== null} onOpen={openMoment} />
            )}
            <MoveList game={game} ply={ply} onSelect={setPly} />
          </>
        )}
      </div>
    </div>
  )
}

const arrow = (startSquare: string, endSquare: string, color: string) => ({
  startSquare,
  endSquare,
  color,
})

function rootOf(view: View): View {
  return view.parent ? rootOf(view.parent) : view
}

/** Scores a position inside a line. Undefined until it's ready. */
function useEvaluation(engine: Engine, fen: string | null): Evaluation | undefined {
  const [scored, setScored] = useState<{ fen: string; evaluation: Evaluation } | null>(null)
  useEffect(() => {
    if (!fen) return
    const { signal, abort } = abortable()
    evaluate(engine, fen, { nodes: QUICK_NODES, priority: 'now', signal }).then(
      (evaluation) => {
        if (!signal.aborted) setScored({ fen, evaluation })
      },
      () => {}, // Moved on, or the engine stopped, which is reported elsewhere.
    )
    return abort
  }, [engine, fen])
  return scored && scored.fen === fen ? scored.evaluation : undefined
}

function abortable() {
  const controller = new AbortController()
  return { signal: controller.signal, abort: () => controller.abort() }
}
