import type { Move } from 'chess.js'
import { moveName } from '../chess/game'
import type { LineData } from '../openings/data'
import type { Shares } from '../openings/levels'
import { replay } from '../openings/lines'

export type LineText = { title: string; detail: string }

/** What the buttons of an opening's lines say. No two are the same. */
export function describeLines(lines: readonly LineData[], level: number): Map<LineData, LineText> {
  const texts = new Map(lines.map((line) => [line, describeLine(line, level)]))
  const titles = [...texts.values()].map(({ title }) => title)
  for (const [line, text] of texts) {
    if (titles.indexOf(text.title) === titles.lastIndexOf(text.title)) continue
    texts.set(line, { ...text, title: longTitle(line) })
  }
  return texts
}

/** Tells more of the moves, for lines that would have the same title. */
function longTitle({ kind, moves, at }: LineData): string {
  const played = replay(moves)
  if (kind === 'main' && at)
    return `With ${moveName(played[at - 1]!)} after ${moveName(played[at - 2]!)}`
  return `After ${movesOf(played.slice(0, -1))}: ${moveName(played.at(-1)!)}`
}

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
