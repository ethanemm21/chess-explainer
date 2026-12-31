import { Chess, type Color, type Move } from 'chess.js'
import { toUci } from '../engine/uci'
import { describeEvaluation } from '../review/analyze'
import { playOut, type Line, type SearchContext, type Step } from '../review/line'
import { LINE_NODES } from '../review/thresholds'
import { attempt, goOn, judge } from '../review/tryMove'
import { firstQuestion, type Drill } from './practice'

// Exercises where any good move is right, and Stockfish plays on from there.

/** The most moves asked in one exercise. */
const QUESTIONS = 3
/** The most better moves shown afterwards. */
const MOST_BETTER = 3

/** Every other move, because the other side plays the ones in between. */
export const questionsFrom = (first: number): ReadonlySet<number> =>
  new Set(Array.from({ length: QUESTIONS }, (_, index) => first + index * 2))

/** Stockfish's best play after `steps`. Material is counted from the position `start`. */
export const bestPlay = (
  side: Color,
  start: string,
  steps: readonly Step[],
  context: SearchContext,
) =>
  playOut({ id: 'try', title: '', side, start, lead: [], replies: [] }, context, undefined, steps)

/** After another good move, the exercise goes on from there. */
export async function drillAfter(
  drill: Drill,
  steps: readonly Step[],
  context: SearchContext,
): Promise<Drill> {
  const start = drill.line.steps[firstQuestion(drill) - 1]!.move.before
  return { ...drill, unfinished: false, line: await bestPlay(drill.side, start, steps, context) }
}

/** A move that would have been right, and how the game goes on after it. */
export interface BetterMove {
  move: Move
  score: string
  line: Line
}

/**
 * The best moves instead of the one played, Stockfish's own choice first. For
 * the next one, Stockfish may choose among the moves that are left. Stops at
 * the first one that the exercise wouldn't call right.
 */
export async function betterMoves(
  steps: readonly Step[],
  context: SearchContext,
  onFound: (found: BetterMove) => void,
) {
  const { after: fen } = steps.at(-1)!.move
  const { engine, signal, priority } = context
  let left = new Chess(fen).moves({ verbose: true }).map(toUci)
  for (let count = 0; count < MOST_BETTER && left.length > 0; count++) {
    const only = count === 0 ? undefined : left
    const choice = await engine.search(fen, { nodes: LINE_NODES, only, signal, priority })
    const move = choice.moves[0]
    const tried = attempt(move, steps, 'stockfish')
    const judgement = await judge(tried, context)
    if (judgement.verdict.kind !== 'best' && judgement.verdict.kind !== 'good') return
    const line = await goOn(tried, judgement, context)
    signal.throwIfAborted()
    // The score from before the move, as in the text about the move played in the game.
    onFound({ move, score: describeEvaluation({ over: null, line: choice }), line })
    left = left.filter((other) => other !== toUci(move))
  }
}
