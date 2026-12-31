import type { Step } from '../review/line'

/** The levels that moves were counted for, by the average Lichess rating of both players. */
export const LEVELS = ['under 1000', '1000 to 1400', '1400 to 1800', '1800 and up'] as const

/** How often each level plays a move in its position. Null when too few games got there to say. */
export type Shares = readonly (number | null)[]

/** What the other side plays, by the moves so far and then by its move. */
export type Replies = Readonly<Record<string, Readonly<Record<string, Shares>>>>

const DEFAULT = 1
const KEY = 'chess-explainer.level'

/** The level chosen on this device. */
export function rememberedLevel(): number {
  try {
    const level = Number(localStorage.getItem(KEY) ?? DEFAULT)
    return level in LEVELS ? level : DEFAULT
  } catch {
    return DEFAULT
  }
}

export function rememberLevel(level: number) {
  try {
    localStorage.setItem(KEY, String(level))
  } catch {
    // It still counts for this visit.
  }
}

/** The files leave out the signs for check and checkmate. */
const bare = (san: string) => san.replace(/[+#]/g, '')
const movesIn = (steps: readonly Step[]) => steps.map(({ move }) => bare(move.san)).join(' ')

const OFTEN = 0.05
const MOST_OFFERED = 6

/** The moves players at this level often choose after these, most common first. */
export function commonReplies(
  replies: Replies,
  steps: readonly Step[],
  level: number,
): { san: string; share: number }[] {
  return Object.entries(replies[movesIn(steps)] ?? {})
    .map(([san, shares]) => ({ san, share: shares[level] ?? 0 }))
    .filter(({ share }) => share >= OFTEN)
    .sort((a, b) => b.share - a.share)
    .slice(0, MOST_OFFERED)
}

/** How likely players at this level choose a move. Never zero, so that every line can come up. */
export function chanceOf(
  replies: Replies,
  steps: readonly Step[],
  san: string,
  level: number,
): number {
  const shares = replies[movesIn(steps)]?.[bare(san)] ?? []
  const known = shares.filter((share) => share !== null)
  const average = known.reduce((sum, share) => sum + share, 0) / (known.length || 1)
  return Math.max(shares[level] ?? average, 0.01)
}
