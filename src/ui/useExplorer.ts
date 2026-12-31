import type { Move } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import type { Game } from '../chess/game'
import { EngineError, type Engine } from '../engine/engine'
import { evaluate, type Evaluation } from '../review/analyze'
import { playOut, type Step } from '../review/line'
import type { Reply } from '../review/replies'
import { QUICK_NODES } from '../review/thresholds'
import { attempt, goOn, judge, type Attempt } from '../review/tryMove'
import { askWhatIf, type OpenLine } from './MomentPanel'
import type { Trying } from './TryStory'
import { useAutoplay } from './useAutoplay'
import { useBranches } from './useBranches'

interface Options {
  game: Game
  engine: Engine
  /** Whose side of the board to start from. */
  side: 'w' | 'b'
  startPly?: number
  /** The score of each position in the game. Left out, they are worked out when shown. */
  evaluations?: readonly (Evaluation | undefined)[]
  /** False while another page covers this one. */
  active?: boolean
}

export interface View extends OpenLine {
  step: number
  /** The line this one branched off from. */
  parent: View | null
}

export type Explorer = ReturnType<typeof useExplorer>

/** What is on the board: the game itself, an open line, or your own move and what follows it. */
export function useExplorer(options: Options) {
  const { game, engine, side, startPly = 0, evaluations, active = true } = options
  const [ply, setPly] = useState(startPly)
  const [flipped, setFlipped] = useState(side === 'b')
  const [view, setView] = useState<View | null>(null)
  const [branching, setBranching] = useState(false)
  const [branchError, setBranchError] = useState<string | null>(null)
  const [trying, setTrying] = useState<Trying | null>(null)
  const [tryError, setTryError] = useState<string | null>(null)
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
      if (!active) return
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
  const lineEvaluation = useEvaluation(engine, watching || !evaluations ? fen : null, QUICK_NODES)
  const evaluation = !watching
    ? evaluations
      ? evaluations[ply]
      : lineEvaluation
    : line && position === last
      ? line.end
      : trying?.judgement && position === trying.attempt.steps.length - 1
        ? trying.judgement.after
        : lineEvaluation

  useEffect(() => {
    if (!active) autoplay.pause()
  }, [active])

  /** Closes any line and shows the game again. */
  function goToPly(to: number) {
    autoplay.pause()
    setView(null)
    setTrying(null)
    setPly(to)
  }

  /** From your own move back to where you made it. */
  function leaveTry() {
    autoplay.pause()
    setTrying(null)
  }

  /** From a branch back to the line it came from. */
  function leaveBranch() {
    autoplay.pause()
    setView(view?.parent ?? null)
  }

  function showLine(open: OpenLine, parent: View | null = null) {
    setBranchError(null)
    setTrying(null)
    setView({ ...open, step: open.line.opening, parent })
    autoplay.start()
    scrollToBoard()
  }

  /** Also brings the story beside the board back into view, even when the board itself stays in place. */
  function scrollToBoard() {
    const area = boardColumn.current?.parentElement
    if (area && area.getBoundingClientRect().top < 0) area.scrollIntoView()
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

  return {
    engine,
    side,
    game,
    ply,
    goToPly,
    fen,
    move,
    step,
    line,
    position,
    last,
    watching,
    evaluation,
    playing: autoplay.playing,
    pause: autoplay.pause,
    togglePlay,
    go,
    flipped,
    flip: () => setFlipped(!flipped),
    boardColumn,
    view,
    showLine,
    branch,
    branching,
    branchError,
    leaveBranch,
    prepared,
    trying,
    tryError,
    tryMove,
    tryHere: (move: Move) => tryMove(move, shown?.slice(0, position + 1) ?? [], 'yours'),
    leaveTry,
  }
}

export function rootOf(view: View): View {
  return view.parent ? rootOf(view.parent) : view
}

/** Scores the position on the board. Undefined until it's ready. */
export function useEvaluation(
  engine: Engine,
  fen: string | null,
  nodes: number,
): Evaluation | undefined {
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
