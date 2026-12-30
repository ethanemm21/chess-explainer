import type { Color, Move } from 'chess.js'
import { materialLead, materialWonBy, passTurn, winningCaptures } from '../chess/material'
import type { Game } from '../chess/game'
import type { Engine } from '../engine/engine'
import { toUci } from '../engine/uci'
import { chanceFor, evaluate, ignoreFailures, letPageDraw, type Evaluation } from './analyze'
import {
  BIG_DROP,
  CONFIRM_NODES,
  MISS_FLOOR,
  MISS_SHARE,
  MISSED_POINTS,
  POSSIBLE_DROP,
  SACRIFICE_FLOOR,
  SACRIFICE_POINTS,
  SACRIFICE_TOLERANCE,
} from './thresholds'

export type MomentKind = 'miss' | 'mistake' | 'sacrifice'

export interface Moment {
  /** Index of the move in game.moves. */
  index: number
  move: Move
  kind: MomentKind
  /** Stockfish's better line would also have won clearly more material. */
  missedMaterial: boolean
  before: Evaluation
  after: Evaluation
}

/**
 * Points of material this move appears to give away: the piece it lets the
 * opponent take, less what it took itself. A knight for a pawn is 2, even if
 * another pawn comes back later. Zero if taking wouldn't win the opponent
 * anything. Only counts the piece that moved, or one not already up for grabs.
 *
 * `earlier` is the position before the mover's previous move. Handing back
 * something won a moment ago is not giving anything away.
 */
export function pointsOffered(move: Move, earlier: string = move.before): number {
  const before = passTurn(move.before)
  const alreadyHanging = before && new Set(winningCaptures(before).map((threat) => threat.move.to))
  const won = materialWonBy(move)
  const offer = winningCaptures(move.after).find(
    ({ move: capture, value }) =>
      value > won &&
      (capture.to === move.to || (alreadyHanging && !alreadyHanging.has(capture.to))),
  )
  if (!offer) return 0
  const lead = materialLead(move.before, move.color)
  const justWon = Math.max(0, lead - materialLead(earlier, move.color))
  return offer.value - won > justWon ? materialWonBy(offer.move) - won : 0
}

/** Chance the mover lost. Playing Stockfish's own choice never counts as losing any. */
function dropFor(move: Move, before: Evaluation, after: Evaluation): number {
  if (before.over === null && toUci(before.line.moves[0]) === toUci(move)) return 0
  return chanceFor(before, move.color) - chanceFor(after, move.color)
}

function isSacrifice(move: Move, earlier: string | undefined, drop: number, chance: number) {
  return (
    drop <= SACRIFICE_TOLERANCE &&
    chance >= SACRIFICE_FLOOR &&
    pointsOffered(move, earlier) >= SACRIFICE_POINTS
  )
}

/** Where material stands for `side` at the end of Stockfish's line, once no capture is pending. */
function settledMaterial(evaluation: Evaluation, side: Color): number | null {
  if (evaluation.over !== null) return null
  let settled: number | null = null
  const { moves } = evaluation.line
  // The far end of a line is the least reliable part, so look at the first ten moves only.
  for (const move of moves.slice(0, 10)) {
    if ((winningCaptures(move.after)[0]?.value ?? 0) < MISSED_POINTS) {
      settled = materialLead(move.after, side)
    }
  }
  return settled
}

/**
 * Finds the moves worth explaining. `quick` holds one evaluation for each
 * position. Anything that looks interesting there is searched again, deeper,
 * and only kept if it still holds up. `side` limits the search to one player's moves.
 */
export async function findMoments(
  engine: Engine,
  game: Game,
  quick: readonly Evaluation[],
  onProgress: (progress: { done: number; total: number; moments: Moment[] }) => void,
  signal: AbortSignal,
  side?: Color,
): Promise<Moment[]> {
  const candidates = game.moves.flatMap((move, index) => {
    if (side && move.color !== side) return []
    const drop = dropFor(move, quick[index]!, quick[index + 1]!)
    const chance = chanceFor(quick[index + 1]!, move.color)
    // The quick pass is rough, so allow some room before ruling a sacrifice out.
    const maybeSacrifice =
      drop <= POSSIBLE_DROP &&
      chance >= SACRIFICE_FLOOR - POSSIBLE_DROP &&
      pointsOffered(move, game.fens[index - 2]) >= SACRIFICE_POINTS
    return drop >= POSSIBLE_DROP || maybeSacrifice ? [index] : []
  })

  // Asked for all at once, so every copy of the engine has work to do.
  const deep = new Map<number, Promise<Evaluation>>()
  for (const ply of candidates.flatMap((index) => [index, index + 1])) {
    if (deep.has(ply)) continue
    deep.set(ply, evaluate(engine, game.fens[ply]!, { nodes: CONFIRM_NODES, signal }))
  }
  ignoreFailures(deep.values())
  const moments: Moment[] = []
  for (const [done, index] of candidates.entries()) {
    onProgress({ done, total: candidates.length, moments: [...moments] })
    // Remembered answers arrive all at once. Let the page draw in between.
    await letPageDraw()
    const move = game.moves[index]!
    const before = await deep.get(index)!
    const after = await deep.get(index + 1)!
    signal.throwIfAborted()
    const drop = dropFor(move, before, after)
    const chance = chanceFor(after, move.color)

    if (drop >= BIG_DROP) {
      // How much the opponent's last move had just handed over.
      const previous = index > 0 ? quick[index - 1]! : before
      const gift = chanceFor(before, move.color) - chanceFor(previous, move.color)
      const isMiss = gift >= BIG_DROP && drop >= gift * MISS_SHARE && chance >= MISS_FLOOR
      const better = settledMaterial(before, move.color)
      const played = settledMaterial(after, move.color)
      moments.push({
        index,
        move,
        kind: isMiss ? 'miss' : 'mistake',
        missedMaterial: better !== null && played !== null && better - played >= MISSED_POINTS,
        before,
        after,
      })
    } else if (isSacrifice(move, game.fens[index - 2], drop, chance)) {
      moments.push({ index, move, kind: 'sacrifice', missedMaterial: false, before, after })
    }
  }
  onProgress({ done: candidates.length, total: candidates.length, moments: [...moments] })
  return moments
}
