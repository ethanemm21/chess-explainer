import type { Color } from 'chess.js'
import { count, sideName } from '../chess/words'
import { opposite } from '../chess/material'
import { whoLeft, type Group } from '../practice/ownGames'
import { Link } from './Link'
import type { Findings } from './OwnGames'
import type { Route } from './routes'
import { AMOUNTS, type OwnGames } from './useOwnGames'

interface Props {
  search: OwnGames
  findings: readonly Findings[]
  practiced: ReadonlySet<string>
  onNavigate: (to: Route) => void
}

const SIDES: Color[] = ['w', 'b']

/** Every opening someone played lately. */
export function OwnOpenings({ search, findings, practiced, onNavigate }: Props) {
  const { username, games, bullet, busy, loading, error } = search
  return (
    <article className="openings own-openings">
      <nav className="crumbs" aria-label="Back">
        <Link to={{ page: 'openings' }} onNavigate={onNavigate}>
          ← All openings
        </Link>
        <Link to={{ page: 'games', username }} onNavigate={onNavigate}>
          Your games
        </Link>
      </nav>
      <h2 className="page-title">Your openings</h2>
      <p className="amount">
        <label htmlFor="amount">From the last</label>
        <select
          id="amount"
          value={search.wanted}
          onChange={(event) => search.setWanted(Number(event.target.value))}
        >
          {AMOUNTS.map((amount) => (
            <option key={amount} value={amount}>
              {amount} games
            </option>
          ))}
        </select>
        <span>of {username}, without bullet.</span>
      </p>
      <SearchStatus search={search} />
      {!loading && !busy && !error && games.length === 0 && (
        <p className="status">
          {bullet > 0
            ? 'Only bullet games found. They are left out, because mistakes there are mostly about time.'
            : 'No games found to look at.'}
        </p>
      )}
      {SIDES.map((side) => {
        const mine = findings.filter(({ group }) => group.side === side)
        if (mine.length === 0) return null
        return (
          <section key={side} className="opening-side" aria-labelledby={`own-${side}`}>
            <h3 id={`own-${side}`}>When you played {sideName(side)}</h3>
            <ul>
              {mine.map(({ group, spots, done }) => (
                <li key={group.family.slug}>
                  <Link
                    to={{ page: 'own-opening', username, slug: group.family.slug }}
                    onNavigate={onNavigate}
                    className="card opening-card"
                  >
                    <strong>{group.family.name}</strong>{' '}
                    <span>
                      {count(group.games.length, 'game')}. {describeBook(group)}
                    </span>{' '}
                    <span className={spots.length > 0 ? 'to-practice' : 'status'}>
                      {spots.length > 0
                        ? `${count(spots.length, 'position')} to practice`
                        : done
                          ? 'No big mistakes found'
                          : error
                            ? 'Not checked yet'
                            : 'Still checking...'}
                    </span>{' '}
                    <Done spots={spots.filter(({ id }) => practiced.has(id)).length} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      <p className="status source">
        "The book" is every opening in Lichess's list of names, and the moves that at least 5% of
        players rated 2000 or higher chose there in November 2026. Leaving it isn't always a
        mistake. Stockfish decides that.
      </p>
    </article>
  )
}

const Done = ({ spots }: { spots: number }) =>
  spots > 0 && <span className="practiced">✓ {spots} practiced</span>

function describeBook({ games, side }: Group): string {
  const them = sideName(opposite(side))
  const theirs = games.filter((own) => whoLeft(own) === 'them').length
  const yours = games.filter((own) => whoLeft(own) === 'you').length
  if (theirs + yours === 0) return 'Nobody left the book before it ended.'
  if (games.length === 1) return `${theirs ? them : 'You'} left the book first.`
  if (theirs === 0) return `You left the book first in ${yours}.`
  return `${them} left the book first in ${theirs}${yours > 0 ? `, you in ${yours}` : ''}.`
}

/** What the search is doing, and what to do when it stops. */
export function SearchStatus({ search }: { search: OwnGames }) {
  const { games, checked, busy, loading, error, older, wanted } = search
  return (
    <>
      <p className="status" role="status">
        {loading
          ? 'Getting games from chess.com...'
          : busy && games.length > 0
            ? `Stockfish is looking for positions to practice: ${checked} of ${count(games.length, 'game')} checked.`
            : ''}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {(error || (older && !busy)) && (
        <p>
          {!error && games.length < wanted && `Only ${count(games.length, 'game')} found lately. `}
          <button type="button" onClick={search.tryAgain}>
            {error ? 'Try again' : 'Look further back'}
          </button>
        </p>
      )}
    </>
  )
}
