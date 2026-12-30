import { useState, type FormEvent } from 'react'
import { OPENINGS, SECTIONS } from '../openings/catalog'
import { progressOf } from '../openings/progress'
import { Link } from './Link'
import type { Route } from './routes'
import { rememberedUsername } from './username'

const SIDES = [
  { side: 'w', title: 'When you play White' },
  { side: 'b', title: 'When you play Black' },
] as const

export function OpeningList({ onNavigate }: { onNavigate: (to: Route) => void }) {
  return (
    <div className="openings">
      <h2 className="page-title">Openings</h2>
      <p className="intro">
        Pick one to see its goal, its main lines, and the traps beginners fall into. You don't need
        to memorise the moves. Understanding the goal is worth more.
      </p>
      <YourGames onNavigate={onNavigate} />
      <p className="status">
        Risk means how quickly things can go wrong if you don't know the opening well.
      </p>
      {SIDES.map(({ side, title }) => (
        <section key={side} className="opening-side" aria-labelledby={`openings-${side}`}>
          <h2 id={`openings-${side}`}>{title}</h2>
          {SECTIONS.filter((section) => section.side === side).map((section) => (
            <section key={section.id} aria-labelledby={`openings-${section.id}`}>
              <h3 id={`openings-${section.id}`}>{section.title}</h3>
              <ul>
                {OPENINGS.filter((opening) => opening.section === section.id).map((opening) => (
                  <li key={opening.slug}>
                    <Link
                      to={{ page: 'opening', slug: opening.slug }}
                      onNavigate={onNavigate}
                      className="card opening-card"
                    >
                      <strong>{opening.name}</strong>
                      <span>{opening.style}</span>
                      <Risk level={opening.risk} />
                      <Practiced slug={opening.slug} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      ))}
    </div>
  )
}

/** The way to the openings of someone's own games. */
function YourGames({ onNavigate }: { onNavigate: (to: Route) => void }) {
  const [typed, setTyped] = useState(rememberedUsername)
  function submit(event: FormEvent) {
    event.preventDefault()
    const username = typed.trim()
    if (username) onNavigate({ page: 'own-openings', username })
  }
  return (
    <section className="card your-games">
      <h2>Your games</h2>
      <p>See which openings you play, where your games leave the book, and practice from there.</p>
      <form className="search" onSubmit={submit}>
        <label htmlFor="openings-username">Chess.com username</label>
        <div className="search-row">
          <input
            id="openings-username"
            type="text"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <button type="submit">Show openings</button>
        </div>
      </form>
    </section>
  )
}

function Practiced({ slug }: { slug: string }) {
  const progress = progressOf(slug)
  if (!progress) return null
  return (
    <span className="practiced">
      {progress.done} of {progress.of} practiced
    </span>
  )
}

export const Risk = ({ level }: { level: 'Low' | 'Medium' | 'High' }) => (
  <span className={`risk ${level.toLowerCase()}`}>{level} risk</span>
)
