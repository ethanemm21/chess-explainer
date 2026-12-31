import type { Replies, Shares } from './levels'

/** A line from an opening's data file, as written by scripts/pick-openings.mjs. */
export interface LineData {
  /** `off` is a move of the other side that leaves the main lines. It is often just as good. */
  kind: 'main' | 'other' | 'trap' | 'off'
  /** The name of the variation, when it has one. */
  name: string | null
  /** From the first move of the game. After the last one, Stockfish plays on (except in main lines). */
  moves: string
  /** How often the last move is played in that position. Not for main lines. */
  shares?: Shares
  /** A trap that is well known, whether or not it is common. */
  known?: boolean
  /** Where a main line leaves the others, counted in moves by either side. */
  at?: number
  /** The main line that an `off` move leaves. */
  from?: string
}

export interface OpeningData {
  /** The Stockfish that did the searches below. Another one's answers are not used. */
  engine: string
  lines: LineData[]
  replies: Replies
  /** Stockfish's own text for the searches these lines need, so nobody has to wait. */
  searches: Record<string, string>
}

/** The searches of the `off` lines, in a file of their own. */
export type OffData = Pick<OpeningData, 'engine' | 'searches'>
