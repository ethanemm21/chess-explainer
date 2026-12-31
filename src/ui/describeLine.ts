import type { Move } from 'chess.js'
import { moveName } from '../chess/game'
import type { LineData } from '../openings/data'
import type { Shares } from '../openings/levels'
import { replay } from '../openings/lines'

/** What a line's button says, with numbers for one of the levels. */
export function describeLine(
  { kind, name, moves, shares, known, at }: LineData,
  level: number,
): {
  title: string
  detail: string
} {
  const played = replay(moves)
  if (kind === 'main') {
    if (at === undefined) return { title: name ?? 'Most played', detail: name ? 'Most played' : '' }
    const move = moveName(played[at - 1]!)
    return { title: name ?? `With ${move}`, detail: name ? `with ${move}` : '' }
  }
  const move = moveName(played.at(-1)!)
  // The same move can come up after different ones, so say which position it is.
  const after = `After ${moveName(played.at(-2)!)}: ${move}`
  if (kind === 'trap')
    return { title: after, detail: name ?? (known ? 'A well-known trap' : howOften(shares, level)) }
  const detail = howOften(shares, level)
  // The same moves can be named alike, so these always say which position it is.
  if (kind === 'off') return { title: after, detail: name ? `${name}, ${detail}` : detail }
  return { title: name ? `${move}, ${name}` : after, detail }
}

/** "1. e4 e5 2. Nf3" */
export const movesOf = (moves: readonly Move[]) =>
  moves.map((move) => (move.color === 'w' ? moveName(move) : move.san)).join(' ')

/** How many players at a level choose a move when they get to that position. */
export function howOften(shares: Shares | undefined, level: number): string {
  const share = shares?.[level]
  if (share === null || share === undefined) return 'too few games at this level to say how often'
  if (share < 0.01) return 'rare at this level'
  return `${Math.round(share * 100)}% play this here`
}
