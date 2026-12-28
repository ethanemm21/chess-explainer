import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PgnError } from '../chess/game'
import { LookupError, PlayerGames } from '../chesscom/client'
import type { GameSummary } from '../chesscom/games'
import type { OpenGame } from './GamePicker'

const REMEMBERED = 'chess-explainer.username'

function remembered(): string {
  try {
    return localStorage.getItem(REMEMBERED) ?? ''
  } catch {
    return '' // Storage can be switched off in the browser.
  }
}

function remember(username: string) {
  try {
    localStorage.setItem(REMEMBERED, username)
  } catch {
    // Not remembering the name is fine.
  }
}

const OUTCOMES = { win: 'Won', loss: 'Lost', draw: 'Draw' } as const
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

export function UsernameSearch({ onOpen }: { onOpen: OpenGame }) {
  const [username, setUsername] = useState(remembered)
  const [player, setPlayer] = useState<PlayerGames | null>(null)
  const [games, setGames] = useState<GameSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  /** Runs one lookup at a time. A newer one replaces an older one. */
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError(null)
    try {
      await work(controller.signal)
    } catch (problem) {
      if (controller.signal.aborted) return
      if (!(problem instanceof LookupError)) throw problem
      setError(problem.message)
    } finally {
      if (request.current === controller) setLoading(false)
    }
  }

  function search(event: FormEvent) {
    event.preventDefault()
    if (username.trim() === '') return
    setPlayer(null)
    setGames([])
    void run(async (signal) => {
      const found = await PlayerGames.find(username, signal)
      signal.throwIfAborted()
      setPlayer(found)
      remember(username.trim())
      const newest = await found.nextMonth(signal)
      signal.throwIfAborted()
      setGames(newest)
    })
  }

  function loadOlder() {
    if (!player) return
    void run(async (signal) => {
      const older = await player.nextMonth(signal)
      signal.throwIfAborted()
      setGames((current) => [...current, ...older])
    })
  }

  function open(game: GameSummary) {
    try {
      onOpen(game.pgn, game.color)
    } catch (problem) {
      if (!(problem instanceof PgnError)) throw problem
      setError(problem.message)
    }
  }

  return (
    <section className="card">
      <h2>Find your game</h2>
      <form className="search" onSubmit={search}>
        <label htmlFor="username">Chess.com username</label>
        <div className="search-row">
          <input
            id="username"
            type="text"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <button type="submit">Find games</button>
        </div>
      </form>

      {games.length > 0 && (
        <ul className="games" aria-label="Games">
          {games.map((game) => (
            <li key={game.id}>
              <button type="button" className="game" onClick={() => open(game)}>
                <span className={`outcome ${game.outcome}`}>{OUTCOMES[game.outcome]}</span>
                <span className="opponent">
                  vs {game.opponent}
                  {game.opponentRating !== null && ` (${game.opponentRating})`}
                </span>
                <span className="details">
                  {game.color === 'w' ? 'White' : 'Black'} · {game.timeControl} ·{' '}
                  {dateFormat.format(game.endedAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="status" role="status">
        {loading
          ? 'Getting games from chess.com...'
          : player && !error && games.length === 0
            ? 'This player has no standard chess games to review.'
            : ''}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {player?.hasMore && !loading && (
        <button type="button" onClick={loadOlder}>
          {games.length === 0 ? 'Try again' : 'Load older games'}
        </button>
      )}
    </section>
  )
}
