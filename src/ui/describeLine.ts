import type { Move } from 'chess.js'
import { moveName } from '../chess/game'
import type { LineData } from '../openings/data'
import { replay } from '../openings/lines'

/** What a line's button says. */
export function describeLine({ kind, name, moves, share, at }: LineData): {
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
  if (kind === 'trap') return { title: after, detail: name ?? howMany(share) }
  return { title: name ? `${move}, ${name}` : after, detail: howMany(share) }
}

/** "1. e4 e5 2. Nf3" */
export const movesOf = (moves: readonly Move[]) =>
  moves.map((move) => (move.color === 'w' ? moveName(move) : move.san)).join(' ')

/** How many beginners play a move when they get to that position. */
export function howMany(share: number | null): string {
  if (share === null) return 'A well-known trap'
  if (share >= 0.6) return 'most beginners play this here'
  if (share >= 0.4) return 'about half of beginners play this here'
  return `about 1 in ${Math.round(1 / share)} beginners plays this here`
}
