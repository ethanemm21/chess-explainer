import type { Color, PieceSymbol } from 'chess.js'
import { PIECE_VALUES } from './material'

export const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}

/** "1 game" or "3 games" */
export const count = (number: number, thing: string) =>
  `${number} ${thing}${number === 1 ? '' : 's'}`

export const sideName = (color: Color) => (color === 'w' ? 'White' : 'Black')

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']

/** "a knight", "two pawns", "a rook and a pawn". Most valuable first. */
export function listPieces(counts: Partial<Record<PieceSymbol, number>>): string {
  const parts = (Object.entries(counts) as [PieceSymbol, number][])
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => PIECE_VALUES[b] - PIECE_VALUES[a])
    .map(([type, count]) =>
      count === 1 ? `a ${PIECE_NAMES[type]}` : `${NUMBERS[count] ?? count} ${PIECE_NAMES[type]}s`,
    )
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
}

/** "Material is even" or "White is 3 points ahead". */
export function describeLead(whiteLead: number): string {
  if (whiteLead === 0) return 'Material is even'
  const points = Math.abs(whiteLead)
  return `${sideName(whiteLead > 0 ? 'w' : 'b')} is ${points} ${points === 1 ? 'point' : 'points'} ahead`
}
