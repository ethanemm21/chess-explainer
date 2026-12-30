/** A line from an opening's data file, as written by scripts/pick-openings.mjs. */
export interface LineData {
  kind: 'main' | 'other' | 'trap'
  /** The name of the variation, when it has one. */
  name: string | null
  /** From the first move of the game. After the last one, Stockfish plays on (except in main lines). */
  moves: string
  /** How often beginners play the last move in that position. Not known for main lines and well-known traps. */
  share: number | null
  /** Where a main line leaves the others, counted in moves by either side. */
  at?: number
}

export interface OpeningData {
  /** The Stockfish that did the searches below. Another one's answers are not used. */
  engine: string
  lines: LineData[]
  /** Stockfish's own text for the searches these lines need, so nobody has to wait. */
  searches: Record<string, string>
}
