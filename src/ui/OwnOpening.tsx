import { moveName } from '../chess/game'
import { opposite } from '../chess/material'
import { count, sideName } from '../chess/words'
import type { GameSummary } from '../chesscom/games'
import { byBranch, theirMove, type Branch, type Spot } from '../practice/ownGames'
import { Link } from './Link'
import type { Findings } from './OwnGames'
import { SearchStatus } from './OwnOpenings'
import type { Route } from './routes'
import type { OwnGames } from './useOwnGames'
import { OUTCOMES } from './UsernameSearch'

export const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

interface Props {
  search: OwnGames
  slug: string
  /** One for each side they played it with. */
  findings: readonly Findings[]
  practiced: ReadonlySet<string>
  /** The position practiced last. */
  current: string | null
  onChoose: (spot: Spot) => void
  onMix: () => void
  onReview: (game: GameSummary) => void
  onNavigate: (to: Route) => void
}

/** One opening in someone's games: where each game left the book, and what to practice. */
export function OwnOpening(props: Props) {
  const { search, slug, findings, onMix, onNavigate } = props
  const { username, loading, busy, error } = search
  const family = findings[0]?.group.family
  return (
    <article className="opening-page own-opening">
      <nav className="crumbs" aria-label="Back">
        <Link to={{ page: 'own-openings', username }} onNavigate={onNavigate}>
          ← Your openings
        </Link>
        {family?.page && (
          <Link to={{ page: 'opening', slug }} onNavigate={onNavigate}>
            Learn the {family.name}
          </Link>
        )}
      </nav>
      <h2 className="page-title">{family?.name ?? 'Your openings'}</h2>
      <SearchStatus search={search} />
      {!family && !loading && !busy && !error && (
        <p className="status">
          None of the last {search.wanted} games had this opening. On "Your openings" you can look
          at more games.
        </p>
      )}
      {findings.some(({ spots }) => spots.length > 0) && (
        <p>
          <button type="button" className="show-better" onClick={onMix}>
            Practice a mix of these
          </button>
        </p>
      )}
      {findings.map((one) => (
        <Side key={one.group.side} {...props} findings={one} />
      ))}
    </article>
  )
}

function Side(props: Omit<Props, 'findings'> & { findings: Findings }) {
  const { search, practiced, current, onChoose, onReview } = props
  const { group, spots, done } = props.findings
  const { games, side } = group
  return (
    <section className="opening-side" aria-label={`When you played ${sideName(side)}`}>
      <h3>
        {count(games.length, 'game')} as {sideName(side)}
      </h3>
      {byBranch(games).map((branch) => {
        const mine = spots.filter(({ finds }) => branch.games.includes(finds[0].own))
        return (
          <section key={branch.left?.after ?? branch.by} className="card idea">
            <h4>
              {titleOf(branch, side)} <small>{count(branch.games.length, 'game')}</small>
            </h4>
            {mine.length > 0 && (
              <ul>
                {mine.map((spot) => (
                  <li key={spot.id}>
                    <button
                      type="button"
                      className="what-if"
                      aria-pressed={spot.id === current}
                      onClick={() => onChoose(spot)}
                    >
                      Practice after {moveName(theirMove(spot))}{' '}
                      <small>{describeGames(spot)}</small>{' '}
                      {practiced.has(spot.id) && <small className="practiced">✓ Practiced</small>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {mine.length === 0 && (
              <p className="status">
                {branch.games.every(({ summary }) => search.found.has(summary.id))
                  ? 'No big mistakes of yours here.'
                  : 'Not checked yet.'}
              </p>
            )}
          </section>
        )
      })}
      {done && spots.length > 0 && (
        <p className="status">
          A position is practiced once you play it without a mistake or a hint.
        </p>
      )}
      <section className="card">
        <h4>Review a whole game</h4>
        <ul className="games" aria-label={`Games as ${sideName(side)}`}>
          {games.map(({ summary, variation }) => (
            <li key={summary.id}>
              <Link
                to={{
                  page: 'game',
                  username: search.username,
                  month: summary.month,
                  id: summary.id,
                }}
                onNavigate={() => onReview(summary)}
                className="game"
              >
                <span className={`outcome ${summary.outcome}`}>{OUTCOMES[summary.outcome]}</span>
                <span className="opponent">
                  vs {summary.opponent}
                  {summary.opponentRating !== null && ` (${summary.opponentRating})`}
                </span>
                <span className="details">
                  {variation && `${variation} · `}
                  {dateFormat.format(summary.endedAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </section>
  )
}

function titleOf({ by, left }: Branch, side: 'w' | 'b'): string {
  if (by === 'them') return `${sideName(opposite(side))} left the book with ${moveName(left!)}`
  return by === 'you' ? 'You left the book first' : 'Nobody left the book before it ended'
}

function describeGames({ finds }: Spot): string {
  const date = dateFormat.format(finds[0].own.summary.endedAt)
  return finds.length === 1 ? date : `In ${finds.length} of your games, last on ${date}`
}
