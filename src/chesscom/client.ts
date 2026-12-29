import { parseMonth, type GameSummary } from './games'

const API = 'https://api.chess.com/pub/player/'
const MONTH_URL = /^https:\/\/api\.chess\.com\/pub\/player\/[^/]+\/games\/\d{4}\/\d{2}$/

export type LookupProblem = 'not-found' | 'no-game' | 'rate-limited' | 'unreachable' | 'unexpected'

const MESSAGES: Record<LookupProblem, string> = {
  'not-found': "Chess.com doesn't have a player with that username. Check the spelling.",
  'no-game': "Couldn't find that game on chess.com. Check that the link is complete.",
  'rate-limited': 'Chess.com is getting too many requests right now. Wait a minute and try again.',
  // A browser reports "blocked by chess.com" and "no internet" the same way.
  unreachable:
    "Couldn't get games from chess.com. Check your internet connection and try again, or paste the game's PGN instead.",
  unexpected:
    "Chess.com sent something unexpected. Try again later, or paste the game's PGN instead.",
}

export class LookupError extends Error {
  override name = 'LookupError'
  constructor(readonly problem: LookupProblem) {
    super(MESSAGES[problem])
  }
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url, { signal })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new LookupError('unreachable')
  }
  if (response.status === 404) throw new LookupError('not-found')
  if (response.status === 429) throw new LookupError('rate-limited')
  if (response.status === 403) throw new LookupError('unreachable')
  if (!response.ok) throw new LookupError('unexpected')
  try {
    return await response.json()
  } catch (error) {
    if (signal?.aborted) throw error
    throw new LookupError('unexpected')
  }
}

/** Finds one game from its address. */
export async function findGame(
  username: string,
  month: string,
  id: string,
  signal?: AbortSignal,
): Promise<GameSummary> {
  const name = username.trim().toLowerCase()
  let data: unknown
  try {
    data = await getJson(`${API}${encodeURIComponent(name)}/games/${month}`, signal)
  } catch (error) {
    // Chess.com says "not found" for a wrong month too, so don't blame the username.
    if (error instanceof LookupError && error.problem === 'not-found') {
      throw new LookupError('no-game')
    }
    throw error
  }
  const games = parseMonth(data, name, month)
  if (!games) throw new LookupError('unexpected')
  const game = games.find((game) => game.id === id)
  if (!game) throw new LookupError('no-game')
  return game
}

/** Walks back through one player's games, one month (and one request) at a time. */
export class PlayerGames {
  private constructor(
    readonly username: string,
    /** Month URLs still to fetch, oldest first, so the newest is taken from the end. */
    private readonly months: string[],
  ) {}

  static async find(username: string, signal?: AbortSignal): Promise<PlayerGames> {
    const name = username.trim().toLowerCase()
    const data = await getJson(`${API}${encodeURIComponent(name)}/games/archives`, signal)
    const archives = (data as { archives?: unknown } | null)?.archives
    if (!Array.isArray(archives)) throw new LookupError('unexpected')
    return new PlayerGames(
      name,
      archives.filter((url): url is string => typeof url === 'string' && MONTH_URL.test(url)),
    )
  }

  get hasMore(): boolean {
    return this.months.length > 0
  }

  /**
   * The next most recent month that has standard games, newest first. Empty only
   * when nothing is left. A month that fails to load can be asked for again.
   */
  async nextMonth(signal?: AbortSignal): Promise<GameSummary[]> {
    for (let url = this.months.at(-1); url; url = this.months.at(-1)) {
      const games = parseMonth(await getJson(url, signal), this.username, url.slice(-7))
      if (!games) throw new LookupError('unexpected')
      this.months.pop()
      if (games.length > 0) return games
    }
    return []
  }
}
