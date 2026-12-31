import type { Move } from 'chess.js'
import { materialLead, opposite } from '../chess/material'
import { toUci } from '../engine/uci'
import { chanceFor, describeEvaluation, evaluate, type Evaluation } from './analyze'
import { playOut, type Line, type SearchContext, type Step } from './line'
import { describeMove } from './sentences'
import { BIG_DROP, GOOD_TRY, LINE_NODES } from './thresholds'

/** A move someone made on the board themselves, to see what Stockfish thinks of it. */
export interface Attempt {
  /** The moves on the board so far. Theirs is the last one. */
  steps: readonly Step[]
}

export interface Verdict {
  kind: 'best' | 'good' | 'weaker' | 'bad'
  text: string
  /** The scores of this move and the best one, when they are not the same. */
  scores: string | null
  /** Stockfish's choice, when it was another move. */
  better: Move | null
}

export interface Judgement {
  verdict: Verdict
  /** The position right after their move. */
  after: Evaluation
}

/** Adds a move to the ones already on the board. */
export function attempt(move: Move, before: readonly Step[], source: Step['source']): Attempt {
  const step: Step = {
    move,
    source,
    ...describeMove(move, before.at(-1)?.move),
    whiteLead: materialLead(move.after, 'w'),
    note: null,
    branches: [],
  }
  return { steps: [...before.map((earlier) => ({ ...earlier, branches: [], note: null })), step] }
}

/** Asks Stockfish about the last move of an attempt. */
export async function judge({ steps }: Attempt, context: SearchContext): Promise<Judgement> {
  const { move } = steps.at(-1)!
  const options = { nodes: LINE_NODES, signal: context.signal, priority: context.priority }
  const [before, after] = await Promise.all([
    evaluate(context.engine, move.before, options),
    evaluate(context.engine, move.after, options),
  ])
  return { verdict: compare(move, before, after), after }
}

/** The moves so far, then Stockfish's best play for both sides. */
export function goOn(
  { steps }: Attempt,
  { after }: Judgement,
  context: SearchContext,
): Promise<Line> {
  const { move } = steps.at(-1)!
  // Follow the side that comes out ahead, so the line runs until its point is on the board.
  const side = chanceFor(after, move.color) >= 50 ? move.color : opposite(move.color)
  return playOut(
    { id: 'try', title: '', side, start: move.before, lead: [], replies: [] },
    context,
    undefined,
    steps,
  )
}

function compare(move: Move, before: Evaluation, after: Evaluation): Verdict {
  if (after.over === 'checkmate')
    return { kind: 'best', text: "That's checkmate!", scores: null, better: null }
  if (before.over !== null) {
    return { kind: 'good', text: 'The game was already a draw here.', scores: null, better: null }
  }
  const best = before.line.moves[0]
  if (toUci(best) === toUci(move)) {
    return { kind: 'best', text: "This is Stockfish's best move.", scores: null, better: null }
  }
  const drop = chanceFor(before, move.color) - chanceFor(after, move.color)
  const scores = `${best.san} scores ${describeEvaluation(before)}, and ${move.san} scores ${describeEvaluation(after)}.`
  if (drop <= GOOD_TRY) {
    return {
      kind: 'good',
      text: `About as good as the best move. ${scores}`,
      scores,
      better: best,
    }
  }
  if (drop < BIG_DROP) {
    return {
      kind: 'weaker',
      text: `Playable, but there was something better. ${scores}`,
      scores,
      better: best,
    }
  }
  return { kind: 'bad', text: `This gives a lot away. ${scores}`, scores, better: best }
}
