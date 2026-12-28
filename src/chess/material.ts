import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'

export const PIECE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export const opposite = (color: Color): Color => (color === 'w' ? 'b' : 'w')

/** Points `side` is ahead by. Negative when behind. */
export function materialLead(fen: string, side: Color): number {
  let white = 0
  for (const char of fen.split(' ')[0]!) {
    const value = PIECE_VALUES[char.toLowerCase() as PieceSymbol]
    if (value) white += char === char.toLowerCase() ? -value : value
  }
  return side === 'w' ? white : -white
}

/** What a move wins by itself: the piece taken, plus the upgrade if a pawn promotes. */
export function materialWonBy(move: Move): number {
  return (
    (move.captured ? PIECE_VALUES[move.captured] : 0) +
    (move.promotion ? PIECE_VALUES[move.promotion] - PIECE_VALUES.p : 0)
  )
}

/**
 * Points the side to move comes out ahead by if it starts with `capture` and
 * both sides then keep taking on that square for as long as it pays. Only
 * legal moves count, so pinned pieces don't take part.
 */
export function exchangeValue(capture: Move): number {
  return materialWonBy(capture) - bestExchangeOn(capture.after, capture.to)
}

/** The most the side to move can win by taking on `square`. Zero if it's better not to. */
function bestExchangeOn(fen: string, square: Square): number {
  const captures = new Chess(fen)
    .moves({ verbose: true })
    .filter((move) => move.to === square && move.captured)
  if (captures.length === 0) return 0
  // Taking with the least valuable piece first is never worse on one square.
  const cheapest = captures.reduce((a, b) =>
    PIECE_VALUES[b.piece] < PIECE_VALUES[a.piece] ? b : a,
  )
  return Math.max(0, exchangeValue(cheapest))
}

export interface Threat {
  move: Move
  /** Points it wins. Always more than zero. */
  value: number
}

/** Captures that win material for the side to move, best first, one for each target. */
export function winningCaptures(fen: string): Threat[] {
  const best = new Map<Square, Threat>()
  for (const move of new Chess(fen).moves({ verbose: true })) {
    if (!move.captured) continue
    const value = exchangeValue(move)
    if (value > (best.get(move.to)?.value ?? 0)) best.set(move.to, { move, value })
  }
  return [...best.values()].sort((a, b) => b.value - a.value)
}

/**
 * The same position with the other side to move, to see what it is threatening.
 * Null when that can't happen because the side to move is in check.
 */
export function passTurn(fen: string): string | null {
  if (new Chess(fen).isCheck()) return null
  const parts = fen.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  return parts.join(' ')
}

/** What the side that just moved would win if it could move again. */
export function threatsAgainstMover(fen: string): Threat[] {
  const passed = passTurn(fen)
  return passed ? winningCaptures(passed) : []
}
