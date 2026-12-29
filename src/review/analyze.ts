import { Chess, type Color } from 'chess.js'
import type { Game } from '../chess/game'
import type { Engine, SearchOptions } from '../engine/engine'
import { formatScore, winChance } from '../engine/score'
import type { EngineLine } from '../engine/uci'
import { QUICK_NODES } from './thresholds'

/** What a position is worth. A finished game is decided by the rules, not a search. */
export type Evaluation =
  { over: 'checkmate'; winner: Color } | { over: 'draw' } | { over: null; line: EngineLine }

export async function evaluate(
  engine: Engine,
  fen: string,
  options: SearchOptions,
): Promise<Evaluation> {
  const chess = new Chess(fen)
  if (chess.isCheckmate()) return { over: 'checkmate', winner: chess.turn() === 'w' ? 'b' : 'w' }
  if (chess.isStalemate() || chess.isInsufficientMaterial()) return { over: 'draw' }
  return { over: null, line: await engine.search(fen, options) }
}

export function chanceFor(evaluation: Evaluation, side: Color): number {
  if (evaluation.over === 'checkmate') return evaluation.winner === side ? 100 : 0
  if (evaluation.over === 'draw') return 50
  return winChance(evaluation.line.score, side)
}

export function describeEvaluation(evaluation: Evaluation): string {
  if (evaluation.over === 'checkmate') return evaluation.winner === 'w' ? '1-0' : '0-1'
  if (evaluation.over === 'draw') return '½'
  return formatScore(evaluation.line.score)
}

/** For searches that are awaited later. By then the first failure has been reported. */
export function ignoreFailures(searches: Iterable<Promise<unknown>>) {
  for (const search of searches) search.catch(() => {})
}

/** Working things out blocks the page. Call this in between, so it can draw and take clicks. */
export const letPageDraw = () => new Promise<void>((resolve) => setTimeout(resolve))

/** Scores every position in order. evaluations[n] belongs to game.fens[n]. */
export async function evaluateGame(
  engine: Engine,
  game: Game,
  onEvaluation: (ply: number, evaluation: Evaluation) => void,
  signal: AbortSignal,
): Promise<Evaluation[]> {
  // Asked for all at once, so every copy of the engine has work to do.
  const searches = game.fens.map((fen) => evaluate(engine, fen, { nodes: QUICK_NODES, signal }))
  ignoreFailures(searches)
  const evaluations: Evaluation[] = []
  for (const [ply, search] of searches.entries()) {
    const evaluation = await search
    signal.throwIfAborted()
    evaluations.push(evaluation)
    onEvaluation(ply, evaluation)
  }
  return evaluations
}
