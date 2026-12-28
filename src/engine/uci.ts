import { Chess, type Move } from 'chess.js'
import type { Score } from './score'

declare const fromStockfish: unique symbol

/**
 * One line of play with its score, exactly as Stockfish gave it. The private
 * brand means only `parseInfo` below can make one, so nothing else in the app
 * can present its own moves or scores as Stockfish's.
 */
export interface EngineLine {
  readonly [fromStockfish]: true
  readonly score: Score
  readonly depth: number
  readonly nodes: number
  /** At least one move, each checked to be legal. */
  readonly moves: readonly [Move, ...Move[]]
}

const INFO =
  /^info .*?\bdepth (\d+) .*?\bscore (cp|mate) (-?\d+)( (?:lower|upper)bound)?.*? nodes (\d+).*? pv (.+)$/

/**
 * Reads an "info" line about the position in `fen`. Null when it isn't a
 * finished result: other chatter, or a score that is only an upper or lower
 * limit. Also null if any move is illegal, which drops the whole line.
 */
export function parseInfo(text: string, fen: string): EngineLine | null {
  const match = INFO.exec(text.trim())
  if (!match || match[4]) return null

  const chess = new Chess(fen)
  // Stockfish scores from the side to move. We always store White's side.
  const sign = chess.turn() === 'w' ? 1 : -1
  const score: Score = { type: match[2] as Score['type'], value: sign * Number(match[3]) || 0 }

  const moves: Move[] = []
  try {
    for (const uci of match[6]!.trim().split(/\s+/)) moves.push(chess.move(fromUci(uci)))
  } catch {
    return null
  }
  return { score, depth: Number(match[1]), nodes: Number(match[5]), moves } as unknown as EngineLine
}

function fromUci(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }
}

export function toUci(move: Move): string {
  return move.from + move.to + (move.promotion ?? '')
}
