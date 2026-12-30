import { OPENINGS, SECTIONS } from '../openings/catalog'
import { progressOf } from '../openings/progress'
import { Link } from './Link'
import type { Route } from './routes'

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
