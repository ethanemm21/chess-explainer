import type { Color, Move } from 'chess.js'
import { moveName } from '../chess/game'
import { materialLead } from '../chess/material'
import { sideName } from '../chess/words'
import { chanceFor, evaluate } from '../review/analyze'
import type { SearchContext, Step } from '../review/line'
import { describeOutcome } from '../review/outcome'
import { describeMove } from '../review/sentences'
import { LINE_NODES, WINNING } from '../review/thresholds'
import { judge, type Verdict } from '../review/tryMove'
import { drillAfter, questionsFrom } from './exercise'
import type { Drill } from './practice'

/** A place in a line where the other side can play something else. */
export interface Crossroads {
  before: readonly Step[]
  /** The move of the line. */
  usual: Move
}

/** The other side's last move, counting back from step `at`. Null when it hasn't moved yet. */
export function crossroadsAt(steps: readonly Step[], at: number, side: Color): Crossroads | null {
  const index = steps.slice(0, at + 1).findLastIndex(({ move }) => move.color !== side)
  return index === -1 ? null : { before: steps.slice(0, index), usual: steps[index]!.move }
}

/**
 * The exercise after any move of the other side, which is the last of `steps`.
 * It is ready after one search. Null when that move ended the game.
 */
export async function drillAgainst(
  steps: readonly Step[],
  context: SearchContext,
): Promise<Drill | null> {
  const { move: theirs } = steps.at(-1)!
  const { engine, signal, priority } = context
  const now = await evaluate(engine, theirs.after, { nodes: LINE_NODES, signal, priority })
  if (now.over !== null) return null
  const best = now.line.moves[0]
  const answer: Step = {
    move: best,
    source: 'stockfish',
    ...describeMove(best, theirs),
    whiteLead: materialLead(best.after, 'w'),
    note: null,
    branches: [],
  }
  const all = [...steps, answer]
  const outcome = describeOutcome({
    start: theirs.before,
    moves: all.map(({ move }) => move),
    end: now,
    side: best.color,
    bestChance: 100,
  })
  return {
    id: steps.map(({ move }) => move.san).join(' '),
    kind: 'what-if',
    unfinished: true,
    line: { start: all[0]!.move.before, steps: all, opening: steps.length - 1, end: now, outcome },
    side: best.color,
    start: steps.length,
    opening: steps.length,
    asks: questionsFrom(steps.length),
  }
}

/** Works out what follows while the visitor thinks, so the answer to a good move comes sooner. */
export async function thinkAhead(drill: Drill, context: SearchContext) {
  const { engine, signal } = context
  const later = { engine, signal, priority: 'soon' as const }
  const { steps } = drill.line
  await Promise.all([
    judge({ steps }, later),
    judge({ steps: steps.slice(0, -1) }, later),
    drillAfter(drill, steps, later),
  ])
}

/** What Stockfish thinks of the other side's move. Only calls it a mistake when Stockfish does. */
export async function judgeTheirs(steps: readonly Step[], context: SearchContext): Promise<string> {
  const { move } = steps.at(-1)!
  const { engine, signal, priority } = context
  const [{ verdict }, before] = await Promise.all([
    judge({ steps }, context),
    evaluate(engine, move.before, { nodes: LINE_NODES, signal, priority }),
  ])
  return aboutDeviation(move, verdict, chanceFor(before, move.color) <= 100 - WINNING)
}

/** `losing` is when they were already losing, whatever they played. */
export function aboutDeviation(move: Move, { kind, scores }: Verdict, losing = false): string {
  const name = moveName(move)
  const lost = `${sideName(move.color)} was already losing`
  const best = `is ${kind === 'best' ? '' : 'about as good as '}Stockfish's best move${kind === 'best' ? ' here' : ''}`
  const opinions: Record<Verdict['kind'], string> = {
    best: `${name} ${best}, ${losing ? `but ${lost}` : 'so there was nothing to punish'}.`,
    good: `${name} ${best}, ${losing ? `but ${lost}` : 'so there was nothing to punish'}.`,
    weaker: losing
      ? `${lost} before ${name}, and it makes things worse.`
      : `${name} is a bit weaker than the best move, but not a mistake.`,
    bad: `${name} is a mistake.`,
  }
  return [opinions[kind], scores].filter(Boolean).join(' ')
}
