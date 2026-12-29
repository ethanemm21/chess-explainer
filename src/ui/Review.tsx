import { useEffect, useRef, useState } from 'react'
import type { Move } from 'chess.js'
import { moveName, playerName, type Game } from '../chess/game'
import { EngineError, type Engine } from '../engine/engine'
import { evaluate, type Evaluation } from '../review/analyze'
import { playOut, type Step } from '../review/line'
import type { Moment } from '../review/moments'
import type { Reply } from '../review/replies'
import { LINE_NODES, QUICK_NODES } from '../review/thresholds'
import { attempt, goOn, judge, type Attempt } from '../review/tryMove'
import { Board } from './Board'
import { EvalBar } from './EvalBar'
import { LineStory } from './LineStory'
import { MomentList } from './MomentList'
import { askWhatIf, MomentPanel, type OpenLine } from './MomentPanel'
import { MoveList } from './MoveList'
import { TryStory, type Trying } from './TryStory'
import { useAnalysis } from './useAnalysis'
import { useAutoplay } from './useAutoplay'
import { useBranches } from './useBranches'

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
  const [trying, setTrying] = useState<Trying | null>(null)
  const [tryError, setTryError] = useState<string | null>(null)
  const [showBest, setShowBest] = useState(false)
  const boardColumn = useRef<HTMLElement>(null)

  // The same controls step through the game, the open line, or your own move and what follows it.
  const watching = trying !== null || view !== null
  const line = trying ? trying.line : view?.line
  const shown: readonly Step[] | undefined = line?.steps ?? trying?.attempt.steps
  const position = trying?.step ?? view?.step ?? ply
  const last = shown ? shown.length - 1 : game.moves.length
  const autoplay = useAutoplay(shown ?? null, position, () => moveTo(position + 1))

  const prepared = useBranches(engine, trying ? null : view)

  function moveTo(to: number) {
    const next = Math.min(last, Math.max(0, to))
    if (trying) setTrying({ ...trying, step: next })
    else if (view) setView({ ...view, step: next })
    else setPly(next)
  }

  /** Moving by hand takes over from autoplay. */
  function go(to: number) {
    autoplay.pause()
    // Going back past your own first move returns to where you made it.
    if (trying && to < 0) setTrying(null)
    else moveTo(to)
  }

  /** Plays a move on the board, on top of the steps already shown, and asks Stockfish about it. */
  function tryMove(move: Move, before: readonly Step[], source: Step['source']) {
    autoplay.pause()
    setTryError(null)
    setBranchError(null)
    setTrying({
      attempt: attempt(move, before, source),
      judgement: null,
      line: null,
      step: before.length,
    })
    scrollToBoard()
  }

  const attempted = trying?.attempt
  useEffect(() => {
    if (!attempted) return
    const { signal, abort } = abortable()
    const context = { engine, signal, priority: 'now' as const }
    const show = (found: Partial<Trying>) => {
      signal.throwIfAborted()
      setTrying((now) => (now?.attempt === attempted ? { ...now, ...found } : now))
    }
    async function ask(attempted: Attempt) {
      const judgement = await judge(attempted, context)
      show({ judgement })
      show({ line: await goOn(attempted, judgement, context) })
    }
    ask(attempted).catch((problem: unknown) => {
      if (signal.aborted) return
      if (!(problem instanceof EngineError)) throw problem
      setTryError(problem.message)
    })
    return abort
  }, [engine, attempted])

  function togglePlay() {
    if (!line) return
    if (autoplay.playing) return autoplay.pause()
    if (position === last) moveTo(line.opening)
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

  const step = shown?.[position]
  const move = step?.move ?? (ply > 0 ? game.moves[ply - 1] : undefined)
  const fen = step?.move.after ?? game.fens[ply]!
  const lineEvaluation = useEvaluation(engine, watching ? fen : null, QUICK_NODES)
  const evaluation = !watching
    ? evaluations[ply]
    : line && position === last
      ? line.end
      : trying?.judgement && position === trying.attempt.steps.length - 1
        ? trying.judgement.after
        : lineEvaluation

  function openMoment(next: Moment) {
    setMoment(next)
    setView(null)
    setTrying(null)
    // For a slip, show the choice the player had. For a sacrifice, show the move.
    setPly(next.kind === 'sacrifice' ? next.index + 1 : next.index)
  }

  function closeMoment() {
    if (moment) setPly(moment.index + 1)
    setMoment(null)
    setView(null)
    setTrying(null)
  }

  function showLine(open: OpenLine, parent: View | null = null) {
    setBranchError(null)
    setTrying(null)
    setView({ ...open, step: open.line.opening, parent })
    autoplay.start()
    scrollToBoard()
  }

  function scrollToBoard() {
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

  const choice = moment && !watching && moment.kind !== 'sacrifice' && ply === moment.index
  const better = choice && moment.before.over === null ? moment.before.line.moves[0] : null
  // The arrows of a key moment already show the better move.
  const best = useEvaluation(engine, showBest && !better ? fen : null, LINE_NODES)
  const bestMove = best && best.over === null ? best.line.moves[0] : null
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

  if (bestMove) arrows.push(arrow(bestMove.from, bestMove.to, ARROWS.better))

  const top = flipped ? 'w' : 'b'
  const bottom = flipped ? 'b' : 'w'
  const topView = view && rootOf(view)

  return (
    <div className={watching ? 'review watching' : 'review'}>
      <section className="board-column" aria-label="Board" ref={boardColumn}>
        <p className="player">{playerName(game, top)}</p>
        <div className="board-row">
          <EvalBar evaluation={evaluation} flipped={flipped} />
          <Board
            fen={fen}
            flipped={flipped}
            last={move}
            arrows={arrows}
            exploring={watching}
            onPick={autoplay.pause}
            onMove={(made) => tryMove(made, shown?.slice(0, position + 1) ?? [], 'yours')}
          />
        </div>
        <p className="player">{playerName(game, bottom)}</p>
        <div className="controls">
          {!watching && (
            <button type="button" disabled={position === 0} onClick={() => go(0)}>
              Start
            </button>
          )}
          <button
            type="button"
            disabled={position === 0 && !trying}
            onClick={() => go(position - 1)}
          >
            Back
          </button>
          {watching && (
            <button
              type="button"
              className="play"
              disabled={!line || line.opening === last}
              onClick={togglePlay}
            >
              {autoplay.playing ? 'Pause' : position === last ? 'Watch again' : 'Play'}
            </button>
          )}
          <button type="button" disabled={position === last} onClick={() => go(position + 1)}>
            Next
          </button>
          {!watching && (
            <button type="button" disabled={position === last} onClick={() => go(last)}>
              End
            </button>
          )}
          <button type="button" onClick={() => setFlipped(!flipped)}>
            Flip
          </button>
          <button
            type="button"
            aria-label="Best move"
            aria-pressed={showBest}
            onClick={() => setShowBest(!showBest)}
          >
            Best<span className="wide-only"> move</span>
          </button>
        </div>
        <p
          className={watching ? 'position visually-hidden' : 'position'}
          role="status"
          aria-label="Current move"
        >
          {move ? moveName(move) : 'Starting position'}
        </p>
        {better && moment && (
          <p className="legend">
            <span className="key played" /> Played: {moment.move.san}
            <span className="key better" /> Better: {better.san}
          </p>
        )}
        {showBest && !better && (
          <p className="legend" aria-live="polite">
            <span className="key better" />
            {!best
              ? 'Finding the best move...'
              : bestMove
                ? `Best move: ${moveName(bestMove)}`
                : 'The game is over here.'}
          </p>
        )}
        {!watching && (
          <p className="status hint">
            Try your own move: drag a piece, or tap it and then a square.
          </p>
        )}
        {branchError && (
          <p className="error" role="alert">
            {branchError}
          </p>
        )}
      </section>

      <div className="side-column">
        {trying && (
          <TryStory
            trying={trying}
            error={tryError}
            origin={view ? 'line' : moment ? 'key moment' : 'game'}
            onGo={go}
            onShowBetter={(move) => tryMove(move, trying.attempt.steps.slice(0, -1), 'stockfish')}
            onLeave={() => {
              autoplay.pause()
              setTrying(null)
            }}
          />
        )}
        {view && !trying && (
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
            <MoveList
              game={game}
              ply={ply}
              onSelect={(to) => {
                setTrying(null)
                setPly(to)
              }}
            />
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

/** Scores the position on the board. Undefined until it's ready. */
function useEvaluation(engine: Engine, fen: string | null, nodes: number): Evaluation | undefined {
  const [scored, setScored] = useState<{ fen: string; evaluation: Evaluation } | null>(null)
  useEffect(() => {
    if (!fen) return
    const { signal, abort } = abortable()
    evaluate(engine, fen, { nodes, priority: 'now', signal }).then(
      (evaluation) => {
        if (!signal.aborted) setScored({ fen, evaluation })
      },
      () => {}, // Moved on, or the engine stopped, which is reported elsewhere.
    )
    return abort
  }, [engine, fen, nodes])
  return scored && scored.fen === fen ? scored.evaluation : undefined
}

function abortable() {
  const controller = new AbortController()
  return { signal: controller.signal, abort: () => controller.abort() }
}
