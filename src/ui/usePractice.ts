import type { Move } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import { moveName } from '../chess/game'
import { EngineError, type Engine } from '../engine/engine'
import { drillAfter } from '../openings/exercise'
import {
  advance,
  answer,
  draw,
  feedbackOn,
  firstQuestion,
  goAlong,
  isSettled,
  slip,
  startRound,
  steer,
  takesAnyGoodMove,
  turnOf,
  type Drill,
  type Feedback,
  type Mix,
  type Round,
} from '../openings/practice'
import { evaluate } from '../review/analyze'
import type { Line } from '../review/line'
import { LINE_NODES } from '../review/thresholds'
import { attempt, goOn, judge, type Attempt } from '../review/tryMove'
import { prefersStillness, readingTime, useAutoplay } from './useAutoplay'

/** Long enough to see your own move land before the answer comes. */
const REPLY_DELAY = 700
/** A little longer before the move an exercise starts with, to see the position it is made in. */
const FIRST_DELAY = 1200

/** A move that isn't in the line, and what Stockfish thinks of it. */
interface Tried {
  attempt: Attempt
  move: Move
  feedback: Feedback | null
  /** Another good move, in an exercise where that is right as well. */
  accepted: boolean
  /** Asked for with a hint, and not found by the visitor. */
  shown: boolean
  /** How it gets punished. Only for a mistake, and it takes a little longer. */
  why: Line | null
}

interface Options {
  engine: Engine
  /** The line to begin with, once it is ready. */
  first: Drill | undefined
  /** A round ended without a mistake or a hint. */
  onPracticed: (id: string) => void
}

export type Practice = ReturnType<typeof usePractice>

