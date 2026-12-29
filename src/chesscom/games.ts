export type Outcome = 'win' | 'loss' | 'draw'

export interface GameSummary {
  /** Chess.com's number for the game. */
  id: string
  /** The month chess.com files it under, such as "2026/12". */
  month: string
  pgn: string
  /** The colour the searched player had. */
  color: 'w' | 'b'
  outcome: Outcome
  opponent: string
  opponentRating: number | null
  timeClass: string
  timeControl: string
  endedAt: Date
}

interface ApiPlayer {
  username: string
  rating?: number
  result: string
}

interface ApiGame {
  url: string
  pgn: string
  time_control: string
  time_class: string
  end_time: number
  rules: string
  white: ApiPlayer
  black: ApiPlayer
}

const DRAWS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
])

function isPlayer(value: unknown): value is ApiPlayer {
  const player = value as ApiPlayer | null
  return typeof player?.username === 'string' && typeof player.result === 'string'
}

function isGame(value: unknown): value is ApiGame {
  const game = value as ApiGame | null
  return (
    typeof game?.url === 'string' &&
    typeof game.pgn === 'string' &&
    typeof game.end_time === 'number' &&
    isPlayer(game.white) &&
    isPlayer(game.black)
  )
}

/**
 * Turns one month from chess.com into a list, newest first. Variants (Chess960
 * and so on) and games without a PGN are left out. Null if it isn't a month.
 */
export function parseMonth(data: unknown, username: string, month: string): GameSummary[] | null {
  const games = (data as { games?: unknown } | null)?.games
  if (!Array.isArray(games)) return null

  return games
    .filter(isGame)
    .filter((game) => game.rules === 'chess')
    .map((game): GameSummary => {
      const isWhite = game.white.username.toLowerCase() === username.toLowerCase()
      const me = isWhite ? game.white : game.black
      const them = isWhite ? game.black : game.white
      return {
        id: game.url.split('/').at(-1)!,
        month,
        pgn: game.pgn,
        color: isWhite ? 'w' : 'b',
        outcome: me.result === 'win' ? 'win' : DRAWS.has(me.result) ? 'draw' : 'loss',
        opponent: them.username,
        opponentRating: them.rating ?? null,
        timeClass: game.time_class,
        timeControl: describeTimeControl(game.time_control),
        endedAt: new Date(game.end_time * 1000),
      }
    })
    .sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime())
}

/** "60" is 1 min, "180+2" is 3 min + 2 sec, "1/86400" is 1 day per move. */
export function describeTimeControl(raw: string): string {
  const daily = /^1\/(\d+)$/.exec(raw)
  if (daily) {
    const days = Math.round(Number(daily[1]) / 86400)
    return `${days} ${days === 1 ? 'day' : 'days'} per move`
  }
  const live = /^(\d+)(?:\+(\d+))?$/.exec(raw)
  if (!live) return raw
  const seconds = Number(live[1])
  const base = seconds < 60 ? `${seconds} sec` : `${seconds / 60} min`
  return live[2] ? `${base} + ${live[2]} sec` : base
}
