import type { Color } from 'chess.js'

/** Always from White's side: positive is good for White, whoever is to move. */
export type Score =
  | { type: 'cp'; value: number }
  /** Mate in `value` moves. Negative when Black is the one mating. */
  | { type: 'mate'; value: number }

/**
 * How likely a side is to win, 0 to 100. This is Lichess's published formula. It
 * makes a slip in a level game count for more than one when already far ahead.
 */
export function winChance(score: Score, side: Color): number {
  const white =
    score.type === 'mate'
      ? score.value > 0
        ? 100
        : 0
      : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.value)) - 1)
  return side === 'w' ? white : 100 - white
}

/** "+4.1", "-0.3", "0.0", or "M3" / "-M3" for mate in 3. */
export function formatScore(score: Score): string {
  if (score.type === 'mate') return `${score.value < 0 ? '-' : ''}M${Math.abs(score.value)}`
  const pawns = (Math.abs(score.value) / 100).toFixed(1)
  if (pawns === '0.0') return pawns
  return `${score.value > 0 ? '+' : '-'}${pawns}`
}
