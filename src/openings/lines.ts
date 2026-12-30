import { Chess, type Move } from 'chess.js'
import { materialLead, opposite } from '../chess/material'
import { evaluate, letPageDraw } from '../review/analyze'
import { playOut, type Line, type SearchContext, type Step } from '../review/line'
import { describeOutcome } from '../review/outcome'
import { describeMove } from '../review/sentences'
import { LINE_NODES } from '../review/thresholds'
import type { Opening } from './catalog'
import type { LineData } from './data'

/** Plays moves from the first one of the game. Stops at the first illegal one. */
export function replay(moves: string): Move[] {
  const chess = new Chess()
  const played: Move[] = []
  try {
    for (const san of moves.split(' ')) played.push(chess.move(san))
  } catch {
    // The rest can't be trusted either.
  }
  return played
}

/** The lines of an opening share their first moves, so each of those is described only once. */
const knownSteps = new Map<string, Step>()

/**
 * Builds a line of an opening. The known moves come from real games. In a main
 * line that is all, and Stockfish only scores the end. In the others, Stockfish
 * plays on from the last known move.
 */
export async function openLine(
  opening: Opening,
  data: LineData,
  context: SearchContext,
): Promise<Line> {
  const moves = replay(data.moves)
  const steps: Step[] = []
  for (const move of moves) {
    const key = `${steps.map(({ move }) => move.san).join(' ')} ${move.san}`
    let step = knownSteps.get(key)
    if (!step) {
      await letPageDraw()
      step = {
        move,
        source: 'book',
        ...describeMove(move, steps.at(-1)?.move),
        whiteLead: materialLead(move.after, 'w'),
        note: null,
        branches: [],
      }
      knownSteps.set(key, step)
    }
    steps.push(step)
  }
  const last = moves.at(-1)!

  if (data.kind === 'main') {
    const { engine, signal, priority } = context
    const end = await evaluate(engine, last.after, { nodes: LINE_NODES, signal, priority })
    const outcome = describeOutcome({
      start: moves[0]!.before,
      moves,
      end,
      side: opening.side,
      bestChance: 100,
    })
    return {
      start: moves[0]!.before,
      steps,
      opening: opening.moves.split(' ').length - 1,
      end,
      outcome,
    }
  }

  const side = data.kind === 'trap' ? opposite(last.color) : opening.side
  const idea = {
    id: 'opening' as const,
    title: '',
    side,
    start: last.before,
    lead: [],
    replies: [],
  }
  const line = await playOut(idea, context, undefined, steps)
  // Start one move early, to see the position the move is played in.
  return { ...line, opening: Math.max(0, moves.length - 2) }
}