/** Runs a round: the visitor plays one side, and the app plays the other. */
export function usePractice({ engine, first, onPracticed }: Options) {
  const [round, setRound] = useState<Round | null>(null)
  const [tried, setTried] = useState<Tried | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hinted, setHinted] = useState(false)
  /** A line someone asked to see once the round is over. */
  const [aside, setAside] = useState<{ title: string; line: Line } | null>(null)
  /** The step shown of the line that explains a mistake, or of that one. */
  const [watching, setWatching] = useState<number | null>(null)
  /** The step shown of a finished round. */
  const [looking, setLooking] = useState(0)
  const boardColumn = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!round && first) setRound(startRound(first))
  }, [round, first])

  const turn = round && turnOf(round)
  const over = turn?.by === 'nobody'
  const why = watching === null ? null : (aside?.line ?? tried?.why ?? null)
  const autoplay = useAutoplay(why?.steps ?? null, watching ?? 0, () => {
    setWatching((step) => step! + 1)
  })

  // On a phone, what the page says is below the board. Make room when it doesn't fit.
  const feedback = tried?.feedback
  useEffect(() => {
    const area = boardColumn.current?.parentElement
    const text = area?.querySelector('.story [aria-live]')
    if (text && text.getBoundingClientRect().bottom > window.innerHeight) area!.scrollIntoView()
  }, [round, feedback, hinted, why])

  function clear() {
    autoplay.pause()
    setTried(null)
    setError(null)
    setHinted(false)
    setAside(null)
    setWatching(null)
  }

  function begin(next: Round) {
    clear()
    setRound(next)
    const area = boardColumn.current?.parentElement
    if (area && area.getBoundingClientRect().top < 0) area.scrollIntoView()
  }

  function goTo(next: Round) {
    clear()
    setRound(next)
    if (turnOf(next).by !== 'nobody') return
    setLooking(next.played.length - 1)
    if (next.slips.size === 0) onPracticed(next.drill.id)
  }

  // The other side answers, and the end of a trap plays, by themselves.
  const waiting = round !== null && turn?.by === 'app'
  useEffect(() => {
    if (!waiting) return
    const settled = isSettled(round)
    if (settled && prefersStillness()) {
      let last = round
      while (turnOf(last).by === 'app') last = advance(last)
      return goTo(last)
    }
    const beforeFirst = round.drill.kind !== 'main' && !round.mix && round.at === round.drill.start
    const delay = settled
      ? readingTime(round.played.at(-1)!)
      : beforeFirst
        ? FIRST_DELAY
        : REPLY_DELAY
    const timer = setTimeout(() => goTo(advance(steer(round))), delay)
    return () => clearTimeout(timer)
  }, [waiting, round])

  // Score the position while the visitor thinks, so a wrong move is answered sooner.
  const question = round && turn?.by === 'you' ? turn.answers[0]!.drill.line.steps[round.at]! : null
  const asked = question?.move.before
  useEffect(() => {
    if (!asked) return
    const controller = new AbortController()
    const { signal } = controller
    evaluate(engine, asked, { nodes: LINE_NODES, priority: 'soon', signal }).catch(() => {
      // Reported when a move needs it.
    })
    return () => controller.abort()
  }, [engine, asked])

  const attempted = tried?.attempt
  const drill = round?.drill
  const isOpen = !!round && takesAnyGoodMove(round.drill) && round.at >= firstQuestion(round.drill)
  useEffect(() => {
    if (!attempted) return
    const controller = new AbortController()
    const { signal } = controller
    const context = { engine, signal, priority: 'now' as const }
    const show = (found: Partial<Tried>) => {
      signal.throwIfAborted()
      setTried((now) => (now?.attempt === attempted ? { ...now, ...found } : now))
    }
    async function ask(attempted: Attempt) {
      const judgement = await judge(attempted, context)
      const feedback = feedbackOn(attempted.steps.at(-1)!.move, judgement)
      const accepted = feedback.kind === 'good' && isOpen
      show({ feedback, accepted })
      if (accepted) {
        const next = await drillAfter(drill!, attempted.steps, context)
        signal.throwIfAborted()
        return goTo(goAlong(round!, next))
      }
      if (feedback.kind === 'good') return
      setRound((now) => now && slip(now))
      show({ why: await goOn(attempted, judgement, context) })
    }
    ask(attempted).catch((problem: unknown) => {
      if (signal.aborted) return
      if (!(problem instanceof EngineError)) throw problem
      setError(problem.message)
    })
    return () => controller.abort()
  }, [engine, attempted])

  function play(move: Move, shown = false) {
    if (!round) return
    const next = round.drill.unfinished ? null : answer(round, move)
    if (next) return goTo(next)
    clear()
    setTried({
      attempt: attempt(move, round.played, 'yours'),
      move,
      feedback: null,
      accepted: false,
      shown,
      why: null,
    })
  }

  /** First points at the piece. Asked again, it plays the move. */
  function hint() {
    if (!round || !question) return
    if (hinted && round.drill.unfinished) return play(question.move, true)
    if (hinted) return goTo(advance(round))
    clear()
    setHinted(true)
    setRound(slip(round))
  }

  const accepted = tried?.accepted === true && error === null
  const judging = tried !== null && tried.feedback === null && error === null
  const shown = why ? why.steps[watching!] : over ? round!.played[looking] : round?.played.at(-1)
  return {
    round,
    turn,
    over,
    /** The position on the board, and the move that led to it. */
    fen:
      judging || accepted
        ? tried!.move.after
        : (shown?.move.after ?? round?.drill.line.start ?? null),
    last: judging || accepted ? tried!.move : shown?.move,
    step: shown,
    canMove: question !== null && !judging && !accepted && !why,
    question,
    play: (move: Move) => play(move),
    hint,
    hinted,
    tried,
    judging,
    accepted,
    error,
    why,
    watching,
    playing: autoplay.playing,
    /** What the line on the board shows. */
    watchingTitle: aside?.title ?? (tried ? `What happens after ${moveName(tried.move)}` : ''),
    showWhy() {
      if (!tried?.why) return
      setWatching(tried.why.opening)
      autoplay.start()
    },
    showLine(title: string, line: Line) {
      setAside({ title, line })
      const area = boardColumn.current?.parentElement
      if (area && area.getBoundingClientRect().top < 0) area.scrollIntoView()
      setWatching(line.opening)
      autoplay.start()
    },
    /** Moving by hand takes over from autoplay. */
    watch(step: number) {
      autoplay.pause()
      setWatching(step)
    },
    leaveWhy() {
      autoplay.pause()
      setAside(null)
      setWatching(null)
    },
    looking,
    look: setLooking,
    start: (drill: Drill) => begin(startRound(drill)),
    startMix(mix: Mix) {
      const drill = draw(mix.drills, round?.drill.id ?? null)
      if (drill) begin(startRound(drill, mix))
    },
    again: () => round && begin(startRound(round.drill, round.mix)),
    boardColumn,
  }
}
