import { useEffect, useMemo, useState } from 'react'
import type { GameSummary } from '../chesscom/games'
import type { Engine } from '../engine/engine'
import { draw, following } from '../openings/practice'
import { markPosition, practicedPositions } from '../openings/progress'
import { groupFinds, type Group, type Spot } from '../practice/ownGames'
import { OwnExercise } from './OwnExercise'
import { OwnOpening } from './OwnOpening'
import { OwnOpenings } from './OwnOpenings'
import type { OwnRoute, Route } from './routes'
import { useOwnGames, type OwnGames as Search } from './useOwnGames'

interface Props {
  /** The page that is open, or was open last. */
  route: OwnRoute
  /** Off while another page is in front. */
  active: boolean
  engine: Engine | null
  /** Opens a game, with a link back to where it was opened. */
  onReview: (game: GameSummary, back: { label: string; to: Route }) => void
  onNavigate: (to: Route) => void
}

/** An opening of the player's games, with what Stockfish found so far. */
export interface Findings {
  group: Group
  spots: Spot[]
  /** Every game has been checked. */
  done: boolean
}

interface Chosen {
  slug: string
  spot: Spot
  mix: boolean
  /** Makes every exercise a new one, also when a mix draws the same position again. */
  turn: number
}

function findingsOf({ groups, found }: Search): Findings[] {
  return groups.map((group) => ({
    group,
    spots: groupFinds(group.games.flatMap(({ summary }) => found.get(summary.id) ?? [])),
    done: group.games.every(({ summary }) => found.has(summary.id)),
  }))
}

/** Someone's own games by opening. All its pages share one search, so going back is instant. */
export function OwnGames({ route, active, engine, onReview, onNavigate }: Props) {
  const { username } = route
  const slug = route.page === 'own-openings' ? null : route.slug
  const search = useOwnGames({ username, engine, active, slug })
  const [practiced, setPracticed] = useState(practicedPositions)
  const [chosen, setChosen] = useState<Chosen | null>(null)

  const all = useMemo(() => findingsOf(search), [search.groups, search.found])
  const here = all.filter(({ group }) => group.family.slug === slug)
  const spots = here.flatMap(({ spots }) => spots)
  const isDone = ({ id }: Spot) => practiced.has(id)

  function choose(spot: Spot | undefined, mix = false) {
    if (!spot || !slug) return
    setChosen({ slug, spot, mix, turn: (chosen?.turn ?? 0) + 1 })
    onNavigate({ page: 'own-practice', username, slug })
  }

  // Positions are grouped again when more games come in, so go by the position.
  const current = spots.find(({ id }) => id === chosen?.spot.id)
  const next = following(spots, current, isDone)
  const mix = () => choose(draw(spots, chosen?.spot.id ?? null), true)

  const practicing = route.page === 'own-practice'
  const exercise = chosen?.slug === slug ? chosen : null

  // After a refresh, or when the address was opened directly.
  const start = active && practicing && !exercise ? next : undefined
  useEffect(() => {
    if (start) choose(start)
  }, [start])

  if (slug === null) {
    return (
      <OwnOpenings search={search} findings={all} practiced={practiced} onNavigate={onNavigate} />
    )
  }
  const name = here[0]?.group.family.name ?? null
  return (
    <>
      {/* Kept while the list is in front, so going forward again finds it as it was. */}
      {engine && exercise && name && (
        <div hidden={!practicing}>
          <OwnExercise
            key={exercise.turn}
            username={username}
            slug={slug}
            name={name}
            spot={exercise.spot}
            mix={exercise.mix}
            engine={engine}
            onPracticed={(id) => {
              markPosition(id)
              setPracticed((now) => new Set(now).add(id))
            }}
            onNext={next && next !== current ? () => choose(next) : null}
            onMix={mix}
            onReview={(game) => onReview(game, { label: `Back to ${name} practice`, to: route })}
            onNavigate={onNavigate}
          />
        </div>
      )}
      {!(practicing && exercise && name) && (
        <OwnOpening
          search={search}
          slug={slug}
          findings={here}
          practiced={practiced}
          current={exercise?.spot.id ?? null}
          onChoose={choose}
          onMix={mix}
          onReview={(game) => onReview(game, { label: `Back to ${name}`, to: route })}
          onNavigate={onNavigate}
        />
      )}
    </>
  )
}
