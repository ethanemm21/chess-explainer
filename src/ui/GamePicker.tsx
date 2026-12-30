import type { GameSummary } from '../chesscom/games'
import { OPENINGS } from '../openings/catalog'
import { Link } from './Link'
import { PasteForm } from './PasteForm'
import type { Route } from './routes'
import { UsernameSearch } from './UsernameSearch'

interface Props {
  /** Whose games to list, or null for nobody's. */
  username: string | null
  onSearch: (username: string) => void
  onOpen: (username: string, game: GameSummary) => void
  onPaste: (pgn: string) => void
  onNavigate: (to: Route) => void
}

/** The home page, and someone's list of games. */
export function GamePicker({ username, onSearch, onOpen, onPaste, onNavigate }: Props) {
  const home = username === null
  return (
    <div className="picker">
      {home && (
        <header className="opening-header">
          <h2 className="page-title">Understand your chess games</h2>
          <p className="intro">
            See why the key moments mattered, and what to do when your opponent doesn't follow the
            script.
          </p>
        </header>
      )}
      <UsernameSearch
        username={username}
        onSearch={onSearch}
        onOpen={onOpen}
        onNavigate={onNavigate}
      />
      {home && (
        <>
          <section className="card">
            <h2>Learn an opening</h2>
            <p>{OPENINGS.length} openings, for White and for Black. For each one:</p>
            <ul className="feature-list">
              <li>The goal, and the lines strong players choose</li>
              <li>Other moves beginners play, and how to answer them</li>
              <li>Traps you can set, and traps to watch out for</li>
              <li>Practice, to play it from memory</li>
            </ul>
            <Link
              to={{ page: 'openings' }}
              onNavigate={onNavigate}
              className="button-link show-better"
            >
              See the openings
            </Link>
          </section>
          <PasteForm onPaste={onPaste} />
        </>
      )}
    </div>
  )
}
