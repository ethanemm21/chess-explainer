import type { GameSummary } from '../chesscom/games'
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

export function GamePicker({ username, onSearch, onOpen, onPaste, onNavigate }: Props) {
  return (
    <div className="picker">
      <p className="intro">See why the big moments in your game mattered.</p>
      <UsernameSearch
        username={username}
        onSearch={onSearch}
        onOpen={onOpen}
        onNavigate={onNavigate}
      />
      <PasteForm onPaste={onPaste} />
      <section className="card">
        <h2>Learn an opening</h2>
        <p>
          The goal, the main lines and the common traps of 24 openings, for White and for Black.
        </p>
        <p>
          <Link to={{ page: 'openings' }} onNavigate={onNavigate}>
            See the openings
          </Link>
        </p>
      </section>
    </div>
  )
}
